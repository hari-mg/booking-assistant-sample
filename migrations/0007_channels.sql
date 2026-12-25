-- The two channels (SPEC 4.4 to 4.6): who a customer is, what WhatsApp has sent and seen, and reminders already sent.
ALTER TABLE chats ADD COLUMN staff_seen INTEGER NOT NULL DEFAULT 0; -- the last message staff have looked at
ALTER TABLE chats ADD COLUMN sent_seq INTEGER NOT NULL DEFAULT 0;   -- WhatsApp: the last message handed to Meta
CREATE TABLE customers (
  desk TEXT NOT NULL,
  id TEXT NOT NULL,                 -- 'web', or 'wa:' and Meta's business-scoped user ID
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',   -- made up in the demo
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', -- where WhatsApp replies go
  last_inbound INTEGER NOT NULL DEFAULT 0, -- the 24-hour window counts from here
  PRIMARY KEY (desk, id)
);
CREATE TABLE wa_seen (desk TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (desk, id)); -- Meta repeats deliveries
CREATE TABLE wa_sent (wamid TEXT PRIMARY KEY, desk TEXT NOT NULL, chat TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL);
CREATE INDEX wa_sent_chat ON wa_sent (desk, chat, seq);
-- One reminder of each kind per time: a moved booking gets the new time's, a cancelled one gets none.
CREATE TABLE reminders (desk TEXT NOT NULL, ref TEXT NOT NULL, start INTEGER NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (desk, ref, start, kind));
-- What stays after a desk is deleted: counts by day, no words (SPEC 4.9).
CREATE TABLE stats (day TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, what));
