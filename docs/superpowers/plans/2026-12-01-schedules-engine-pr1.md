# Schedules Engine — PR 1 (data + engine) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lay the foundation of the configurable schedules engine: database tables seeded with the six schedules and
the Porta/Flores data copied in, plus the pure engine, filter, calendar, access and data-access modules, all tested.
No screen changes in this PR — Escalas keeps running on the old Porta/Flores code until PR 2.

**Architecture:** One SQL migration creates five normalized tables (`schedule_types`, `schedule_positions`,
`schedule_people`, `schedule_months`, `schedule_assignments`). Pure modules under `src/lib/` hold the logic:
`scheduleCalendar.js` (dates, units, view ranges, conflicts), `scheduleFilters.js` (who matches a position),
`scheduleEngine.js` (the generator, generalized from `doorSchedule.js` and proven identical to it for Porta),
`scheduleData.js` (Supabase access) and new helpers in `sectionAccess.js`.

**Tech Stack:** React 18 + Vite, Supabase (Postgres), Vitest + Testing Library. Path alias `@/` → `src/`.

**Spec:** `docs/superpowers/specs/2026-12-01-schedules-engine-design.md` (sections 1, 2, 3-Access, 4-helpers, 5, 6, and
step 1 of section 7). PRs 2 (screens), 3 (calendar + public routes) and 4 (drop old tables) get their own plans.

## Global Constraints

- Work from `origin/main` in a fresh worktree on branch `feat/schedules-engine` (superpowers:using-git-worktrees). The
  current checkout (`fix/role-sync`) is behind `main` and has unrelated uncommitted work — do not touch it.
- Migration number: the next free one on `main` — **063** (062 went to `062_visits.sql` on `main`) (`main` ends at `061_member_birth_marital_status.sql`). Re-check with `ls migrations | tail -3` before creating the file and rename everything in this plan if it moved.
- Every new table: `ALTER TABLE … DISABLE ROW LEVEL SECURITY;` + `GRANT ALL PRIVILEGES ON … TO anon, authenticated, service_role;` (CLAUDE.md "Critical — new tables"). These tables hold names, positions and dates only — no contacts — so they are browser-readable like `door_*`.
- Every UPDATE/DELETE chains `.select()` and checks the result (CLAUDE.md).
- Code, comments and docs in English; every UI string PT + EN (none in this PR).
- `CHANGELOG.md` under `[Unreleased]` and `CLAUDE.md` "Supabase Tables" updated in this PR (CLAUDE.md "Changelog").
- `npm run dev` talks to the **production** Supabase: never click write actions in a local preview, and never apply the migration yourself — the user applies it in the Supabase SQL editor (Task 7).
- Slots are exactly `mon, tue, wed, thu, sat, ebd, sun`; a week runs Monday–Sunday (`weekOf`).
- Porta compatibility: with all rules on and one position, `generate()` must return exactly what `generateSchedule()` returns for the same seed.

## Review Focus

1. **A month whose last week starts in it and ends in the next** (Nov 30 2026 is a Monday) — a week-unit schedule must list that week in November, not December, and never in both. Pinned in Task 2.
2. **A person enabled for two positions of the same service** (e.g. Som and Projeção) — must never be placed twice in one service. Pinned in Task 4.
3. **A position needing more people than are eligible** — the seats that cannot be filled must be reported in `uncovered` with the right `missing` count, per position, and the filled ones kept. Pinned in Task 4.
4. **A member stored with only the legacy single `role`** (no `roles` array) — must still match a role filter. Pinned in Task 3.
5. **Deleting a person or a position after months were published** — history must keep the name (`ON DELETE SET NULL` + `person_name`), never cascade-delete assignments. Pinned in Task 1.

---

## File map

| File | Responsibility |
|---|---|
| Create `migrations/063_schedules_engine.sql` | Tables, RLS/grants, six seeded types and their positions, Porta + Flores data copy |
| Create `src/test/schedulesMigration.test.js` | Static checks on the migration text (RLS, grants, FKs, seeds) |
| Create `src/lib/scheduleCalendar.js` | Slots, month keys, month services/weeks/units, grid, `weekOf`, view ranges, day grouping, cross-schedule conflicts |
| Modify `src/lib/doorSchedule.js` | Import the moved helpers and `rng` instead of defining them; re-export the same names |
| Create `src/test/scheduleCalendar.test.js` | Calendar helpers |
| Create `src/lib/scheduleFilters.js` | Does a member match a position; which positions; eligible members |
| Create `src/test/scheduleFilters.test.js` | Filters |
| Create `src/lib/scheduleEngine.js` | `rng`, `generate()` |
| Create `src/test/scheduleEngine.test.js` | Engine, incl. equivalence with `generateSchedule` |
| Modify `src/lib/sectionAccess.js` | `scheduleTeamNames`, `canManageSchedule`, `canConfigureSchedules`, team-leader branch of `canSeeSection` |
| Create `src/test/scheduleAccess.test.js` | Access helpers |
| Create `src/lib/scheduleData.js` | Row mappers, fetchers, `replaceScheduleMonth`, `toAssignmentRows` |
| Create `src/test/scheduleData.test.js` | Data access with a mocked client |
| Modify `migrations/README.md`, `CLAUDE.md`, `CHANGELOG.md` | Docs |

---

### Task 1: Migration 063 — tables, seeds and data copy

**Files:**
- Create: `migrations/063_schedules_engine.sql`
- Test: `src/test/schedulesMigration.test.js`

**Interfaces:**
- Produces (used by every later PR): tables and columns exactly as below; type slugs `portaria`, `flores`, `professoras`, `traducao`, `som`, `instrumentistas`.

- [ ] **Step 1: Write the failing test**

