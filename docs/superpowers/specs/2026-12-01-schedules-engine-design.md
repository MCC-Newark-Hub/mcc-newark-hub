# Schedules engine (Escalas) — design

Date: 2026-12-01 · Status: draft for review

## Goal

Replace the two hand-built schedules in Escalas (Portaria with its own generator, Flores as a plain list) with one
configurable engine that serves every rotation the church runs: Porta, Flores, Professoras, Tradução, Som/Projeção,
Instrumentistas, and any future one, without code changes.

Success looks like:

- An admin creates or edits a schedule type on screen: who is eligible, which services it covers, its positions, its
  repetition rules, and which team runs it.
- The leader of that team (e.g. Anderson → Grupo de Louvor → Instrumentistas, Wenderson → Som & Projeção,
  Marcos → Professoras) manages people, availability, the month, and publishing — only for their own schedules.
- Everyone can see who serves when, across all schedules, in a calendar (month, week, day, agenda), internally and on
  a public page.
- Porta keeps working exactly as today, including links already shared.

## Decisions taken

| Topic | Decision |
|---|---|
| What varies per type | Eligibility, services covered, positions per service, repetition rules — all of them |
| Who configures | Admin, on screen; rules stored in the database |
| Generation modes | Two: `availability` (automatic, from marked days) and `manual` (person in charge fills the month). Others (fixed rotation, self sign-up) are out of scope; `mode` leaves room for them |
| Unit | `service` (Porta, Som, Tradução, Instrumentistas, Professoras) or `week` (Flores: one person per week, filled monthly) |
| Positions | Named positions per type, each with a count and its own eligibility filter |
| Ownership | Schedule linked to a team; that team's leaders (`app_users.team_leads`) are in charge; only the admin changes rules |
| Cross-schedule conflicts | Warned (⚠️), never blocked |
| Porta | Migrated into the engine; `/portaria` links redirect |
| Public pages | One combined `/escalas` calendar plus one page per schedule |
| 24h prayer (Oração) | Stays as is; different model, not part of the engine |
| Approach | Normalized tables (approach A), not JSON config and not per-type code |

## 1. Data model — migration 052

All new tables follow the CLAUDE.md rule: `DISABLE ROW LEVEL SECURITY` + `GRANT ALL ... TO anon, authenticated,
service_role`, verified with `relrowsecurity = false`.

### `schedule_types`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `slug` | text unique | `^[a-z0-9-]{2,40}$`; used in public URLs (`portaria`, `flores`, `som`…) |
| `name_pt`, `name_en` | text | 1–60 chars |
| `color` | text | hex, e.g. `#8B0000` |
| `icon` | text | lucide icon name from a fixed allow-list |
| `team_id` | uuid → `teams(id)` ON DELETE SET NULL | leaders of this team are in charge |
| `mode` | text | `availability` \| `manual` |
| `unit` | text | `service` \| `week` |
| `slots` | text[] | subset of `mon,tue,wed,thu,sat,ebd,sun`; ignored when `unit = week` |
| `rule_once_per_week` | boolean default true | |
| `rule_no_consecutive_same_slot` | boolean default true | |
| `rule_balance_load` | boolean default true | |
| `is_active` | boolean default true | archived types keep their history |
| `sort_order` | int default 0 | |
| `created_at` | timestamptz | |

### `schedule_positions`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `type_id` | uuid → `schedule_types` ON DELETE CASCADE | |
| `name_pt`, `name_en` | text | |
| `count` | int 1–10 | people per service (or per week) |
| `roles` | text[] default '{}' | names from the `functions` catalogue; empty = any |
| `instruments` | text[] default '{}' | empty = any |
| `gender` | text null | `F` \| `M` \| null (any) |
| `is_active` | boolean default true | a position in use is archived, not deleted |
| `sort_order` | int | |

Filter semantics: within one field the values are OR (Obreiro **or** Diácono); across fields they are AND (role **and**
gender). Matching reads `rolesOf(member)` from `src/lib/memberRoles.js`, `member.instruments`, `member.gender`.

### `schedule_people`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `type_id` | uuid → `schedule_types` ON DELETE CASCADE | |
| `member_id` | text → `members(id)` ON DELETE SET NULL | optional; free names allowed, as on Porta today |
| `name` | text 1–80 | |
| `days` | text[] default '{}' | availability; used only in `availability` mode |
| `position_ids` | uuid[] default '{}' | positions this person may fill; pre-filled from filters, editable |
| `is_active` | boolean default true | |
| `created_at` | timestamptz | |

Unique on `(type_id, lower(name))`. One person may be on several types (one row each).

### `schedule_months`

PK `(type_id, month)`; `month` matches `^\d{4}-(0[1-9]|1[0-2])$`; `generated_at`, `published_at` (null = draft).

