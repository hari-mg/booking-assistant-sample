-- One booking per person per 15 minutes (SPEC 4.3). A block is a record with one field, `holder`: 'free', or one booking's reference.
-- The shared write replaces an existing value, so without this a second approved booking could take over the first one's time.
-- A held block can only be freed. Handing it to someone else takes a change that frees it first.
CREATE TRIGGER block_held BEFORE UPDATE ON records
WHEN new.kind = 'block' AND new.field = 'holder' AND old.value <> 'free' AND new.value <> 'free' AND new.value <> old.value
BEGIN SELECT RAISE(ABORT, 'constraint: this time is held by another booking'); END;
