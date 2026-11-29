-- Trombetas e Festas:
-- 1. status "online": the guest joined online but the channel isn't known. zoom / youtube stay for when it is. All
--    three count as attended (with in_person).
-- 2. Presence reported by the member on the members' page (/trombetas/convidar): reported_status (in_person | online)
--    waits for the GA leader, who confirms it (it becomes the status) or ignores it. It changes no number on its own.
-- Tables stay server-only (054).

ALTER TABLE trumpet_guests DROP CONSTRAINT IF EXISTS trumpet_guests_status_check;
ALTER TABLE trumpet_guests ADD CONSTRAINT trumpet_guests_status_check
  CHECK (status IN ('invited', 'confirmed', 'in_person', 'online', 'zoom', 'youtube'));

ALTER TABLE trumpet_guests
  ADD COLUMN IF NOT EXISTS reported_status text CHECK (reported_status IN ('in_person', 'online')),
  ADD COLUMN IF NOT EXISTS reported_at     timestamptz;

CREATE INDEX IF NOT EXISTS trumpet_guests_reported ON trumpet_guests (year, ga_id) WHERE reported_status IS NOT NULL;

NOTIFY pgrst, 'reload schema';
