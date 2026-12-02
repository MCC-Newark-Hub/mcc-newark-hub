# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Dev server at localhost:5173
npm run build        # Production build (Vite)
npm run lint         # ESLint
npm run format       # Prettier (JS/JSX)
npm run test         # Vitest (single run)
npm run test:watch   # Vitest (watch mode)
npm run preview      # Preview production build locally
```

Path alias: `@/` maps to `./src/` (configured in `vite.config.js`).

## Changelog

Every change (feature, fix, refactor) must be added to `CHANGELOG.md` under `[Unreleased]` in the same commit/session that makes it — not deferred. Use the categories already defined at the bottom of that file (Added/Changed/Fixed/Removed/Security/Database).

## Frontend rules

Before building or changing UI, read `FRONTEND_SYSTEM_GUIDELINES.md`. It covers tokens, spacing and type scales, motion curves, responsive rules, and the PR checklist.

## Architecture

### Router

Uses React Router v6. `<BrowserRouter>` in `src/main.jsx`; full route tree in `src/App.jsx`.

**Public routes** (no PIN required):

| Path | Component |
|---|---|
| `/login` | HubLoginScreen |
| `/events/register` | PublicPortal |
| `/events/lookup` | RegistrationLookup |
| `/events/checkin?reg=<regNumber>` | CheckInScreen |
| `/events/selfcheckin/:eventId` | SelfCheckInScreen |
| `/24h-prayers/:id?` (aliases `/uninterrupted-prayers`, `/uninterrupted-prayer`) | PrayerPublicView — 24h prayer board; shows every active `prayer_periods` row as a tab (one period = one list, each with its own church scope). Deliberately outside `PublicLayout` so it stays open in maintenance mode |
| `/portaria/:month?` (alias `/door-schedule`) | DoorPublicView — published door-duty month calendar (`YYYY-MM`); outside `PublicLayout` |
| `/events/painel/:eventId?` (old links `/painel`, `/dashboard` redirect here) | PublicStatsView — numbers-only registration dashboard for the big screen (RPC `event_public_stats`, migration 041); outside `PublicLayout` |
| `/frequencia` (alias `/attendance`) | CensusPublicView — service census: pick church + own name (RPC `census_member_search`), record today's service (RPC `census_save`, migration 045); outside `PublicLayout` |
| `/trombetas/motivos` (alias `/trumpets/reasons`) | TrumpetsReasonsView — the year's Trombetas motivos to read and download as an image; no sign-in (`api/trumpet-guests.js` action `reasons`); linked from the members' page; outside `PublicLayout` |
| `/trombetas/convidar` (alias `/trumpets/invite`) | TrumpetsSelfAddView — Trombetas members' page: pick church + own name (`census_member_search`), see GA and leader, send guests; they wait as pending ("A confirmar") until the GA leader confirms. Only while pastor / admin open it for the year (`trumpet_editions.self_open`); `api/trumpet-guests.js` actions `self*`, migration 059; outside `PublicLayout` |
| `/trombetas/:token` (alias `/trumpets/:token`) | TrumpetsSharedView — a GA's Trombetas guest list from the leader's "Link para o grupo": names, who invited, who came (no phones or e-mails); `api/trumpet-guests.js` action `shared`, migration 057; outside `PublicLayout` |

**PIN-gated routes** (wrapped in `AuthGate` → `HubShell`):

| Path | Component |
|---|---|
| `/` | HubHome — section picker tile grid |
| `/events` | EventsSection — routes to staff view by `user.sysRole` |
| `/cms` | CMSSection — church/member management (Phase 4+) |
| `/assistance` | AssistanceSection — Assistência/Care: Frequência (service census, staff) and Trombetas e Festas (GA leaders see only this tab and only their GAs' guest list; staff see numbers by igreja → GA → membro) and Visitas (requests, schedule and records of pastoral / GA visits; admin, pastor, Secretaria, GA leaders and GA secretaries, rules in `src/lib/visits.js`: a visit by the pastor alone is read in full only by the pastor, admins get its metadata); prayer requests to come |
| `/assistance/trombetas/painel/:year?` (`?igreja=` picks one church) | TrumpetsPanelView — Trombetas e Festas dashboard for the big screen; PIN-gated, admin / pastor (every church, or one) and Secretaria (their churches only, scoped on the server), outside HubShell |
| `/schedule` | ScheduleSection — door/flower rotations, prayer agenda (Phase 3+) |
| `/worship` | WorshipSection — Culto Profético: Listas de louvores (lists, catalogue, history) and Grupos (responsible group per weekly service) |
| `/apprentice` | ApprenticeSection — Projeto Aprendiz (TBD) |
| `/settings` | SettingsSection — users, PINs, audit (Phase 5+) |

Who may open each section (Home tiles and the `SectionGate` around every route) is one list: `SECTION_ROLES` / `canSeeSection` in `src/lib/sectionAccess.js`. Change it there, never per tile.

**Staff view mapping** (inside EventsSection, by `sysRole`):

| sysRole | View |
|---|---|
| `admin` | AdminView — full system access |
| `clerk` | ClerkView — scoped to their church city |
| `pastor` | PastorView — approvals and oversight |
| `ga_leader` | GALeaderView — scoped to their assigned GA IDs |
| `ga_secretary` | none — GA secretaries reach only Assistência › Visitas, for their `ga_ids` |
| `team_leader` | TeamLeaderView — scoped to their team rosters |
| `treasurer` | TreasurerView — financial management |

Internal tab navigation **inside** sections (AdminView `setSec()`, etc.) stays `useState`-based — no sub-routes.

Vercel SPA rewrite in `vercel.json`: `/((?!api/).*)` → `/index.html` so deep-link refreshes don't 404.

Backward compat: old QR codes with `?checkin=` or `?selfcheckin=` query params are detected on mount in App.jsx and redirected to new route paths.

### Session & Auth

PIN-based, checked on the server. `useAuth.js` posts the PIN to `api/login.js`, which compares a keyed hash (`app_users.pin_hash`, HMAC with `PIN_PEPPER`) and returns a signed token (`SESSION_SECRET`) whose expiry comes from `app_settings.session_ttl_hours` (default 2h). The browser stores only the token (`mcc_token`) and `mcc_view`; on load `api/me.js` verifies it and returns the current profile. PINs are 6 random digits generated by the server (`api/user-pin.js`, admins) and shown once. Never `select("*")` on `app_users` from the browser — use `APP_USER_COLUMNS` (`src/lib/appUsers.js`). The browser can't write `app_users` either (migration 055): profile changes go through `api/app-users.js` (admins only). Local dev (`npm run dev`, no serverless functions) falls back to the seed users in `src/dev/seeds.js`; production builds drop that branch. `npm run reset-pin -- --user "Name"` issues a PIN from your machine (needs `PIN_PEPPER` in `.env`, same value as Vercel).

### Data Loading & State (`useAppData.js`)

All 12+ tables load in a single `Promise.all` on mount. Results are mapped from snake_case DB columns to camelCase via `mapMember()`, `mapReg()`, `mapFamily()`, etc. The full data object (`appData`) is passed as props to every view — there is no global store or context for app data.

Real-time subscriptions on `registrations` and `approvals` keep those two tables live without polling.

### Mutation Pattern: Optimistic First

Every write updates React state immediately, then fires an async Supabase call. Failures are toasted but **the UI is not rolled back**. This is by design for the desk-clerk use case.

```js
setRegs(prev => [...prev, newReg]);           // 1. Update UI immediately
sb.from("registrations").insert(row)          // 2. Async DB write
  .then(({ error }) => { if (error) notify("…"); });
