-- 062: Visitas (Assistência). Visits requested, scheduled and made by pastors and GAs.
--
-- Pastoral notes and newcomers' contacts are sensitive, and the repo is public (the anon key ships in the
-- bundle), so this table is server-only like member_contacts (039) and trumpet_guests (054): RLS on, no
-- policies, no browser privileges. Everything goes through api/visits.js, which applies the rules in
-- src/lib/visits.js (who sees notes, who sees only metadata).

CREATE TABLE IF NOT EXISTS visits (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind        text NOT NULL CHECK (target_kind IN ('member', 'family', 'guest')),
  member_id          text REFERENCES members(id) ON DELETE SET NULL,
  family_id          text REFERENCES families(id) ON DELETE SET NULL,
  target_name        text NOT NULL CHECK (char_length(btrim(target_name)) BETWEEN 1 AND 120),
  guest_phone        text CHECK (guest_phone IS NULL OR char_length(guest_phone) <= 40),
  guest_address      text CHECK (guest_address IS NULL OR char_length(guest_address) <= 300),
  church             text NOT NULL CHECK (char_length(church) BETWEEN 1 AND 120),
  ga_id              text REFERENCES assistance_groups(id) ON DELETE SET NULL,
  kind               text NOT NULL CHECK (kind IN ('pastoral', 'ga')),
  joint              boolean NOT NULL DEFAULT false,
  reason             text NOT NULL CHECK (reason IN ('away', 'sick', 'newcomer', 'routine')),
  status             text NOT NULL DEFAULT 'requested'
                       CHECK (status IN ('requested', 'scheduled', 'done', 'canceled')),
  request_note       text CHECK (request_note IS NULL OR char_length(request_note) <= 2000),
  requested_by       text,
  requested_by_name  text,
  requested_at       timestamptz NOT NULL DEFAULT now(),
  scheduled_for      date,
  visited_on         date,
  leader_member_id   text REFERENCES members(id) ON DELETE SET NULL,
  leader_name        text CHECK (leader_name IS NULL OR char_length(leader_name) <= 120),
  visitors           jsonb NOT NULL DEFAULT '[]'::jsonb,
  present_member_ids text[] NOT NULL DEFAULT '{}',
  notes              text CHECK (notes IS NULL OR char_length(notes) <= 4000),
  secretary_can_see  boolean NOT NULL DEFAULT false,
  follow_up_of       uuid REFERENCES visits(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         text,
  CONSTRAINT visits_target CHECK (
    (target_kind = 'member' AND member_id IS NOT NULL) OR
    (target_kind = 'family' AND family_id IS NOT NULL) OR
    (target_kind = 'guest')
  ),
  CONSTRAINT visits_done_has_date CHECK (status <> 'done' OR visited_on IS NOT NULL),
  CONSTRAINT visits_done_has_leader CHECK (status <> 'done' OR leader_name IS NOT NULL),
  CONSTRAINT visits_ga_needs_ga CHECK (kind <> 'ga' OR ga_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS visits_ga_status    ON visits (ga_id, status);
CREATE INDEX IF NOT EXISTS visits_member       ON visits (member_id, visited_on DESC);
CREATE INDEX IF NOT EXISTS visits_family       ON visits (family_id, visited_on DESC);
CREATE INDEX IF NOT EXISTS visits_church_date  ON visits (church, visited_on DESC);

ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON visits FROM anon, authenticated;
GRANT ALL PRIVILEGES ON visits TO service_role;

-- Check after applying: relrowsecurity must be TRUE here (server-only), and anon must have no privileges.
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'visits';
--   SELECT has_table_privilege('anon', 'visits', 'SELECT');   -- false
