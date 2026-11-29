-- Trombetas e Festas: the members' page (/trombetas/convidar). With no sign-in, a member finds their own name, sees
-- their GA and its leader, and adds the guests they invited. Those guests wait as "a confirmar" (pending) on the GA
-- leader's list until the leader confirms or discards them; pending guests count nowhere (tab, drill-down, panel,
-- goal, group link). Pastor / admin open the page per year (trumpet_editions.self_open, off by default).
--
-- submit_key: a keyed hash of the sender's IP (api/trumpet-guests.js), only for the daily limit per device — the IP
-- itself is never stored. Both tables stay server-only (054): no browser grants.

ALTER TABLE trumpet_guests
  ADD COLUMN IF NOT EXISTS pending    boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS submit_key text;

CREATE INDEX IF NOT EXISTS trumpet_guests_submit_key ON trumpet_guests (submit_key, created_at) WHERE submit_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS trumpet_guests_pending ON trumpet_guests (year, invited_by_member_id) WHERE pending;

ALTER TABLE trumpet_editions
  ADD COLUMN IF NOT EXISTS self_open boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
