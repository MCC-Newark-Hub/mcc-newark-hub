# Visitas — visit requests, schedule and records

Date: 2026-12-01 · Status: design approved in chat, awaiting spec review

## Goal

Pastors and GAs visit people: members who stopped coming, the sick, newcomers, and families on a routine
pastoral round. Today this lives in people's heads and phones. The Hub should keep who asked for a visit,
when it is scheduled, when it happened, who went, and what to follow up on, without exposing pastoral notes
to people who should not read them.

Success:
- A GA leader or GA secretary requests, schedules and records a visit to someone in their GA from a phone.
- A GA leader can ask the pastor for a pastoral visit; the pastor can ask a GA to visit someone.
- The pastor sees everything. Nobody else reads the notes of a visit made by the pastor alone.
- Staff see, per period, how many visits happened per church / GA / type / reason, and who has gone
  longest without a visit.

## Decisions (from the brainstorm)

| Question | Answer |
|---|---|
| What is a visit | All four reasons: member away (*afastado*), sick / hospital, newcomer, routine pastoral visit |
| Who leads it | Two kinds: **Pastoral** (the pastor visits) and **GA** (the GA visits a member or a family of the GA). Either can include the other: "Pastor presente?" on a GA visit, "GA participa?" on a pastoral one (`joint`) |
| Who is visited | A member or a family from the directory, or a newcomer typed in (name, phone, address) |
| Who records / sees | Admin and pastor (everything, with the limits below); Secretaria (clerk) metadata of their churches; GA leader and GA secretary their own GAs |
| GA secretary | A **new Hub profile `ga_secretary`** with `ga_ids`, which sees only the Visitas tab |
| Pastoral privacy | A pastoral visit by the pastor alone: pastor sees everything, admin metadata only, nobody else sees it. A joint visit: pastor, admin and GA leader see everything; the GA secretary only when `secretary_can_see` is set |
| Lifecycle | Request → Scheduled → Done (or Canceled). "Precisa retorno" on a done visit creates the next request |
| Extras in v1 | Report per period (metadata only, CSV); "Sem visita" list (members with no done visit for X months); visit history on the member's card |
| Leader | A required **Dirigente** (a directory member who led the visit) on every done visit, apart from the team (from the SGI V2 reference) |
| Family visits | Picking a family lists its members, all ticked; untick who was not home (`present_member_ids`). The visited family stays separate from the visiting team |
| Storage | **Server-only** table + `api/visits.js` (like `trumpet_guests`, migration 054): the repo is public and the anon key ships in the bundle, so the browser must never read notes directly |

Reference: SGI V2 "Nova Visita" (date, type, dirigente, Visita de Pastor, family, participants member /
assisted, description). Kept: dirigente, pastor toggle, family, non-members. Changed: visited people and
visiting team are two lists, not one "Participantes" list.

Out of scope (YAGNI): per-member attendance from the Frequência (the census stores headcounts only, so
"away" cannot be detected automatically), a public link, reminders by SMS / e-mail, attachments, a
manual "afastado" flag on members.

## Terms

- **Metadata** = person (name, church, GA), kind, joint, reason, status, requested / scheduled / visited
  dates, who requested, the dirigente, who visited, who of the family was home. **Not** metadata: `notes`, `request_note`, `guest_phone`,
  `guest_address`.
- **Private visit** = `kind = 'pastoral' AND NOT joint` (the pastor alone).

## Data — migration `062_visits.sql`

```sql
CREATE TABLE IF NOT EXISTS visits (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind       text NOT NULL CHECK (target_kind IN ('member', 'family', 'guest')),
  member_id         text REFERENCES members(id) ON DELETE SET NULL,
  family_id         text REFERENCES families(id) ON DELETE SET NULL,
  target_name       text NOT NULL CHECK (char_length(btrim(target_name)) BETWEEN 1 AND 120),
  guest_phone       text CHECK (guest_phone IS NULL OR char_length(guest_phone) <= 40),
  guest_address     text CHECK (guest_address IS NULL OR char_length(guest_address) <= 300),
  church            text NOT NULL CHECK (char_length(church) BETWEEN 1 AND 120),
  ga_id             text REFERENCES assistance_groups(id) ON DELETE SET NULL,
  kind              text NOT NULL CHECK (kind IN ('pastoral', 'ga')),
  joint             boolean NOT NULL DEFAULT false,
  reason            text NOT NULL CHECK (reason IN ('away', 'sick', 'newcomer', 'routine')),
  status            text NOT NULL DEFAULT 'requested'
                      CHECK (status IN ('requested', 'scheduled', 'done', 'canceled')),
  request_note      text CHECK (request_note IS NULL OR char_length(request_note) <= 2000),
  requested_by      text,             -- app_users.id
  requested_by_name text,
  requested_at      timestamptz NOT NULL DEFAULT now(),
  scheduled_for     date,
  visited_on        date,
  leader_member_id  text REFERENCES members(id) ON DELETE SET NULL,   -- Dirigente
  leader_name       text CHECK (leader_name IS NULL OR char_length(leader_name) <= 120),
  visitors          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- the rest of the team: [{ memberId?, name }]
  present_member_ids text[] NOT NULL DEFAULT '{}',        -- family visits: who was home
  notes             text CHECK (notes IS NULL OR char_length(notes) <= 4000),
  secretary_can_see boolean NOT NULL DEFAULT false,
  follow_up_of      uuid REFERENCES visits(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        text,
  CONSTRAINT visits_target CHECK (
    (target_kind = 'member' AND member_id IS NOT NULL) OR
    (target_kind = 'family' AND family_id IS NOT NULL) OR
    (target_kind = 'guest')
  ),
  CONSTRAINT visits_done_has_date CHECK (status <> 'done' OR visited_on IS NOT NULL),
  CONSTRAINT visits_done_has_leader CHECK (status <> 'done' OR leader_name IS NOT NULL),
  CONSTRAINT visits_ga_needs_ga CHECK (kind <> 'ga' OR ga_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS visits_ga_status ON visits (ga_id, status);
CREATE INDEX IF NOT EXISTS visits_member ON visits (member_id, visited_on DESC);
CREATE INDEX IF NOT EXISTS visits_family ON visits (family_id, visited_on DESC);
CREATE INDEX IF NOT EXISTS visits_church_date ON visits (church, visited_on DESC);

-- Server-only, like member_contacts (039) and trumpet_guests (054): RLS on, no policies, no browser privileges.
ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON visits FROM anon, authenticated;
GRANT ALL PRIVILEGES ON visits TO service_role;
```

