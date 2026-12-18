-- Drop the members' immigration status and its lookup list.
-- The Hub no longer stores this data (see CHANGELOG). The 25 filled values were
-- cleared on 2026-12-17; this removes the column and the list for good.
-- Apply AFTER the code without the field is live: the old code writes
-- members.immigration_status when a member is saved.
ALTER TABLE members DROP COLUMN IF EXISTS immigration_status;
DROP TABLE IF EXISTS immigration_statuses;