```js
// src/test/schedulesMigration.test.js
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const sql = readFileSync(resolve(process.cwd(), "migrations/063_schedules_engine.sql"), "utf8");
const TABLES = ["schedule_types", "schedule_positions", "schedule_people", "schedule_months", "schedule_assignments"];

describe("migration 063 — schedules engine", () => {
  it.each(TABLES)("creates %s with RLS disabled and browser grants", (t) => {
    expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${t}\\b`));
    expect(sql).toMatch(new RegExp(`ALTER TABLE ${t} DISABLE ROW LEVEL SECURITY;`));
    expect(sql).toMatch(new RegExp(`GRANT ALL PRIVILEGES ON ${t} TO anon, authenticated, service_role;`));
  });

  it("keeps history when a person or a position is deleted", () => {
    expect(sql).toMatch(/position_id\s+uuid\s+REFERENCES schedule_positions\(id\) ON DELETE SET NULL/);
    expect(sql).toMatch(/person_id\s+uuid\s+REFERENCES schedule_people\(id\) ON DELETE SET NULL/);
    expect(sql).toMatch(/person_name\s+text\s+NOT NULL/);
  });

  it("seeds the six schedule types", () => {
    for (const slug of ["portaria", "flores", "professoras", "traducao", "som", "instrumentistas"]) {
      expect(sql).toContain(`('${slug}',`);
    }
  });

  it("copies Porta and Flores and runs in one transaction", () => {
    expect(sql).toMatch(/FROM door_workers/);
    expect(sql).toMatch(/FROM door_assignments/);
    expect(sql).toMatch(/to_regclass\('public\.schedule_rotations'\)/);
    expect(sql.trim().startsWith("--")).toBe(true);
    expect(sql).toMatch(/\nBEGIN;/);
    expect(sql).toMatch(/\nCOMMIT;/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/schedulesMigration.test.js`
Expected: FAIL with `ENOENT: no such file or directory … 063_schedules_engine.sql`

- [ ] **Step 3: Write the migration**

```sql
-- 063: Schedules engine (Escalas). One configurable engine for every rotation: Porta, Flores, Professoras,
-- Tradução, Som/Projeção, Instrumentistas, and any schedule an admin adds later.
--   schedule_types        one row per schedule: team in charge (its leaders manage it), mode (availability |
--                         manual), unit (service | week), services covered, repetition rules.
--   schedule_positions    positions of a schedule, each with a head count and its own eligibility filter
--                         (roles OR'd, instruments OR'd, gender; fields AND'd; empty = any).
--   schedule_people       who serves on a schedule, the service days they can cover, the positions they may fill.
--   schedule_months       a generated / filled month per schedule; published_at NULL = draft.
--   schedule_assignments  who serves where. person_name is kept so history survives deleting a person or position.
-- Copies door_workers / door_months / door_assignments into the `portaria` schedule and schedule_rotations
-- (type 'flores', if the table exists) into `flores`. The old tables are left in place (dropped in a later
-- migration). Names, positions and dates only — no contacts — so the tables are browser-readable like door_*.
-- Idempotent.

BEGIN;

CREATE TABLE IF NOT EXISTS schedule_types (
  id                            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                          text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name_pt                       text        NOT NULL CHECK (char_length(name_pt) BETWEEN 1 AND 60),
  name_en                       text        NOT NULL CHECK (char_length(name_en) BETWEEN 1 AND 60),
  color                         text        NOT NULL DEFAULT '#8B0000' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon                          text        NOT NULL DEFAULT 'calendar'
                                            CHECK (icon IN ('calendar','door-open','flower-2','graduation-cap','languages','speaker','music')),
  team_id                       uuid        REFERENCES teams(id) ON DELETE SET NULL,
  mode                          text        NOT NULL CHECK (mode IN ('availability','manual')),
  unit                          text        NOT NULL CHECK (unit IN ('service','week')),
  slots                         text[]      NOT NULL DEFAULT '{}'
                                            CHECK (slots <@ ARRAY['mon','tue','wed','thu','sat','ebd','sun']::text[]),
  rule_once_per_week            boolean     NOT NULL DEFAULT true,
  rule_no_consecutive_same_slot boolean     NOT NULL DEFAULT true,
  rule_balance_load             boolean     NOT NULL DEFAULT true,
  is_active                     boolean     NOT NULL DEFAULT true,
  sort_order                    int         NOT NULL DEFAULT 0,
  created_at                    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schedule_positions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id     uuid        NOT NULL REFERENCES schedule_types(id) ON DELETE CASCADE,
  name_pt     text        NOT NULL CHECK (char_length(name_pt) BETWEEN 1 AND 60),
  name_en     text        NOT NULL CHECK (char_length(name_en) BETWEEN 1 AND 60),
  count       int         NOT NULL DEFAULT 1 CHECK (count BETWEEN 1 AND 10),
  roles       text[]      NOT NULL DEFAULT '{}',
  instruments text[]      NOT NULL DEFAULT '{}',
  gender      text        CHECK (gender IS NULL OR gender IN ('F','M')),
  is_active   boolean     NOT NULL DEFAULT true,
  sort_order  int         NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schedule_people (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id      uuid        NOT NULL REFERENCES schedule_types(id) ON DELETE CASCADE,
  member_id    text        REFERENCES members(id) ON DELETE SET NULL,
  name         text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  days         text[]      NOT NULL DEFAULT '{}'
                           CHECK (days <@ ARRAY['mon','tue','wed','thu','sat','ebd','sun']::text[]),
  position_ids uuid[]      NOT NULL DEFAULT '{}',
  is_active    boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS schedule_people_name_uniq ON schedule_people (type_id, lower(name));

CREATE TABLE IF NOT EXISTS schedule_months (
  type_id      uuid        NOT NULL REFERENCES schedule_types(id) ON DELETE CASCADE,
  month        text        NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  generated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  PRIMARY KEY (type_id, month)
);

CREATE TABLE IF NOT EXISTS schedule_assignments (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id      uuid        NOT NULL,
  month        text        NOT NULL,
  service_date date        NOT NULL,
  slot         text        CHECK (slot IS NULL OR slot IN ('mon','tue','wed','thu','sat','ebd','sun')),
  position_id  uuid        REFERENCES schedule_positions(id) ON DELETE SET NULL,
  person_id    uuid        REFERENCES schedule_people(id) ON DELETE SET NULL,
  person_name  text        NOT NULL CHECK (char_length(person_name) BETWEEN 1 AND 80),
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (type_id, month) REFERENCES schedule_months(type_id, month) ON DELETE CASCADE
);
-- The same person can't be twice in the same position of the same service (or week).
CREATE UNIQUE INDEX IF NOT EXISTS schedule_assignments_person_uniq
  ON schedule_assignments (type_id, service_date, coalesce(slot, ''), position_id, lower(person_name));
CREATE INDEX IF NOT EXISTS schedule_assignments_date_idx ON schedule_assignments (service_date, type_id);
CREATE INDEX IF NOT EXISTS schedule_assignments_month_idx ON schedule_assignments (type_id, month);

ALTER TABLE schedule_types DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON schedule_types TO anon, authenticated, service_role;
ALTER TABLE schedule_positions DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON schedule_positions TO anon, authenticated, service_role;
ALTER TABLE schedule_people DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON schedule_people TO anon, authenticated, service_role;
ALTER TABLE schedule_months DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON schedule_months TO anon, authenticated, service_role;
ALTER TABLE schedule_assignments DISABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON schedule_assignments TO anon, authenticated, service_role;

-- ── The six schedules. Team links only where a matching team exists; Portaria and Flores start without one. ──
INSERT INTO schedule_types (slug, name_pt, name_en, color, icon, team_id, mode, unit, slots, sort_order)
SELECT v.slug, v.name_pt, v.name_en, v.color, v.icon, t.id, v.mode, v.unit, v.slots, v.sort_order
FROM (VALUES
  ('portaria',        'Portaria',        'Door Duty',        '#8B0000', 'door-open',      NULL::text,       'availability', 'service', '{mon,tue,wed,thu,sat,ebd,sun}'::text[], 1),
  ('flores',          'Flores',          'Flowers',          '#065f46', 'flower-2',       NULL,             'manual',       'week',    '{}'::text[],                            2),
  ('professoras',     'Professoras',     'Teachers',         '#b45309', 'graduation-cap', 'Professoras',    'availability', 'service', '{ebd}'::text[],                         3),
  ('traducao',        'Tradução',        'Translation',      '#0e7490', 'languages',      'Tradução',       'availability', 'service', '{mon,tue,wed,thu,sat,ebd,sun}'::text[], 4),
  ('som',             'Som/Projeção',    'Sound/Projection', '#4338ca', 'speaker',        'Som & Projeção', 'availability', 'service', '{mon,tue,wed,thu,sat,ebd,sun}'::text[], 5),
  ('instrumentistas', 'Instrumentistas', 'Musicians',        '#7c3aed', 'music',          'Grupo de Louvor','availability', 'service', '{mon,tue,wed,thu,sat,ebd,sun}'::text[], 6)
) AS v(slug, name_pt, name_en, color, icon, team, mode, unit, slots, sort_order)
LEFT JOIN teams t ON t.name = v.team
ON CONFLICT (slug) DO NOTHING;

-- ── Positions. Role names match the functions catalogue (FUNC_GROUPS in src/lib/memberRoles.js). ──
INSERT INTO schedule_positions (type_id, name_pt, name_en, count, roles, gender, sort_order)
SELECT st.id, v.name_pt, v.name_en, v.count, v.roles, v.gender, v.sort_order
FROM (VALUES
  ('portaria',        'Porta',          'Door',          COALESCE((SELECT per_service FROM door_months ORDER BY month DESC LIMIT 1), 1),
                                                         '{Obreiro,Diácono}'::text[],                    NULL::text, 1),
  ('flores',          'Flores',         'Flowers',       1, '{}'::text[],                                  'F',        1),
  ('professoras',     'Crianças 0-3',   'Children 0-3',  1, '{"Professor(a) de Crianças 0-3"}'::text[],   NULL,       1),
  ('professoras',     'Crianças',       'Children',      1, '{"Professor(a) de Crianças"}'::text[],       NULL,       2),
  ('professoras',     'Intermediários', 'Intermediates', 1, '{"Professor(a) de Intermediários"}'::text[], NULL,       3),
  ('professoras',     'Adolescentes',   'Teens',         1, '{"Professor(a) de Adolescentes"}'::text[],   NULL,       4),
  ('professoras',     'Jovens',         'Youth',         1, '{"Professor(a) de Jovens"}'::text[],         NULL,       5),
  ('professoras',     'Acessibilidade', 'Accessibility', 1, '{"Professor(a) - Acessibilidade"}'::text[],  NULL,       6),
  ('traducao',        'Tradutor',       'Translator',    1, '{Tradutor,"Intérprete de Libras"}'::text[],  NULL,       1),
  ('som',             'Som',            'Sound',         1, '{"Operador de Som"}'::text[],                NULL,       1),
  ('som',             'Projeção',       'Projection',    1, '{"Operador de Projeção"}'::text[],           NULL,       2),
  ('instrumentistas', 'Instrumentista', 'Musician',      2, '{Instrumentista}'::text[],                   NULL,       1)
) AS v(slug, name_pt, name_en, count, roles, gender, sort_order)
JOIN schedule_types st ON st.slug = v.slug
WHERE NOT EXISTS (SELECT 1 FROM schedule_positions p WHERE p.type_id = st.id AND p.name_pt = v.name_pt);

-- ── Porta: door_* → portaria. Ids are kept so worker_id → person_id still lines up. ──
INSERT INTO schedule_people (id, type_id, member_id, name, days, position_ids, is_active, created_at)
SELECT w.id, st.id, w.member_id, w.name, w.days, ARRAY[sp.id], w.is_active, w.created_at
FROM door_workers w
JOIN schedule_types st ON st.slug = 'portaria'
JOIN schedule_positions sp ON sp.type_id = st.id AND sp.name_pt = 'Porta'
ON CONFLICT DO NOTHING;

INSERT INTO schedule_months (type_id, month, generated_at, published_at)
SELECT st.id, m.month, m.generated_at, m.published_at
FROM door_months m
JOIN schedule_types st ON st.slug = 'portaria'
ON CONFLICT DO NOTHING;

INSERT INTO schedule_assignments (id, type_id, month, service_date, slot, position_id, person_id, person_name, created_at)
SELECT a.id, st.id, a.month, a.service_date, a.slot, sp.id, pe.id, a.worker_name, a.created_at
FROM door_assignments a
JOIN schedule_types st ON st.slug = 'portaria'
JOIN schedule_positions sp ON sp.type_id = st.id AND sp.name_pt = 'Porta'
LEFT JOIN schedule_people pe ON pe.id = a.worker_id
ON CONFLICT DO NOTHING;

-- ── Flores: schedule_rotations (type 'flores') → flores, one row per week (the Monday of service_date).
--    The old list had no published state; copied months are published so they show as they did.
--    Its `notes` column is not carried over (per-assignment notes are out of scope). ──
DO $$
DECLARE
  v_type uuid;
  v_pos  uuid;
BEGIN
  IF to_regclass('public.schedule_rotations') IS NULL THEN RETURN; END IF;
  SELECT id INTO v_type FROM schedule_types WHERE slug = 'flores';
  SELECT id INTO v_pos FROM schedule_positions WHERE type_id = v_type AND name_pt = 'Flores';

  INSERT INTO schedule_people (type_id, member_id, name, position_ids)
  SELECT DISTINCT ON (lower(r.member_name)) v_type, m.id, r.member_name, ARRAY[v_pos]
  FROM schedule_rotations r
  LEFT JOIN members m ON m.id = r.member_id
  WHERE r.type = 'flores' AND coalesce(btrim(r.member_name), '') <> ''
  ORDER BY lower(r.member_name), r.service_date DESC
  ON CONFLICT DO NOTHING;

  INSERT INTO schedule_months (type_id, month, published_at)
  SELECT DISTINCT v_type, to_char(r.service_date - (extract(isodow FROM r.service_date)::int - 1), 'YYYY-MM'), now()
  FROM schedule_rotations r
  WHERE r.type = 'flores' AND coalesce(btrim(r.member_name), '') <> ''
  ON CONFLICT DO NOTHING;

  INSERT INTO schedule_assignments (type_id, month, service_date, slot, position_id, person_id, person_name)
  SELECT v_type, to_char(r.wk, 'YYYY-MM'), r.wk, NULL, v_pos, pe.id, r.member_name
  FROM (
    SELECT member_name, service_date - (extract(isodow FROM service_date)::int - 1) AS wk
    FROM schedule_rotations
    WHERE type = 'flores' AND coalesce(btrim(member_name), '') <> ''
  ) r
  LEFT JOIN schedule_people pe ON pe.type_id = v_type AND lower(pe.name) = lower(r.member_name)
  ON CONFLICT DO NOTHING;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/test/schedulesMigration.test.js`
Expected: PASS (8 tests)

- [ ] **Step 5: Commit**

```bash
git add migrations/063_schedules_engine.sql src/test/schedulesMigration.test.js
git commit -m "Escalas: migration 063 for the configurable schedules engine"
```

---

### Task 2: Shared calendar helpers (`scheduleCalendar.js`)

**Files:**
- Create: `src/lib/scheduleCalendar.js`
- Modify: `src/lib/doorSchedule.js` (lines 1–62: helper definitions and `rng`)
- Test: `src/test/scheduleCalendar.test.js` (and the existing `src/test/doorSchedule.test.js` must keep passing untouched)

**Interfaces:**
- Produces:
  - `SCHEDULE_SLOTS: string[]` = `["mon","tue","wed","thu","sat","ebd","sun"]`
  - `slotsOnDate(date: "YYYY-MM-DD") → string[]`
  - `monthKey(d?: Date) → "YYYY-MM"`, `isMonthKey(s) → boolean`, `shiftMonth(key, delta) → "YYYY-MM"`
  - `monthServices(key, slots = SCHEDULE_SLOTS) → [{ date, slot }]`
  - `monthWeeks(key) → string[]` — Mondays that fall inside the month
  - `monthUnits(key, type: { unit, slots }) → [{ date, slot }]` (`slot: null` for week units)
  - `monthGrid(key)`, `weekOf(date) → Monday "YYYY-MM-DD"`, `dayNumber(date) → int`, `addDays(date, n) → date`
  - `viewRange(view: "month"|"week"|"day"|"agenda", date) → { from, to }` (inclusive dates)
  - `groupByDay(rows: [{ date, … }]) → Map<date, rows[]>`
  - `findConflicts(rows: [{ typeId, date, slot, memberId, personName }]) → [{ date, slot, person, typeIds }]`

- [ ] **Step 1: Write the failing test**

```js
// src/test/scheduleCalendar.test.js
import { describe, it, expect } from "vitest";
import {
  SCHEDULE_SLOTS, monthServices, monthWeeks, monthUnits, weekOf, addDays, viewRange, groupByDay, findConflicts,
} from "@/lib/scheduleCalendar";

describe("scheduleCalendar", () => {
  it("lists only the schedule's slots", () => {
    const ebd = monthServices("2026-11", ["ebd"]);
    expect(ebd.map((s) => s.date)).toEqual(["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"]);
    expect(ebd.every((s) => s.slot === "ebd")).toBe(true);
    expect(monthServices("2026-11").length).toBeGreaterThan(ebd.length);
    expect(SCHEDULE_SLOTS).toEqual(["mon", "tue", "wed", "thu", "sat", "ebd", "sun"]);
  });

  it("gives a week to the month its Monday falls in (Nov 30 2026 is a Monday)", () => {
    expect(monthWeeks("2026-11")).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(monthWeeks("2026-12")[0]).toBe("2026-12-07");
    expect(monthWeeks("2026-12")).not.toContain("2026-11-30");
  });

  it("builds units by the type's unit", () => {
    expect(monthUnits("2026-11", { unit: "week", slots: [] })[0]).toEqual({ date: "2026-11-02", slot: null });
    expect(monthUnits("2026-11", { unit: "service", slots: ["ebd"] })[0]).toEqual({ date: "2026-11-01", slot: "ebd" });
  });

  it("adds days across months", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("returns the range of each calendar view", () => {
    expect(viewRange("month", "2026-11-18")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(viewRange("week", "2026-11-18")).toEqual({ from: "2026-11-16", to: "2026-11-22" });
    expect(viewRange("day", "2026-11-18")).toEqual({ from: "2026-11-18", to: "2026-11-18" });
    expect(viewRange("agenda", "2026-11-18")).toEqual({ from: "2026-11-18", to: "2026-12-22" });
    expect(weekOf("2026-11-22")).toBe("2026-11-16");
  });

  it("groups rows by day in date order", () => {
    const m = groupByDay([{ date: "2026-11-04", id: 2 }, { date: "2026-11-02", id: 1 }, { date: "2026-11-04", id: 3 }]);
    expect([...m.keys()]).toEqual(["2026-11-02", "2026-11-04"]);
    expect(m.get("2026-11-04").map((r) => r.id)).toEqual([2, 3]);
  });

  it("flags a member on two schedules at the same service, by member id or by name", () => {
    const c = findConflicts([
      { typeId: "porta", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "José" },
      { typeId: "som", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "José Silva" },
      { typeId: "porta", date: "2026-11-04", slot: "wed", memberId: null, personName: "Ana" },
      { typeId: "flores", date: "2026-11-04", slot: "wed", memberId: null, personName: "ana " },
      { typeId: "som", date: "2026-11-05", slot: "thu", memberId: "m1", personName: "José" },
      { typeId: "flores", date: "2026-11-02", slot: null, memberId: "m1", personName: "José" },
    ]);
    expect(c).toEqual([
      { date: "2026-11-04", slot: "wed", person: "m1", typeIds: ["porta", "som"] },
      { date: "2026-11-04", slot: "wed", person: "name:ana", typeIds: ["porta", "flores"] },
    ]);
  });

  it("does not flag the same schedule twice", () => {
    expect(findConflicts([
      { typeId: "som", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "J" },
      { typeId: "som", date: "2026-11-04", slot: "wed", memberId: "m1", personName: "J" },
    ])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/scheduleCalendar.test.js`
Expected: FAIL with `Failed to resolve import "@/lib/scheduleCalendar"`

- [ ] **Step 3: Create `src/lib/scheduleCalendar.js`**

```js
// Calendar helpers shared by every schedule (pure functions, no I/O). Moved out of doorSchedule.js so the
// schedules engine, the screens and the calendar read dates the same way.

// Service slots in display order. Sunday holds two services: EBD (morning) and Domingo.
export const SCHEDULE_SLOTS = ["mon", "tue", "wed", "thu", "sat", "ebd", "sun"];

// Which slots happen on each JS weekday (0 = Sunday). Friday has no service.
const SLOTS_BY_WEEKDAY = { 0: ["ebd", "sun"], 1: ["mon"], 2: ["tue"], 3: ["wed"], 4: ["thu"], 6: ["sat"] };

export const slotsOnDate = (date) => SLOTS_BY_WEEKDAY[new Date(date + "T12:00:00").getDay()] || [];

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const isMonthKey = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || "");
export function shiftMonth(key, delta) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

export function addDays(date, n) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + n);
  return iso(d);
}

// Every service of the month in the given slots: [{ date, slot }] in chronological order.
export function monthServices(key, slots = SCHEDULE_SLOTS) {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = 1; d <= days; d++) {
    const date = `${key}-${pad(d)}`;
    for (const slot of SLOTS_BY_WEEKDAY[new Date(y, m - 1, d).getDay()] || []) if (slots.includes(slot)) out.push({ date, slot });
  }
  return out;
}

// The weeks of a month for week-unit schedules: every Monday inside the month. A week belongs to the month its
// Monday falls in, so a week never shows in two months.
export function monthWeeks(key) {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const out = [];
  for (let d = 1; d <= days; d++) if (new Date(y, m - 1, d).getDay() === 1) out.push(`${key}-${pad(d)}`);
  return out;
}

// The units a schedule fills in a month: services, or weeks (slot null).
export function monthUnits(key, type) {
  if (type.unit === "week") return monthWeeks(key).map((date) => ({ date, slot: null }));
  return monthServices(key, type.slots || SCHEDULE_SLOTS);
}

// Calendar grid for a month: weeks (Sunday first) of { date, day } or null for padding cells.
export function monthGrid(key) {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const cells = Array(new Date(y, m - 1, 1).getDay()).fill(null);
  for (let d = 1; d <= days; d++) cells.push({ date: `${key}-${pad(d)}`, day: d });
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Week (Monday to Sunday, the church week) a date belongs to, as the date of its Monday.
export const weekOf = (date) => {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};
export const dayNumber = (date) => Math.round(new Date(date + "T12:00:00").getTime() / 86400000);

// Inclusive date range shown by each calendar view. Agenda shows five weeks from the date.
export function viewRange(view, date) {
  if (view === "month") {
    const key = date.slice(0, 7);
    const [y, m] = key.split("-").map(Number);
    return { from: `${key}-01`, to: `${key}-${pad(new Date(y, m, 0).getDate())}` };
  }
  if (view === "week") {
    const from = weekOf(date);
    return { from, to: addDays(from, 6) };
  }
  if (view === "day") return { from: date, to: date };
  return { from: date, to: addDays(date, 34) };
}

// rows → Map<date, rows[]>, dates in order, rows in their original order within a day.
export function groupByDay(rows) {
  const out = new Map();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!out.has(r.date)) out.set(r.date, []);
    out.get(r.date).push(r);
  }
  return out;
}

const normName = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

// The same person on two or more schedules at the same service. Matched by member id, or by name when the person
// is not in the directory. Week-unit rows (slot null) are not services and are ignored.
export function findConflicts(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (!r.slot) continue;
    const person = r.memberId || `name:${normName(r.personName)}`;
    const key = `${r.date}|${r.slot}|${person}`;
    if (!groups.has(key)) groups.set(key, { date: r.date, slot: r.slot, person, typeIds: [] });
    const g = groups.get(key);
    if (!g.typeIds.includes(r.typeId)) g.typeIds.push(r.typeId);
  }
  return [...groups.values()].filter((g) => g.typeIds.length > 1);
}
```

- [ ] **Step 4: Point `doorSchedule.js` at the shared helpers**

In `src/lib/doorSchedule.js`, delete everything from the first line through the end of `function rng(seed) { … }`
(the slot constants, `slotsOnDate`, `pad`, `monthKey`, `isMonthKey`, `shiftMonth`, `monthServices`, `monthGrid`,
`weekOf`, `dayNumber`, `rng`) and put this in their place. Leave `generateSchedule`, `lexLess`, `drawSchedule` and
`groupByDate` untouched.

```js
// Escala de Portaria: the original generator. The calendar helpers now live in scheduleCalendar.js and the generic
// engine in scheduleEngine.js; this file goes away with DoorTab in PR 2 of the schedules engine.
import { SCHEDULE_SLOTS, monthServices as servicesIn, weekOf, dayNumber } from "@/lib/scheduleCalendar";
import { rng } from "@/lib/scheduleEngine";

export { slotsOnDate, monthKey, isMonthKey, shiftMonth, monthGrid, weekOf } from "@/lib/scheduleCalendar";
export const DOOR_SLOTS = SCHEDULE_SLOTS;
export const monthServices = (key) => servicesIn(key);
```

`scheduleEngine.js` does not exist yet, so create it now with only `rng` (Task 4 adds the rest):

```js
// src/lib/scheduleEngine.js
// Seeded random numbers (mulberry32): the same seed gives the same schedule.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

- [ ] **Step 5: Run the new and the old tests**

Run: `npx vitest run src/test/scheduleCalendar.test.js src/test/doorSchedule.test.js src/test/doorData.test.jsx`
Expected: PASS — all three files, no test edited in `doorSchedule.test.js` or `doorData.test.jsx`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/scheduleCalendar.js src/lib/scheduleEngine.js src/lib/doorSchedule.js src/test/scheduleCalendar.test.js
git commit -m "Escalas: shared calendar helpers for every schedule"
```

---

### Task 3: Position filters (`scheduleFilters.js`)

**Files:**
- Create: `src/lib/scheduleFilters.js`
- Test: `src/test/scheduleFilters.test.js`

**Interfaces:**
- Consumes: `rolesOf(member)` from `src/lib/memberRoles.js` (reads `member.roles`, falls back to `member.role`, applies `canonicalRole`).
- Produces:
  - `matchesPosition(member, position: { roles, instruments, gender }) → boolean`
  - `matchingPositionIds(member, positions) → string[]` (active positions only)
  - `eligibleMembers(members, positions) → members[]` (matches at least one active position)

- [ ] **Step 1: Write the failing test**

```js
// src/test/scheduleFilters.test.js
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ sb: { from: () => ({}) } }));

import { matchesPosition, matchingPositionIds, eligibleMembers } from "@/lib/scheduleFilters";

const M = (id, extra = {}) => ({ id, name: id, gender: "M", roles: [], instruments: [], ...extra });
const PORTA = { id: "porta", roles: ["Obreiro", "Diácono"], instruments: [], gender: null };
const FLORES = { id: "flores", roles: [], instruments: [], gender: "F" };
const TECLADO = { id: "teclado", roles: ["Instrumentista"], instruments: ["Teclado", "Piano"], gender: null };

describe("matchesPosition", () => {
  it("ORs values inside a field", () => {
    expect(matchesPosition(M("a", { roles: ["Diácono"] }), PORTA)).toBe(true);
    expect(matchesPosition(M("b", { roles: ["Obreiro", "Tradutor"] }), PORTA)).toBe(true);
    expect(matchesPosition(M("c", { roles: ["Tradutor"] }), PORTA)).toBe(false);
  });

  it("ANDs the fields", () => {
    expect(matchesPosition(M("a", { roles: ["Instrumentista"], instruments: ["Piano"] }), TECLADO)).toBe(true);
    expect(matchesPosition(M("b", { roles: ["Instrumentista"], instruments: ["Bateria"] }), TECLADO)).toBe(false);
    expect(matchesPosition(M("c", { roles: [], instruments: ["Piano"] }), TECLADO)).toBe(false);
  });

  it("filters by gender, and an empty filter lets everyone in", () => {
    expect(matchesPosition(M("ana", { gender: "F" }), FLORES)).toBe(true);
    expect(matchesPosition(M("joao", { gender: "M" }), FLORES)).toBe(false);
    expect(matchesPosition(M("x"), { roles: [], instruments: [], gender: null })).toBe(true);
  });

  it("matches a member stored with only the legacy single role", () => {
    expect(matchesPosition({ id: "old", gender: "M", role: "Diácono" }, PORTA)).toBe(true);
  });

  it("reads old role spellings through the catalogue alias", () => {
    const sem = { roles: ["Professor(a) de Seminário"], instruments: [], gender: null };
    expect(matchesPosition(M("p", { roles: ["Professor de Seminário"] }), sem)).toBe(true);
  });
});

describe("matchingPositionIds / eligibleMembers", () => {
  const positions = [PORTA, FLORES, { ...TECLADO, isActive: false }];

  it("lists the active positions a member can fill", () => {
    expect(matchingPositionIds(M("a", { roles: ["Obreiro"], gender: "F" }), positions)).toEqual(["porta", "flores"]);
    expect(matchingPositionIds(M("b", { roles: ["Instrumentista"], instruments: ["Piano"] }), positions)).toEqual([]);
  });

  it("keeps members who match any active position", () => {
    const list = [M("a", { roles: ["Obreiro"] }), M("b"), M("c", { gender: "F" })];
    expect(eligibleMembers(list, positions).map((m) => m.id)).toEqual(["a", "c"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/scheduleFilters.test.js`
Expected: FAIL with `Failed to resolve import "@/lib/scheduleFilters"`

- [ ] **Step 3: Write `src/lib/scheduleFilters.js`**

```js
// Who may fill a schedule position. Inside one field the values are alternatives (Obreiro OR Diácono); different
// fields must all hold (role AND instrument AND gender). An empty field means "anyone".
import { rolesOf } from "@/lib/memberRoles";

export function matchesPosition(member, position) {
  if (!member || !position) return false;
  const roles = position.roles || [];
  const instruments = position.instruments || [];
  if (roles.length && !rolesOf(member).some((r) => roles.includes(r))) return false;
  if (instruments.length && !(member.instruments || []).some((i) => instruments.includes(i))) return false;
  if (position.gender && member.gender !== position.gender) return false;
  return true;
}

const active = (positions) => (positions || []).filter((p) => p.isActive !== false);

export const matchingPositionIds = (member, positions) =>
  active(positions).filter((p) => matchesPosition(member, p)).map((p) => p.id);

export const eligibleMembers = (members, positions) =>
  (members || []).filter((m) => matchingPositionIds(m, positions).length > 0);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/test/scheduleFilters.test.js`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/scheduleFilters.js src/test/scheduleFilters.test.js
git commit -m "Escalas: position eligibility filters"
```

---

### Task 4: The generator (`scheduleEngine.js`)

**Files:**
- Modify: `src/lib/scheduleEngine.js` (add to the `rng` written in Task 2)
- Test: `src/test/scheduleEngine.test.js`

**Interfaces:**
- Consumes: `weekOf`, `dayNumber`, `SCHEDULE_SLOTS`, `monthUnits` from `scheduleCalendar.js`; `generateSchedule` from `doorSchedule.js` (test only).
- Produces:
  ```
  generate({
    type:      { mode: "availability"|"manual", unit: "service"|"week",
                 ruleOncePerWeek, ruleNoConsecutiveSameSlot, ruleBalanceLoad },   // booleans; undefined = on
    positions: [{ id, count }],                     // active, in sort order
    people:    [{ id, name, days: string[], positionIds: string[] }],   // active only
    units:     [{ date, slot }],                    // monthUnits(month, type)
    history?:  [{ date, slot, personId }],          // neighbouring months
    seed?: number = 1, attempts?: number = 200,
  }) → {
    assignments: [{ date, slot, positionId, personId, personName }],     // unit order, then position order
    uncovered:   [{ date, slot, positionId, missing }],
    exceptions:  [{ date, slot, positionId, personId, personName, rule: "week"|"consecutive" }],
    counts:      Map<personId, number>,
  }
  ```

- [ ] **Step 1: Write the failing test**

```js
// src/test/scheduleEngine.test.js
import { describe, it, expect } from "vitest";
import { generate } from "@/lib/scheduleEngine";
import { generateSchedule } from "@/lib/doorSchedule";
import { monthUnits, weekOf } from "@/lib/scheduleCalendar";

const ALL_ON = { mode: "availability", unit: "service", ruleOncePerWeek: true, ruleNoConsecutiveSameSlot: true, ruleBalanceLoad: true };
const SLOTS = ["mon", "tue", "wed", "thu", "sat", "ebd", "sun"];
const P = (id, days, positionIds = ["p"]) => ({ id, name: id, days, positionIds });
const on = (r, date, slot) => r.assignments.filter((a) => a.date === date && a.slot === slot);

// The Portaria spec matrix (also in doorSchedule.test.js).
const SPEC = [
  ["w1", ["mon", "sat", "ebd"]], ["w2", ["tue", "thu", "sat", "ebd", "sun"]], ["w3", ["sat", "ebd"]],
  ["w4", ["tue", "sat", "ebd", "sun"]], ["w5", ["sat", "sun"]], ["w6", ["sat", "sun"]], ["w7", ["thu", "sat", "ebd"]],
  ["w8", ["sat", "sun"]], ["w9", ["sat", "sun"]], ["w10", ["mon", "tue", "thu", "ebd", "sun"]],
];
const nov = monthUnits("2026-11", { unit: "service", slots: SLOTS });

describe("generate — same result as the Porta generator", () => {
  it.each([[1, 1], [7, 1], [42, 2], [99, 3]])("seed %i, %i per service", (seed, perService) => {
    const workers = SPEC.map(([id, days]) => ({ id, name: id, days }));
    const history = [{ date: "2026-10-31", slot: "sat", workerId: "w3" }];
    const old = generateSchedule(workers, nov, { seed, perService, history });
    const neu = generate({
      type: ALL_ON, positions: [{ id: "p", count: perService }],
      people: SPEC.map(([id, days]) => P(id, days)), units: nov, seed,
      history: history.map((h) => ({ date: h.date, slot: h.slot, personId: h.workerId })),
    });
    expect(neu.assignments.map((a) => ({ date: a.date, slot: a.slot, workerId: a.personId, workerName: a.personName }))).toEqual(old.assignments);
    expect(neu.uncovered.map(({ positionId, ...u }) => u)).toEqual(old.uncovered);
    expect(neu.exceptions.map(({ positionId, personId, personName, ...e }) => ({ ...e, workerId: personId, workerName: personName }))).toEqual(old.exceptions);
  });
});

describe("generate — positions", () => {
  const SOM = [{ id: "som", count: 1 }, { id: "proj", count: 1 }];

  it("never puts one person in two positions of the same service", () => {
    const people = [P("a", ["wed"], ["som", "proj"]), P("b", ["wed"], ["som", "proj"])];
    const units = monthUnits("2026-11", { unit: "service", slots: ["wed"] });
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = generate({ type: ALL_ON, positions: SOM, people, units, seed });
      for (const u of units) {
        const ids = on(r, u.date, u.slot).map((a) => a.personId);
        expect(ids).toHaveLength(2);
        expect(new Set(ids).size).toBe(2);
      }
    }
  });

  it("only uses people enabled for the position", () => {
    const people = [P("som-only", ["wed"], ["som"]), P("proj-only", ["wed"], ["proj"])];
    const units = monthUnits("2026-11", { unit: "service", slots: ["wed"] });
    const r = generate({ type: ALL_ON, positions: SOM, people, units });
    for (const a of r.assignments) expect(a.personId.startsWith(a.positionId)).toBe(true);
  });

  it("reports missing seats per position and keeps the seats it could fill", () => {
    const units = monthUnits("2026-11", { unit: "service", slots: ["sat"] });
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 3 }], people: [P("a", ["sat"]), P("b", ["sat"])], units });
    for (const u of units) expect(on(r, u.date, u.slot)).toHaveLength(2);
    expect(r.uncovered).toHaveLength(units.length);
    expect(r.uncovered.every((x) => x.missing === 1 && x.positionId === "p")).toBe(true);
  });
});

describe("generate — units and modes", () => {
  it("covers only EBD for an EBD-only schedule", () => {
    const units = monthUnits("2026-11", { unit: "service", slots: ["ebd"] });
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("t1", ["ebd"]), P("t2", ["ebd"])], units });
    expect(r.assignments.map((a) => a.slot)).toEqual(units.map(() => "ebd"));
  });

  it("fills weeks and ignores days when the unit is a week", () => {
    const units = monthUnits("2026-11", { unit: "week", slots: [] });
    const r = generate({ type: { ...ALL_ON, unit: "week" }, positions: [{ id: "p", count: 1 }], people: [P("ana", []), P("bia", [])], units });
    expect(r.assignments.map((a) => a.date)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(r.assignments.every((a) => a.slot === null)).toBe(true);
    const seq = r.assignments.map((a) => a.personId);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]); // no consecutive weeks
    expect(r.uncovered).toEqual([]);
  });
});

describe("generate — rule switches", () => {
  const units = monthUnits("2026-11", { unit: "service", slots: ["mon", "tue"] });

  it("with the week rule on, nobody serves twice in a week when there is a choice", () => {
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("a", ["mon", "tue"]), P("b", ["mon", "tue"])], units, seed: 3 });
    const perWeek = new Map();
    for (const a of r.assignments) {
      const k = `${a.personId}|${weekOf(a.date)}`;
      perWeek.set(k, (perWeek.get(k) || 0) + 1);
    }
    expect(Math.max(...perWeek.values())).toBe(1);
  });

  it("with every rule off, a lone person takes every service and no exception is reported", () => {
    const off = { ...ALL_ON, ruleOncePerWeek: false, ruleNoConsecutiveSameSlot: false, ruleBalanceLoad: false };
    const r = generate({ type: off, positions: [{ id: "p", count: 1 }], people: [P("solo", ["mon", "tue"])], units });
    expect(r.assignments).toHaveLength(units.length);
    expect(r.exceptions).toEqual([]);
  });

  it("with the rules on, the same lone person is reported as an exception", () => {
    const r = generate({ type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("solo", ["mon", "tue"])], units });
    expect(r.exceptions.length).toBeGreaterThan(0);
  });

  it("is deterministic for a seed", () => {
    const args = { type: ALL_ON, positions: [{ id: "p", count: 1 }], people: [P("a", ["mon", "tue"]), P("b", ["mon", "tue"]), P("c", ["mon"])], units };
    expect(generate({ ...args, seed: 9 }).assignments).toEqual(generate({ ...args, seed: 9 }).assignments);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/scheduleEngine.test.js`
Expected: FAIL with `generate is not a function` (or `does not provide an export named 'generate'`)

- [ ] **Step 3: Add the generator to `src/lib/scheduleEngine.js`**

Keep `rng` from Task 2 at the top of the file; add the header comment above it and append the rest below it.

```js
// The schedules engine: fills a month of one schedule (pure functions, no I/O). Generalizes the Porta generator
// (doorSchedule.js) to positions with their own people, week units, and rules that can be switched off; with every
// rule on and a single position it returns exactly what the Porta generator returns for the same seed.
//
// Rules, in order (a later one never overrides an earlier one):
//   0. hard: the person is enabled for the position, marked that day (availability mode, service units), and is
//      not already in another position of the same unit;
//   1. ruleOncePerWeek: nobody twice in the same Monday–Sunday week;
//   2. ruleNoConsecutiveSameSlot: nobody on the same slot in consecutive weeks (consecutive weeks, for week units);
//   3. ruleBalanceLoad: the load stays proportional to how many units each person can cover;
//   4. among equally good candidates the pick is random (seeded), so generating again gives another schedule.
// Rules 1 and 2 give way only when every candidate breaks them; each case is reported in `exceptions`. Units with
// the fewest available people are filled first. A seat nobody can take goes to `uncovered`.
import { SCHEDULE_SLOTS, weekOf, dayNumber } from "@/lib/scheduleCalendar";

/* rng(seed) from Task 2 stays here */

const ruleOn = (v) => v !== false;

function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

const usesDays = (type, unit) => type.mode === "availability" && unit.slot !== null;
const availableOn = (person, unit, type) => !usesDays(type, unit) || (person.days || []).includes(unit.slot);
const canFill = (person, position, unit, type) => (person.positionIds || []).includes(position.id) && availableOn(person, unit, type);
const capacityOf = (person, units, type) => Math.max(1, units.filter((u) => availableOn(person, u, type)).length);

export function generate({ type, positions, people, units, history = [], seed = 1, attempts = 200 }) {
  // Filling one unit at a time can paint itself into a corner, so the month is drawn many times and the draw with
  // the fewest broken rules wins (then the fairest).
  const pick = rng(seed);
  let best = null;
  for (let i = 0; i < attempts; i++) {
    const r = draw({ type, positions, people, units, history, seed: Math.floor(pick() * 4294967296) });
    const weekBreaks = r.exceptions.filter((e) => e.rule === "week").length;
    const loads = people.map((p) => r.counts.get(p.id) / capacityOf(p, units, type));
    const spread = loads.length ? Math.max(...loads) - Math.min(...loads) : 0;
    const key = [weekBreaks, r.exceptions.length - weekBreaks, spread];
    if (!best || lexLess(key, best.key)) best = { r, key };
    if (!best.key[0] && !best.key[1] && i >= 20) break;
  }
  return best.r;
}

function draw({ type, positions, people, units, history, seed }) {
  const rand = rng(seed);
  const rules = { week: ruleOn(type.ruleOncePerWeek), consecutive: ruleOn(type.ruleNoConsecutiveSameSlot), balance: ruleOn(type.ruleBalanceLoad) };
  const capacity = new Map(people.map((p) => [p.id, capacityOf(p, units, type)]));
  const available = (u) => people.filter((p) => positions.some((pos) => canFill(p, pos, u, type))).length;

  const order = units
    .map((u, i) => ({ ...u, i, n: available(u), tie: rand() }))
    .sort((a, b) => a.n - b.n || a.tie - b.tie || a.i - b.i);

  const taken = new Map(people.map((p) => [p.id, []]));
  const around = new Map(people.map((p) => [p.id, []]));
  for (const h of history) if (around.has(h.personId)) around.get(h.personId).push(h);
  const assigned = new Map(); // "date|slot|positionId" -> people
  const uncovered = [];
  const exceptions = [];

  // Smaller is better, compared element by element. rand() is drawn even when rules are off, so the random
  // sequence (and therefore the result) does not depend on the switches.
  const score = (p, u) => {
    const all = taken.get(p.id).concat(around.get(p.id));
    const week = weekOf(u.date);
    let weekRepeats = 0;
    let consecutive = 0;
    for (const t of all) {
      if (weekOf(t.date) === week) weekRepeats++;
      if (t.slot === u.slot && Math.abs(dayNumber(t.date) - dayNumber(u.date)) === 7) consecutive++;
    }
    const load = taken.get(p.id).length / capacity.get(p.id);
    return [rules.week ? weekRepeats : 0, rules.consecutive ? consecutive : 0, rules.balance ? load : 0, rand()];
  };

  for (const u of order) {
    const inUnit = [];
    for (const pos of positions) {
      const chosen = [];
      for (let k = 0; k < pos.count; k++) {
        const pool = people.filter((p) => canFill(p, pos, u, type) && !inUnit.includes(p));
        if (!pool.length) break;
        let pickd = null;
        for (const p of pool) {
          const sc = score(p, u);
          if (!pickd || lexLess(sc, pickd.sc)) pickd = { p, sc };
        }
        chosen.push(pickd.p);
        inUnit.push(pickd.p);
        taken.get(pickd.p.id).push({ date: u.date, slot: u.slot });
        const base = { date: u.date, slot: u.slot, positionId: pos.id, personId: pickd.p.id, personName: pickd.p.name };
        if (pickd.sc[0] > 0) exceptions.push({ ...base, rule: "week" });
        else if (pickd.sc[1] > 0) exceptions.push({ ...base, rule: "consecutive" });
      }
      assigned.set(`${u.date}|${u.slot}|${pos.id}`, chosen);
      if (chosen.length < pos.count) uncovered.push({ date: u.date, slot: u.slot, positionId: pos.id, missing: pos.count - chosen.length });
    }
  }

  const assignments = [];
  for (const u of units) {
    for (const pos of positions) {
      for (const p of assigned.get(`${u.date}|${u.slot}|${pos.id}`) || []) {
        assignments.push({ date: u.date, slot: u.slot, positionId: pos.id, personId: p.id, personName: p.name });
      }
    }
  }
  const counts = new Map(people.map((p) => [p.id, taken.get(p.id).length]));
  const bySlot = (a, b) => a.date.localeCompare(b.date) || SCHEDULE_SLOTS.indexOf(a.slot) - SCHEDULE_SLOTS.indexOf(b.slot);
  uncovered.sort(bySlot);
  exceptions.sort(bySlot);
  return { assignments, uncovered, exceptions, counts };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/test/scheduleEngine.test.js src/test/doorSchedule.test.js`
Expected: PASS. If the equivalence block fails, compare the order of `rand()` calls with `drawSchedule` in
`doorSchedule.js` — one `rand()` per unit when sorting, one per candidate per seat when scoring, nothing else.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scheduleEngine.js src/test/scheduleEngine.test.js
git commit -m "Escalas: generic schedule generator with positions, week units and rule switches"
```

---

### Task 5: Access helpers (`sectionAccess.js`)

**Files:**
- Modify: `src/lib/sectionAccess.js`
- Test: `src/test/scheduleAccess.test.js`

**Interfaces:**
- Consumes: `user.sysRoles` / `user.sysRole`, `user.teamLeads: string[]` (team **names**), teams `[{ id, name }]` (`dbTeams`), types from `mapType` (`{ teamId, isActive }`).
- Produces:
  - `SCHEDULE_MANAGER_ROLES = ["admin", "clerk", "pastor", "treasurer"]`
  - `scheduleTeamNames(types, teams) → string[]` — teams of active types
  - `canSeeSection(user, id, ctx = {})` — new optional `ctx.scheduleTeams: string[]`; a `team_leader` reaches `schedule` when one of their `teamLeads` is in it. Without `ctx`, behaviour is unchanged.
  - `canManageSchedule(user, type, teams) → boolean`
  - `canConfigureSchedules(user) → boolean`

- [ ] **Step 1: Write the failing test**

```js
// src/test/scheduleAccess.test.js
import { describe, it, expect } from "vitest";
import { canSeeSection, canManageSchedule, canConfigureSchedules, scheduleTeamNames } from "@/lib/sectionAccess";

const TEAMS = [{ id: "t-som", name: "Som & Projeção" }, { id: "t-prof", name: "Professoras" }, { id: "t-gl", name: "Grupo de Louvor" }];
const SOM = { id: "som", teamId: "t-som", isActive: true };
const PROF = { id: "prof", teamId: "t-prof", isActive: true };
const OLD = { id: "old", teamId: "t-gl", isActive: false };
const PORTA = { id: "porta", teamId: null, isActive: true };
const leader = (teams) => ({ sysRole: "team_leader", teamLeads: teams });

describe("scheduleTeamNames", () => {
  it("lists the teams of active schedules only", () => {
    expect(scheduleTeamNames([SOM, PROF, OLD, PORTA], TEAMS)).toEqual(["Som & Projeção", "Professoras"]);
  });
});

describe("canSeeSection('schedule')", () => {
  const ctx = { scheduleTeams: ["Som & Projeção", "Professoras"] };

  it("lets a team leader in only when they lead a schedule's team", () => {
    expect(canSeeSection(leader(["Som & Projeção"]), "schedule", ctx)).toBe(true);
    expect(canSeeSection(leader(["Cozinha"]), "schedule", ctx)).toBe(false);
  });

  it("keeps today's behaviour without the schedule context", () => {
    expect(canSeeSection(leader(["Som & Projeção"]), "schedule")).toBe(false);
    expect(canSeeSection({ sysRole: "clerk" }, "schedule")).toBe(true);
    expect(canSeeSection({ sysRole: "ga_leader" }, "schedule", ctx)).toBe(false);
  });
});

describe("canManageSchedule", () => {
  it("lets admin, clerk, pastor and treasurer manage every schedule", () => {
    for (const r of ["admin", "clerk", "pastor", "treasurer"]) expect(canManageSchedule({ sysRole: r }, PORTA, TEAMS)).toBe(true);
  });

  it("lets a team leader manage only their team's schedules", () => {
    const wenderson = leader(["Som & Projeção"]);
    expect(canManageSchedule(wenderson, SOM, TEAMS)).toBe(true);
    expect(canManageSchedule(wenderson, PROF, TEAMS)).toBe(false);
    expect(canManageSchedule(wenderson, PORTA, TEAMS)).toBe(false);
  });

  it("reads every profile the user holds", () => {
    expect(canManageSchedule({ sysRoles: ["ga_leader", "team_leader"], teamLeads: ["Professoras"] }, PROF, TEAMS)).toBe(true);
  });
});

describe("canConfigureSchedules", () => {
  it("is admin only", () => {
    expect(canConfigureSchedules({ sysRole: "admin" })).toBe(true);
    expect(canConfigureSchedules({ sysRoles: ["clerk", "pastor"] })).toBe(false);
    expect(canConfigureSchedules(leader(["Som & Projeção"]))).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/scheduleAccess.test.js`
Expected: FAIL with `canManageSchedule is not a function` (or missing export)

- [ ] **Step 3: Implement in `src/lib/sectionAccess.js`**

Replace the existing `canSeeSection` with the version below and add the new exports after it.

```js
export function canSeeSection(user, id, ctx = {}) {
  const roles = rolesOf(user);
  if ((SECTION_ROLES[id] || []).some((r) => roles.includes(r))) return true;
  // team leaders only reach Culto Profético when they lead the Grupo de Louvor (they manage the praise lists)
  if (id === "worship" && roles.includes("team_leader")) return (user?.teamLeads || []).includes(GL_TEAM);
  // …and Escalas when they lead the team of some active schedule (ctx.scheduleTeams, from scheduleTeamNames)
  if (id === "schedule" && roles.includes("team_leader")) return (user?.teamLeads || []).some((t) => (ctx.scheduleTeams || []).includes(t));
  return false;
}

// ── Escalas (schedules engine) ────────────────────────────────────────────────────────────────────────────────
// Who manages every schedule; anyone else only manages the schedules of the teams they lead.
export const SCHEDULE_MANAGER_ROLES = SECTION_ROLES.schedule;

const teamNameOf = (teamId, teams) => (teams || []).find((t) => t.id === teamId)?.name || null;

// Names of the teams linked to active schedules — what canSeeSection needs as ctx.scheduleTeams.
export function scheduleTeamNames(types, teams) {
  const names = (types || []).filter((t) => t.isActive !== false && t.teamId).map((t) => teamNameOf(t.teamId, teams)).filter(Boolean);
  return [...new Set(names)];
}

export function canManageSchedule(user, type, teams) {
  const roles = rolesOf(user);
  if (SCHEDULE_MANAGER_ROLES.some((r) => roles.includes(r))) return true;
  if (!roles.includes("team_leader") || !type?.teamId) return false;
  const team = teamNameOf(type.teamId, teams);
  return !!team && (user?.teamLeads || []).includes(team);
}

// Creating schedules and changing their rules is the admin's job.
export const canConfigureSchedules = (user) => rolesOf(user).includes("admin");
```

- [ ] **Step 4: Run the new test and the existing access tests**

Run: `npx vitest run src/test/scheduleAccess.test.js src/test/hubSections.test.jsx src/test/hubHomeWorship.test.jsx src/test/roleVisibility.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/sectionAccess.js src/test/scheduleAccess.test.js
git commit -m "Escalas: access helpers for schedule managers and team leaders"
```

---

### Task 6: Data access (`scheduleData.js`)

**Files:**
- Create: `src/lib/scheduleData.js`
- Test: `src/test/scheduleData.test.js`

**Interfaces:**
- Consumes: `sb` from `@/lib/supabase`; tables from Task 1.
- Produces:
  - `SCHEDULES_PUBLIC_PATH = "/escalas"`
  - `mapType(row)` → `{ id, slug, namePt, nameEn, color, icon, teamId, mode, unit, slots, ruleOncePerWeek, ruleNoConsecutiveSameSlot, ruleBalanceLoad, isActive, sortOrder }`
  - `mapPosition(row)` → `{ id, typeId, namePt, nameEn, count, roles, instruments, gender, isActive, sortOrder }`
  - `mapPerson(row)` → `{ id, typeId, memberId, name, days, positionIds, isActive }`
  - `fetchScheduleConfig() → { types, positions, error }` (mapped, sorted)
  - `fetchPeople(typeId) → { people, error }`
  - `fetchScheduleMonth(typeId, month) → { info, rows, error }` (raw rows)
  - `toAssignmentRows(typeId, month, assignments) → rows` (engine output → table rows)
  - `replaceScheduleMonth(typeId, month, rows) → { data, error }` — old rows put back if the insert fails

- [ ] **Step 1: Write the failing test**

```js
// src/test/scheduleData.test.js
import { describe, it, expect, vi, beforeEach } from "vitest";

// Chainable stand-in for the Supabase client (same pattern as doorData.test.jsx): each awaited query is recorded
// in `calls` and answered by `handler`.
const calls = [];
let handler = () => ({ data: [], error: null });
vi.mock("@/lib/supabase", () => ({
  sb: {
    from: (table) => {
      const q = { table, op: null, args: null, filters: [] };
      const chain = {
        select: () => { if (!q.op) q.op = "select"; return chain; },
        insert: (rows) => { q.op = "insert"; q.args = rows; return chain; },
        delete: () => { q.op = "delete"; return chain; },
        eq: (col, val) => { q.filters.push([col, val]); return chain; },
        order: () => chain, maybeSingle: () => chain,
        then: (res, rej) => { calls.push(q); return Promise.resolve(handler(q)).then(res, rej); },
      };
      return chain;
    },
  },
}));

const { mapType, mapPosition, toAssignmentRows, replaceScheduleMonth, fetchScheduleConfig } = await import("@/lib/scheduleData");

beforeEach(() => { calls.length = 0; });

describe("mappers", () => {
  it("maps a schedule type row", () => {
    const t = mapType({ id: "t1", slug: "som", name_pt: "Som/Projeção", name_en: "Sound", color: "#4338ca", icon: "speaker", team_id: "tm", mode: "availability", unit: "service", slots: ["wed"], rule_once_per_week: true, rule_no_consecutive_same_slot: false, rule_balance_load: true, is_active: true, sort_order: 5 });
    expect(t).toEqual({ id: "t1", slug: "som", namePt: "Som/Projeção", nameEn: "Sound", color: "#4338ca", icon: "speaker", teamId: "tm", mode: "availability", unit: "service", slots: ["wed"], ruleOncePerWeek: true, ruleNoConsecutiveSameSlot: false, ruleBalanceLoad: true, isActive: true, sortOrder: 5 });
  });

  it("fills empty filter arrays on a position", () => {
    expect(mapPosition({ id: "p", type_id: "t", name_pt: "Porta", name_en: "Door", count: 2, roles: null, instruments: null, gender: null, is_active: true, sort_order: 1 }))
      .toMatchObject({ roles: [], instruments: [], gender: null, count: 2, typeId: "t" });
  });
});

describe("toAssignmentRows", () => {
  it("turns engine output into table rows", () => {
    expect(toAssignmentRows("t1", "2026-11", [{ date: "2026-11-04", slot: "wed", positionId: "p", personId: "x", personName: "Ana" }]))
      .toEqual([{ type_id: "t1", month: "2026-11", service_date: "2026-11-04", slot: "wed", position_id: "p", person_id: "x", person_name: "Ana" }]);
  });
});

describe("fetchScheduleConfig", () => {
  it("loads and maps types and positions", async () => {
    handler = (q) => ({ data: q.table === "schedule_types" ? [{ id: "t", slug: "som", slots: null }] : [{ id: "p", type_id: "t", roles: ["x"] }], error: null });
    const { types, positions, error } = await fetchScheduleConfig();
    expect(error).toBeNull();
    expect(types[0]).toMatchObject({ id: "t", slug: "som", slots: [] });
    expect(positions[0]).toMatchObject({ id: "p", typeId: "t", roles: ["x"] });
  });
});

describe("replaceScheduleMonth", () => {
  const OLD = [{ id: "a1", type_id: "t1", month: "2026-11", service_date: "2026-11-04", slot: "wed", position_id: "p", person_id: "x", person_name: "Ana" }];
  const NEW = [{ type_id: "t1", month: "2026-11", service_date: "2026-11-04", slot: "wed", position_id: "p", person_id: "y", person_name: "Bia" }];

  it("only touches the given schedule and month", async () => {
    handler = (q) => (q.op === "insert" ? { data: NEW, error: null } : { data: OLD, error: null });
    await replaceScheduleMonth("t1", "2026-11", NEW);
    for (const c of calls.filter((c) => c.op !== "insert")) expect(c.filters).toEqual([["type_id", "t1"], ["month", "2026-11"]]);
  });

  it("puts the old rows back when the insert fails", async () => {
    handler = (q) => {
      if (q.op === "select") return { data: OLD, error: null };
      if (q.op === "insert" && q.args === NEW) return { data: null, error: { message: "timeout" } };
      return { data: [], error: null };
    };
    const { data, error } = await replaceScheduleMonth("t1", "2026-11", NEW);
    expect(error).toEqual({ message: "timeout" });
    expect(data).toBeNull();
    expect(calls.filter((c) => c.op === "insert").map((c) => c.args)).toEqual([NEW, OLD]);
  });

  it("stops before deleting when the old rows can't be read", async () => {
    handler = (q) => (q.op === "select" ? { data: null, error: { message: "down" } } : { data: [], error: null });
    const { error } = await replaceScheduleMonth("t1", "2026-11", NEW);
    expect(error).toEqual({ message: "down" });
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/test/scheduleData.test.js`
Expected: FAIL with `Failed to resolve import "@/lib/scheduleData"`

- [ ] **Step 3: Write `src/lib/scheduleData.js`**

```js
// Data access for the schedules engine (Escalas and the public /escalas pages). Rows stay snake_case in the
// database; the mappers give the screens camelCase objects, like useAppData does.
import { sb } from "@/lib/supabase";

export const SCHEDULES_PUBLIC_PATH = "/escalas";

export const mapType = (r) => ({
  id: r.id,
  slug: r.slug,
  namePt: r.name_pt,
  nameEn: r.name_en,
  color: r.color,
  icon: r.icon,
  teamId: r.team_id ?? null,
  mode: r.mode,
  unit: r.unit,
  slots: r.slots || [],
  ruleOncePerWeek: r.rule_once_per_week !== false,
  ruleNoConsecutiveSameSlot: r.rule_no_consecutive_same_slot !== false,
  ruleBalanceLoad: r.rule_balance_load !== false,
  isActive: r.is_active !== false,
  sortOrder: r.sort_order ?? 0,
});

export const mapPosition = (r) => ({
  id: r.id,
  typeId: r.type_id,
  namePt: r.name_pt,
  nameEn: r.name_en,
  count: r.count ?? 1,
  roles: r.roles || [],
  instruments: r.instruments || [],
  gender: r.gender || null,
  isActive: r.is_active !== false,
  sortOrder: r.sort_order ?? 0,
});

export const mapPerson = (r) => ({
  id: r.id,
  typeId: r.type_id,
  memberId: r.member_id || null,
  name: r.name,
  days: r.days || [],
  positionIds: r.position_ids || [],
  isActive: r.is_active !== false,
});

export async function fetchScheduleConfig() {
  const [t, p] = await Promise.all([
    sb.from("schedule_types").select("*").order("sort_order"),
    sb.from("schedule_positions").select("*").order("sort_order"),
  ]);
  return { types: (t.data || []).map(mapType), positions: (p.data || []).map(mapPosition), error: t.error || p.error || null };
}

export async function fetchPeople(typeId) {
  const { data, error } = await sb.from("schedule_people").select("*").eq("type_id", typeId).order("name");
  return { people: (data || []).map(mapPerson), error };
}

export async function fetchScheduleMonth(typeId, month) {
  const [m, rows] = await Promise.all([
    sb.from("schedule_months").select("*").eq("type_id", typeId).eq("month", month).maybeSingle(),
    sb.from("schedule_assignments").select("*").eq("type_id", typeId).eq("month", month).order("service_date").order("created_at"),
  ]);
  return { info: m.data || null, rows: rows.data || [], error: m.error || rows.error || null };
}

export const toAssignmentRows = (typeId, month, assignments) =>
  assignments.map((a) => ({
    type_id: typeId,
    month,
    service_date: a.date,
    slot: a.slot,
    position_id: a.positionId,
    person_id: a.personId,
    person_name: a.personName,
  }));

// Swaps one schedule's month for `rows`. The client can't run a transaction, so the old rows are kept in hand and
// put back if the insert fails — a published month is never left empty.
export async function replaceScheduleMonth(typeId, month, rows) {
  const old = await sb.from("schedule_assignments").select("*").eq("type_id", typeId).eq("month", month);
  if (old.error) return { data: null, error: old.error };
  const del = await sb.from("schedule_assignments").delete().eq("type_id", typeId).eq("month", month).select();
  if (del.error) return { data: null, error: del.error };
  if (!rows.length) return { data: [], error: null };
  const ins = await sb.from("schedule_assignments").insert(rows).select();
  if (!ins.error) return { data: ins.data || [], error: null };
  if (old.data?.length) {
    const back = await sb.from("schedule_assignments").insert(old.data);
    if (back.error) console.error("schedule assignments restore error:", back.error);
  }
  return { data: null, error: ins.error };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/test/scheduleData.test.js`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/scheduleData.js src/test/scheduleData.test.js
git commit -m "Escalas: data access for the schedules engine"
```

---

### Task 7: Docs, full check, and the migration hand-off

**Files:**
- Modify: `migrations/README.md` (append a row after the last one)
- Modify: `CLAUDE.md` ("Supabase Tables" list)
- Modify: `CHANGELOG.md` (`[Unreleased]`)

- [ ] **Step 1: Add the README row**

```markdown
| `063_schedules_engine.sql` | Creates the schedules engine tables — `schedule_types` (team in charge, mode, unit, services, rule switches), `schedule_positions` (head count + role / instrument / gender filter), `schedule_people` (availability, positions), `schedule_months` (draft / published) and `schedule_assignments` — RLS disabled. Seeds Portaria, Flores, Professoras, Tradução, Som/Projeção and Instrumentistas, and copies `door_*` into Portaria and `schedule_rotations` (Flores) into Flores. The old tables stay until a later migration drops them. Safe to apply before the code that uses it. |
```

- [ ] **Step 2: Add the tables to CLAUDE.md**

In the "Supabase Tables" paragraph, insert after `door_assignments`:
`` `schedule_types`, `schedule_positions`, `schedule_people`, `schedule_months`, `schedule_assignments`, ``

- [ ] **Step 3: Add the CHANGELOG entries under `[Unreleased]`**

Under `### Added` (top of the list):

```markdown
- **Escalas: configurable schedules engine (foundation)** — one engine for every rotation instead of a hand-built screen per schedule. Pure modules, not yet on screen: `src/lib/scheduleEngine.js` (the Porta generator generalized to positions with their own people, week-unit schedules such as Flores, EBD-only schedules, and repetition rules that can be switched off; with every rule on it returns exactly what the Porta generator does), `src/lib/scheduleFilters.js` (who may fill a position: roles OR'd, instruments OR'd, gender, fields AND'd), `src/lib/scheduleCalendar.js` (calendar helpers moved out of `doorSchedule.js`, month weeks, view ranges, cross-schedule conflicts), `src/lib/scheduleData.js`, and `canManageSchedule` / `canConfigureSchedules` / `scheduleTeamNames` in `src/lib/sectionAccess.js` (team leaders manage the schedules of the teams they lead; only admins change rules). Tests in `src/test/scheduleEngine.test.js`, `scheduleFilters.test.js`, `scheduleCalendar.test.js`, `scheduleData.test.js`, `scheduleAccess.test.js`, `schedulesMigration.test.js`. Spec: `docs/superpowers/specs/2026-12-01-schedules-engine-design.md`.
```

Under `### Database` in `[Unreleased]` (create the heading if `[Unreleased]` has none, using the category names listed at the bottom of the file):

```markdown
- **`063_schedules_engine.sql`** — schedules engine tables (RLS disabled), six seeded schedules, Porta and Flores data copied in; old `door_*` / `schedule_rotations` kept for now.
```

- [ ] **Step 4: Run the whole suite, lint and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests pass; lint reports no new errors in the files of this PR; build succeeds.

- [ ] **Step 5: Commit**

```bash
git add migrations/README.md CLAUDE.md CHANGELOG.md
git commit -m "Escalas: document migration 063 and the schedules engine foundation"
```

- [ ] **Step 6: Hand the migration to the user (do not apply it yourself)**

Before applying, run this pre-flight query; it must return no rows (a stray day value would make the migration roll
back):

```sql
SELECT id, name, days FROM door_workers
WHERE NOT days <@ ARRAY['mon','tue','wed','thu','sat','ebd','sun']::text[];
```

Tell the user to paste `migrations/063_schedules_engine.sql` into the Supabase SQL editor of the production project,
then run these checks and share the output:

```sql
-- 1. RLS must be off on all five tables (every row: false)
SELECT relname, relrowsecurity FROM pg_class
WHERE relname IN ('schedule_types','schedule_positions','schedule_people','schedule_months','schedule_assignments');

-- 2. Porta copied completely (the two numbers must match)
SELECT (SELECT count(*) FROM door_assignments) AS door,
       (SELECT count(*) FROM schedule_assignments a JOIN schedule_types t ON t.id = a.type_id WHERE t.slug = 'portaria') AS engine;

-- 3. Position roles missing from the functions catalogue (expected: no rows)
SELECT t.slug, p.name_pt, r AS role
FROM schedule_positions p JOIN schedule_types t ON t.id = p.type_id, unnest(p.roles) r
WHERE NOT EXISTS (SELECT 1 FROM functions f WHERE f.name = r);

-- 4. Which schedules got a team (Portaria and Flores are expected to be NULL)
SELECT t.slug, tm.name AS team FROM schedule_types t LEFT JOIN teams tm ON tm.id = t.team_id ORDER BY t.sort_order;
```

The whole migration runs in one transaction: if the editor shows an error (for example `schedule_rotations` turns out
to have different column names than `type`, `service_date`, `member_id`, `member_name`), nothing is changed — send
the error back and adjust the Flores block.

If check 3 returns rows, fix the role names in a follow-up `UPDATE schedule_positions` (the catalogue is the source
of truth) before PR 2 puts the filters on screen.