- `target_name` is copied at creation (member name, family name, or the guest's name), so a list never
  needs a join and a deleted member still reads correctly.
- `church` and `ga_id` are copied at creation: from the member; for a family, from its members (the most
  common GA among `member_ids`, ties broken by the first member); for a guest, chosen in the form. A GA
  visit needs a GA; a private pastoral visit to a guest may have none.
- No CHECK on `app_users.sys_role` exists, so `ga_secretary` needs no migration.

## Access rules — `src/lib/visits.js` (pure, relative imports only, shared by the API and the UI)

`accessOf(profile, visit)` → `"full" | "meta" | null`, the union across the profile's roles (the best wins):

| Visit | pastor | admin | ga_leader (own GA) | ga_secretary (own GA) | clerk (own churches) |
|---|---|---|---|---|---|
| Private (pastoral, not joint) | full | meta | — | — | — |
| Joint (either kind) | full | full | full | full if `secretary_can_see`, else meta | meta |
| GA only (kind ga, not joint) | full | full | full | full | meta |

"Own GA" = `visit.ga_id ∈ profile.gaIds`. "Own churches" = `inClerkScope(clerkCities(profile), visit.church)`.

`redact(visit, access)` drops `notes`, `request_note`, `guest_phone`, `guest_address` for `meta`.

`canEdit(profile, visit)` (schedule, complete, update, cancel):
- pastor: any visit.
- admin: any visit except private ones.
- ga_leader / ga_secretary: visits of their GAs that are not private, and where their access is `full`.
- clerk: never.

`canCreate(profile, input)`:
- pastor: any kind.
- admin: kind `ga`, or `pastoral` with `joint`.
- ga_leader / ga_secretary: kind `ga` in their GAs; or kind `pastoral` with `joint = true` in their GAs
  ("Pedir visita pastoral": the GA stays in it, so it can see it).
- clerk: never.

Other pure helpers: `cleanVisitInput(body)` (validation, trimming, enums, dates `YYYY-MM-DD`),
`gaOfFamily(family, members)`, `buildReport(visits, gas, { from, to }, profile)`,
`staleMembers(members, lastVisitByMember, { months, today })`. A member's last visit is the latest done visit
where they are the member target, or are in `present_member_ids` of a family visit.

## Server — `api/visits.js`

POST only, `{ action, ... }`, signed-in staff (`currentUser`), service-role `restClient`, like
`api/trumpet-guests.js`. Every response goes through `accessOf` + `redact`; rows with `null` access are
never returned.

| Action | Body | Returns |
|---|---|---|
| `list` | `{ status?: "open" \| "done" \| "canceled", from?, to? }` | `{ visits }` visible to the caller |
| `history` | `{ memberId }` or `{ familyId }` | `{ visits }` (done and open), newest first |
| `create` | visit input; `status` `requested` or `done` | `{ visit }` |
| `update` | `{ id, ...fields }` | `{ visit }` |
| `schedule` | `{ id, date }` | `{ visit }` (status `scheduled`) |
| `complete` | `{ id, visitedOn, leaderMemberId, visitors, presentMemberIds?, notes?, secretaryCanSee?, followUpOn? }` | `{ visit, followUp? }`; `followUpOn` creates a new `requested` visit (same person, kind, joint, GA; reason kept; `follow_up_of` set; `scheduled_for = followUpOn`) |
| `cancel` | `{ id }` | `{ visit }` |
| `stale` | `{ months: 3 \| 6 \| 12 }` | `{ lastVisits: [{ memberId, lastVisitOn }] }` for members in the caller's scope (the browser already has `members`; it lists those with no entry or an old one) |
| `report` | `{ from, to }` | `{ report }` church → GA → counts by kind / reason / status. Admin, pastor, clerk only. Private visits count only for pastor and admin |

- Writes use `Prefer: return=representation`; zero rows back → `404 not_found` (the `.select()` rule).
- Errors: `400 invalid_*`, `401` not signed in, `403 forbidden`, `404 not_found`, `500 server_error`.
- `audit_log` gets the action, the visit id and the actor — never notes, request notes or contacts.
- For `stale` and `report`, reading is paged (`fetchAll`, 1000 rows a page), as in `trumpet-guests.js`.

## Profile `ga_secretary`

- `SYS_ROLES` (`src/lib/appUserRules.js`) gains `ga_secretary`; `ga_ids` kept for it as for `ga_leader`.
- Labels: "Secretário(a) de GA" / "GA Secretary" (`roleView.js`, `App.jsx`, `AdminView.jsx`); the GA picker
  in Usuários & PINs shows for it too.
- `SECTION_ROLES.assistance` gains `ga_secretary`; no other section does. Home shows only the Assistência tile.
- `AssistanceSection` tab roles: Visitas = admin, pastor, clerk, ga_leader, ga_secretary.
- Default landing after login for a profile whose only role is `ga_secretary`: `/assistance`.

## UI — tab **Visitas** in `/assistance` (`src/sections/assistance/VisitsTab.jsx` and parts)

Pills at the top: **Pendentes · Feitas · Sem visita · Relatório** (Relatório only for admin, pastor,
clerk). A **+ Nova visita** button for anyone who can create.

- **Pendentes** — `requested` and `scheduled`, overdue first (scheduled date past, then oldest request).
  Card: person, GA, kind (+ "com pastor" / "com GA"), reason, who requested and when, scheduled date, a
  "Retorno" badge when `follow_up_of` is set. Actions per `canEdit`: Agendar (date), Registrar visita
  (opens the form on the done step), Cancelar (confirm).
- **Feitas** — done visits, filters: period (default last 3 months), GA, kind, reason, name search.
  Tapping the person opens their **history** (action `history`).
- **Sem visita** — members of the caller's GAs (GA roles) or churches (staff), with no done visit in the
  last 3 / 6 / 12 months (default 6) or never; oldest first; **Pedir visita** opens the form prefilled.
- **Relatório** — period picker; table church → GA with counts by kind and reason, plus open and canceled, and visits per dirigente;
  **CSV** of the same numbers (no names of private visits for clerks, no notes for anyone).
- **Detail** — dirigente on top, kind and reason chips, date, the person or family (with who was home), the
  team, notes when `full`. Mobile first; one search box that selects (no separate search + dropdown).
- **Form (modal)** — Person (directory search: member or family; or "Visitante novo" with name, phone,
  address, church and GA); Kind (GA roles: "Visita do GA" or "Pedir visita pastoral"); joint checkbox
  ("Pastor presente?" on GA, "GA participa?" on pastoral); Reason; **Already done / Request**. Done: date,
  **Dirigente** (required, one directory search), team (multi-select from the directory + free name);
  for a family, its members listed and ticked — untick who was not home; notes, "Precisa retorno?" with a date,
  "Secretário(a) pode ver" when joint. Request: request note, optional date.
- **History on the member card** — `MemberEditModal` (Directory) shows a "Visitas" block with the latest
  visits the viewer can see (action `history`) and a link to the tab. GA secretaries don't reach the
  Directory; their history is inside the tab.

Writes wait for the API (not optimistic): the modal stays open with what was typed and a toast on error.
In local dev (no serverless functions) the API answers 404 and the tab shows a notice that visits need the deployed app (no in-memory store, unlike Trombetas).
All strings in PT and EN (`src/i18n/strings.js`); layout per `FRONTEND_SYSTEM_GUIDELINES.md`.

## Tests (Vitest)

- `src/test/visits.test.js` — the whole access matrix (each role × private / joint / GA-only × own / other
  GA or church), `redact`, `canEdit`, `canCreate`, `cleanVisitInput`, `gaOfFamily`, `buildReport`,
  `staleMembers`.
- `src/test/visitsApi.test.js` — the handler with `restClient` / `currentUser` mocked: every action per
  role, 403 / 404, redaction in `list` and `history`, follow-up creation, audit log without notes.
- `src/test/visitsTab.test.jsx` — pills and buttons per role, form kinds for GA roles, the dev notice.
- Updates: `appUsersApi` / `appUserRules` (ga_secretary accepted, gaIds kept), `roleVisibility`,
  `assistanceAccess`, `hubAssistance` (ga_secretary sees only Assistência › Visitas).

## Rollout

1. PR against `main` with migration `062_visits.sql`, code, tests and a CHANGELOG `[Unreleased]` entry
   (Added + Database).
2. Migration applied to production **only with explicit approval**, before the merge.
3. Merge → Vercel deploys. Admins then create GA secretary profiles in Configurações › Usuários & PINs.
4. CLAUDE.md: add `visits` to the server-only tables, `api/visits.js` to the serverless list, and update the
   `/assistance` row.
