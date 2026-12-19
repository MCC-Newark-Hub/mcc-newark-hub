-- Archive past events (Eventos › Arquivar).
-- An archived event leaves the event the app opens on, moves to the "Arquivados" list in Eventos,
-- and its registrations are no longer loaded when the app starts (they load when an admin opens
-- the archived event). Nothing is deleted; "Desarquivar" sets both columns back to NULL.
-- `events` already has its browser grants, so nothing else changes.
-- Apply **before** deploying the code that reads these columns.

ALTER TABLE events ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE events ADD COLUMN IF NOT EXISTS archived_by text;

-- Check: SELECT column_name FROM information_schema.columns
--        WHERE table_name = 'events' AND column_name IN ('archived_at', 'archived_by');  -- 2 rows
