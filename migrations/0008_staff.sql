-- Staff who signed in (SPEC 4.11). Cloudflare Access holds who may; this holds only what each one is called.
CREATE TABLE staff (
  desk TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,           -- the name in small letters: no two people share one, so a name in the log is one person
  PRIMARY KEY (desk, email),
  UNIQUE (desk, name_key)
);
-- Every name anyone has used: it stays theirs after they change it, so an old line in the log never reads as someone else's.
CREATE TABLE staff_names (desk TEXT NOT NULL, name_key TEXT NOT NULL, email TEXT NOT NULL, PRIMARY KEY (desk, name_key));
-- What did not reach a customer, found without reading everything that did.
CREATE INDEX wa_sent_lost ON wa_sent (desk) WHERE status IN ('failed', 'unknown', 'outside_window');
ALTER TABLE chats ADD COLUMN taken_by TEXT NOT NULL DEFAULT ''; -- the name of who took the chat over; empty in the demo
ALTER TABLE chats ADD COLUMN waiting_at INTEGER NOT NULL DEFAULT 0;   -- when a person was last called, so whoever waits longest is on top