```

**Exception**: `PublicPortal`'s `addReg()` awaits `optimisticReg.confirmed` before showing the success screen, because a self-registrant needs to know their reg number actually saved.

### Registration Sequence Numbers

`seqRef` (a `useRef`) — not React state — holds the next reg number. This is critical: family submissions call `addReg()` multiple times synchronously in a loop, and state would give every call the same stale snapshot. The ref updates immediately on each call.

### Families: Bidirectional Sync

A family can be linked from either direction: `member.familyId` (FK) or `family.memberIds` (array). Always use `familyIdOf(member, families)` from `src/lib/family.js` — it checks both directions. Writing only one direction is a known data inconsistency that exists in production.

### Approval Workflow

Four types handled by PastorView: `capacity_override`, `late_registration`, `exemption`, `reactivation`, `deadline_extension`. Approvals store the full intended registration payload so they self-contain everything needed to create the real registration row on approval.

### Role Auto-Exemption

Pastors and Ungidos are automatically marked `exempt: true, fee: 0` at registration time (in `addReg`). Pastores, Ungidos, and Diáconos are also auto-added to their service team rosters on role assignment.

### i18n

`LangContext` (in `src/i18n/strings.js`) provides the current language string (`"pt"` or `"en"`). Use `useT()` to get the full `STRINGS[lang]` object, or `useLang()` for just the language key. All UI strings must have both PT and EN entries. Language persists in `localStorage.mcc_lang`.

### Supabase Tables

`churches`, `members`, `families`, `assistance_groups`, `events`, `registrations`, `rosters`, `teams`, `approvals`, `app_users`, `app_settings`, `audit_log`, `prayer_periods`, `schedule_oracao`, `door_workers`, `door_months`, `door_assignments`, `schedule_types`, `schedule_positions`, `schedule_people`, `schedule_months`, `schedule_assignments`, `church_groups`, `church_group_members`, `service_census`, `service_groups`, `service_group_workers`, `service_group_schedule`, `member_contacts`, `contact_change_requests`, `trumpet_guests`, `trumpet_goals`, `trumpet_editions`, `trumpet_share_links`, `visits` (the last seven are server-only on purpose: RLS on, no browser grants; see migrations 039, 051, 054, 057 and 062)

**Critical — new tables**: RLS must be **explicitly disabled** on every new table or all writes will silently fail with no error. Always add:

```sql
ALTER TABLE your_table DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON your_table TO anon, authenticated, service_role;
```

Verify with: `SELECT relrowsecurity FROM pg_class WHERE relname = 'your_table';` → must return `false`.

Also: always verify UPDATE/DELETE actually changed rows by chaining `.select()` — Supabase returns no error when a row simply isn't found.

### Serverless Functions

`api/` contains Vercel serverless functions: `login.js`, `me.js`, `user-pin.js`, `see-as.js` (admin "Ver como": admin check + audit log), `send-confirmation.js`, `daily-backup.js`, `auto-cancel-overdue.js`, `trumpet-guests.js` (Trombetas e Festas: lists for GA leaders of their GAs only, including the CSV `import` in one request; numbers, goals and motivos for staff), `app-users.js` (admins create / change user profiles; the browser can only read `app_users`, migration 055), `visits.js` (Visitas: every answer filtered and redacted by `src/lib/visits.js`; the audit log never gets notes, contacts or the visited person's name). These use server-side env vars (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, plus `PIN_PEPPER` and `SESSION_SECRET` for sign-in) — distinct from the client-side `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY`. Keep both pairs in sync in `.env`; they point at the same project but are separate variables.

### Deployment

Vercel auto-deploys on push to `main` (team: `mcc-newark-dev-s-projects`, project: `mcc-newark-hub`, renamed from `newark-events-app` on 2026-10-31). The `dist/` folder is gitignored — Vercel builds from source. Live at `mcc-newark-hub.vercel.app` (new primary domain) — `mcc-newark-events.vercel.app` stays attached and unredirected so existing printed badge QR codes and shared links keep working.