### `schedule_assignments`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `type_id`, `month` | FK → `schedule_months` ON DELETE CASCADE | |
| `service_date` | date | for `unit = week`, the Monday of the week |
| `slot` | text null | null when `unit = week` |
| `position_id` | uuid → `schedule_positions` ON DELETE SET NULL | |
| `person_id` | uuid → `schedule_people` ON DELETE SET NULL | |
| `person_name` | text 1–80 | kept so history survives deletes |
| `created_at` | timestamptz | |

Unique index on `(type_id, service_date, coalesce(slot, ''), position_id, lower(person_name))`. Index on
`(service_date, type_id)` for the calendar.

### Seed and data migration (same migration)

Six types are created pre-filled. Team links are set where a matching team exists (`Grupo de Louvor`,
`Som & Projeção`, `Tradução`, `Professoras`); otherwise `team_id` stays null and the admin sets it.

| Type | Mode | Unit | Slots | Positions (count · filter) |
|---|---|---|---|---|
| Portaria | availability | service | all 7 | Porta (count = `per_service` of the latest `door_months` row, default 1) · roles Obreiro, Diácono |
| Flores | manual | week | — | Flores (1) · gender F |
| Professoras | availability | service | `{ebd}` | one per class (1 each) · the matching `Professor(a) de …` role |
| Tradução | availability | service | all 7 | Tradutor (1) · roles Tradutor, Intérprete de Libras |
| Som/Projeção | availability | service | all 7 | Som (1) · Operador de Som; Projeção (1) · Operador de Projeção |
| Instrumentistas | availability | service | all 7 | Instrumentista (2) · role Instrumentista; admin can split per instrument |

Exact role names are taken from the `functions` catalogue at implementation time, not typed by hand.

Data copied:

- `door_workers` → `schedule_people` (type `portaria`, all enabled for the Porta position), `door_months` →
  `schedule_months`, `door_assignments` → `schedule_assignments`. Ids are preserved where possible so references hold.
- `schedule_rotations` (type `flores`) → `schedule_people` + `schedule_assignments` (week = Monday of
  `service_date`). Its schema has no migration file in the repo; confirm its live columns before writing the copy.

The old tables become read-only by convention for one release and are dropped in a later migration (step 4 below).

## 2. Generator — `src/lib/scheduleEngine.js`

Generalizes `src/lib/doorSchedule.js`. Pure functions, no I/O.

```
units(month, type)   → [{ date, slot }]  for unit = service (only type.slots)
                       [{ date: monday, slot: null }] for unit = week
generate({ type, positions, people, units, history, seed })
  → { assignments: [{ date, slot, positionId, personId, personName }],
      uncovered:   [{ date, slot, positionId, missing }],
      exceptions:  [{ date, slot, positionId, personId, personName, rule }] }
```

Fill order: unit → position (sort_order) → seat (1..count). For each seat, candidates are filtered and ranked:

0. Hard rules, never broken: person active; enabled for the position; marked that day (`availability` only); not
   already in another position of the same unit in this schedule.
1. `rule_once_per_week`: not twice in the same Monday–Sunday week.
2. `rule_no_consecutive_same_slot`: not the same slot in consecutive weeks.
3. `rule_balance_load`: load proportional to the number of days each person can cover.
4. Seeded random tiebreak; generating again yields another valid schedule.

Rules 1–2 give way only when every available candidate breaks them; each such case is recorded in `exceptions`.
Seats nobody can fill go to `uncovered`. `history` (previous month, and next month if it exists) keeps the rules valid
across the month boundary.

`manual` mode does not call `generate`; it uses `units()` to lay out empty rows and `uncovered` to flag empty weeks.

The engine sees one schedule at a time. Cross-schedule conflicts (same member, same date and slot, two types) are
computed separately by `findConflicts(assignments)` and shown as warnings.

Porta compatibility: with all rules on and one position, output must equal today's generator for the same seed.
`doorSchedule`'s tests are ported unchanged and must pass. `doorSchedule.js` calendar helpers (`monthKey`,
`shiftMonth`, `monthGrid`, `weekOf`) move to a shared `src/lib/scheduleCalendar.js`.

## 3. Access and screens

### Access — `src/lib/sectionAccess.js`

- `canSeeSection(user, "schedule")`: today's roles (admin, clerk, pastor, treasurer) as before; a `team_leader` gets in
  only if one of their `teamLeads` (team **names**) is the team of an active schedule type. The check needs the types
  and teams, which come from app data (`schedule_types` added to the load in `useAppData`).
- `canManageSchedule(user, type, teams)`: admin, clerk, pastor, treasurer → any type; team leader → only types whose
  team they lead.
- `canConfigureSchedules(user)`: admin only.
- Team leaders see other schedules' **published** months read-only in the calendar.

