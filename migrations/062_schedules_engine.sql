-- 062: Schedules engine (Escalas). One configurable engine for every rotation: Porta, Flores, Professoras,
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

-- ── Porta: door_* → portaria. Ids are kept so worker_id → person_id still lines up. door_workers allows the same
--    name twice but schedule_people does not: the active row with the most days (then the oldest) is kept, and the
--    other row's assignments are linked to it by name below. ──
INSERT INTO schedule_people (id, type_id, member_id, name, days, position_ids, is_active, created_at)
SELECT DISTINCT ON (lower(btrim(w.name))) w.id, st.id, w.member_id, btrim(w.name), w.days, ARRAY[sp.id], w.is_active, w.created_at
FROM door_workers w
JOIN schedule_types st ON st.slug = 'portaria'
JOIN schedule_positions sp ON sp.type_id = st.id AND sp.name_pt = 'Porta'
ORDER BY lower(btrim(w.name)), w.is_active DESC, cardinality(w.days) DESC, w.created_at
ON CONFLICT DO NOTHING;

INSERT INTO schedule_months (type_id, month, generated_at, published_at)
SELECT st.id, m.month, m.generated_at, m.published_at
FROM door_months m
JOIN schedule_types st ON st.slug = 'portaria'
ON CONFLICT DO NOTHING;

INSERT INTO schedule_assignments (id, type_id, month, service_date, slot, position_id, person_id, person_name, created_at)
SELECT a.id, st.id, a.month, a.service_date, a.slot, sp.id, COALESCE(pe.id, pn.id), a.worker_name, a.created_at
FROM door_assignments a
JOIN schedule_types st ON st.slug = 'portaria'
JOIN schedule_positions sp ON sp.type_id = st.id AND sp.name_pt = 'Porta'
LEFT JOIN schedule_people pe ON pe.id = a.worker_id
LEFT JOIN door_workers w ON w.id = a.worker_id
LEFT JOIN schedule_people pn ON pn.type_id = st.id AND lower(pn.name) = lower(btrim(w.name))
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
  ORDER BY lower(r.member_name), r.service_date::date DESC
  ON CONFLICT DO NOTHING;

  -- service_date is cast because the old table has no migration file: it may be date or text.
  INSERT INTO schedule_months (type_id, month, published_at)
  SELECT DISTINCT v_type, to_char(r.service_date::date - (extract(isodow FROM r.service_date::date)::int - 1), 'YYYY-MM'), now()
  FROM schedule_rotations r
  WHERE r.type = 'flores' AND coalesce(btrim(r.member_name), '') <> ''
  ON CONFLICT DO NOTHING;

  INSERT INTO schedule_assignments (type_id, month, service_date, slot, position_id, person_id, person_name)
  SELECT v_type, to_char(r.wk, 'YYYY-MM'), r.wk, NULL, v_pos, pe.id, r.member_name
  FROM (
    SELECT member_name, service_date::date - (extract(isodow FROM service_date::date)::int - 1) AS wk
    FROM schedule_rotations
    WHERE type = 'flores' AND coalesce(btrim(member_name), '') <> ''
  ) r
  LEFT JOIN schedule_people pe ON pe.type_id = v_type AND lower(pe.name) = lower(r.member_name)
  ON CONFLICT DO NOTHING;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
