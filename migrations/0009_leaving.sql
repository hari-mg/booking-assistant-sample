-- A customer has their data deleted (SPEC 4.12). While their row is here, and only then, the five guards of 0002 and 0003 let go of that
-- customer's rows and nobody else's. The row is written and removed in the same transaction as the deletes, so no other request ever sees it.
CREATE TABLE leaving (desk TEXT NOT NULL, customer TEXT NOT NULL, PRIMARY KEY (desk, customer));

DROP TRIGGER record_kept;
CREATE TRIGGER record_kept BEFORE DELETE ON records WHEN (SELECT expires_at FROM desks WHERE id = old.desk) > unixepoch()
  AND NOT EXISTS (SELECT 1 FROM changes c JOIN tasks t ON t.id = c.task JOIN leaving l ON l.desk = c.desk AND l.customer = t.scope WHERE c.id = old.change_id AND c.desk = old.desk)
BEGIN SELECT RAISE(ABORT, 'the desk is live'); END;

DROP TRIGGER change_kept;
CREATE TRIGGER change_kept BEFORE DELETE ON changes WHEN (SELECT expires_at FROM desks WHERE id = old.desk) > unixepoch()
  AND NOT EXISTS (SELECT 1 FROM tasks t JOIN leaving l ON l.customer = t.scope WHERE t.id = old.task AND l.desk = old.desk)
BEGIN SELECT RAISE(ABORT, 'the desk is live'); END;

DROP TRIGGER write_kept;
CREATE TRIGGER write_kept BEFORE DELETE ON change_writes WHEN (SELECT expires_at FROM desks WHERE id = (SELECT desk FROM changes WHERE id = old.change_id)) > unixepoch()
  AND NOT EXISTS (SELECT 1 FROM changes c JOIN tasks t ON t.id = c.task JOIN leaving l ON l.desk = c.desk AND l.customer = t.scope WHERE c.id = old.change_id)
BEGIN SELECT RAISE(ABORT, 'the desk is live'); END;

DROP TRIGGER check_kept;
CREATE TRIGGER check_kept BEFORE DELETE ON change_checks WHEN (SELECT expires_at FROM desks WHERE id = (SELECT desk FROM changes WHERE id = old.change_id)) > unixepoch()
  AND NOT EXISTS (SELECT 1 FROM changes c JOIN tasks t ON t.id = c.task JOIN leaving l ON l.desk = c.desk AND l.customer = t.scope WHERE c.id = old.change_id)
BEGIN SELECT RAISE(ABORT, 'the desk is live'); END;

-- A line about the customer's chat has no task, only their id.
DROP TRIGGER log_no_delete;
CREATE TRIGGER log_no_delete BEFORE DELETE ON log WHEN (SELECT expires_at FROM desks WHERE id = old.desk) > unixepoch()
  AND NOT EXISTS (SELECT 1 FROM leaving l WHERE l.desk = old.desk AND (l.customer = old.record OR l.customer = (SELECT scope FROM tasks WHERE id = old.task)))
BEGIN SELECT RAISE(ABORT, 'the log is append-only'); END;

CREATE INDEX tasks_scope ON tasks (desk, scope);

-- Work that was under way when someone left can't bring them back: no task for a WhatsApp customer nobody holds anything about, and nothing for a task or a change that is gone.
CREATE TRIGGER task_needs_its_customer BEFORE INSERT ON tasks WHEN new.scope LIKE 'wa:%'
  AND NOT EXISTS (SELECT 1 FROM customers WHERE desk = new.desk AND id = new.scope) AND NOT EXISTS (SELECT 1 FROM tasks WHERE desk = new.desk AND scope = new.scope)
BEGIN SELECT RAISE(ABORT, 'this customer has left'); END;
CREATE TRIGGER change_needs_its_task BEFORE INSERT ON changes WHEN NOT EXISTS (SELECT 1 FROM tasks WHERE id = new.task AND desk = new.desk)
BEGIN SELECT RAISE(ABORT, 'the task is gone'); END;
CREATE TRIGGER log_needs_its_task BEFORE INSERT ON log WHEN new.task <> '' AND NOT EXISTS (SELECT 1 FROM tasks WHERE id = new.task AND desk = new.desk)
BEGIN SELECT RAISE(ABORT, 'the task is gone'); END;