### Escalas section — `src/sections/schedule/ScheduleSection.jsx`

Tabs are built from data instead of the fixed list:

1. **Calendário** (default) — section 4.
2. One tab per schedule type the user can manage (type color/icon).
3. **Oração 24h** — unchanged.
4. **⚙️ Configurar** — admin only.

### Schedule screen — `ScheduleTypeTab.jsx` (replaces `DoorTab.jsx` and `RotationTab.jsx`)

- **Pessoas**: directory search limited to members matching any of the type's position filters; free names allowed;
  per-person position checkboxes; a person who no longer matches a filter shows an "out of filter" badge and is not
  removed automatically.
- **Disponibilidade**: person × slot matrix, only the type's slots, only in `availability` mode.
- **Mês**: month navigation; *Gerar* (availability) or an editable empty grid (manual); per-cell edits; uncovered seats
  and exceptions highlighted; ⚠️ cross-schedule conflicts; *Publicar* / *Despublicar*; copy public link.

### Configuration — `ScheduleConfigTab.jsx`

List of types (active and archived) → form: names, slug, color, icon, team, mode, unit, slots, rule switches, and the
positions list (name, count, role and instrument multi-selects from the `functions` catalogue and the instruments list,
gender). Archiving hides a type everywhere except the configuration list; history is kept. A type whose team has no
leader shows a warning here.

## 4. Calendar and public pages

### `ScheduleCalendar` component

- Views: **Mês**, **Semana**, **Dia**, **Agenda** (continuous list of upcoming services grouped by date). Default is
  Agenda on phones, Mês on desktop.
- Data: one query on `schedule_assignments` for the visible range, joined with type and position.
  Everyone sees published months; the person in charge also sees drafts of their own schedules, the admin sees all
  drafts; drafts render with a dashed border.
- Each service lists schedules → positions → names, colored by type. Week-unit schedules render as a bar across the
  week. Month cells show a compact summary (colored dots + count) that expands on click.
- Filters: one chip per schedule (all on by default) and **Só eu** (assignments of the logged-in user's linked member).
- Conflicts from `findConflicts` are highlighted in Dia, Semana and Agenda.
- Grouping and range logic live in pure helpers (`src/lib/scheduleCalendar.js`) so they can be unit-tested.

### Public routes (outside `PublicLayout`, like `/portaria` today)

| Path | Content |
|---|---|
| `/escalas` | Combined calendar of published months, all four views, schedule chips, no "Só eu" |
| `/escalas/:slug/:month?` | One schedule, month view by default |
| `/portaria/:month?`, `/door-schedule` | Redirect to `/escalas/portaria/:month` |

Public pages show names, positions and dates only — never contacts. Reads are anonymous, as on `/portaria` today.

### i18n

All new labels in PT and EN in `src/i18n/strings.js`. Type and position labels come from `name_pt` / `name_en`.

## 5. Errors and data integrity

- Saving a month uses the existing pattern from `replaceMonthAssignments`: keep the old rows, delete, insert, and put
  the old rows back if the insert fails — a published month is never left empty.
- Every UPDATE/DELETE chains `.select()` and checks affected rows.
- Deleting a person or position never erases history: FKs are `ON DELETE SET NULL` and `person_name` is kept.
  Positions in use are archived instead of deleted.
- A filter change never removes people; it flags them.
- A schedule whose team has no leader is visible only to admin/clerk/pastor/treasurer, with a warning in Configurar.

## 6. Tests (Vitest)

- `scheduleEngine`: ported Porta tests (identical output); positions with filters; `unit = week`; EBD-only;
  each rule switched off; exceptions and uncovered seats; history across month boundary.
- Filter matching: OR within a field, AND across fields, gender, instruments, legacy single `role`.
- `sectionAccess`: team leader with and without a linked schedule; admin-only configuration.
- `scheduleCalendar`: range and grouping per view; week bars; `findConflicts`.

## 7. Delivery order

One spec, several PRs, each updating `CHANGELOG.md` and the routes/tables in `CLAUDE.md`:

1. Migration 052 (tables, six seeded types, Porta and Flores data copy) + `scheduleEngine` + `scheduleCalendar`
   helpers + tests.
2. Generic schedule screen + Configurar, replacing `DoorTab` and `RotationTab`; team-leader access.
3. Calendar (internal and public) + `/escalas` routes + `/portaria` redirects.
4. Later migration dropping `door_workers`, `door_months`, `door_assignments` and `schedule_rotations` after
   production confirms the copy.

## Out of scope

- Fixed-rotation and self sign-up modes.
- Swap requests between people, notifications/reminders, and per-assignment notes.
- Moving Oração 24h or Culto Profético › Grupos into the engine.
- Blocking cross-schedule conflicts.
