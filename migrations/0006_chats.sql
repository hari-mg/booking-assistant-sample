-- A customer's chat (SPEC 4.5, 6). `state` holds what the chat is in the middle of; bookings are never here, only in records.
CREATE TABLE chats (
  id TEXT PRIMARY KEY,
  desk TEXT NOT NULL,
  customer TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('web', 'wa')),
  status TEXT NOT NULL CHECK (status IN ('assistant', 'waiting', 'staff', 'closed')),
  reason TEXT NOT NULL DEFAULT '',          -- why a person was called
  state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX one_open_chat ON chats (desk, customer, channel) WHERE status <> 'closed';
CREATE TABLE messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, desk TEXT NOT NULL, chat TEXT NOT NULL, at INTEGER NOT NULL, who TEXT NOT NULL CHECK (who IN ('customer', 'assistant', 'staff')), body TEXT NOT NULL);
CREATE INDEX messages_chat ON messages (desk, chat, seq);
-- A late request and the chat that sent it, so its outcome reaches that customer once (SPEC 4.2).
CREATE TABLE chat_requests (change_id TEXT PRIMARY KEY, desk TEXT NOT NULL, chat TEXT NOT NULL, told INTEGER NOT NULL DEFAULT 0);
-- A change by hand for a customer whose chat was closed: told in their next one.
CREATE TABLE chat_notices (seq INTEGER PRIMARY KEY AUTOINCREMENT, desk TEXT NOT NULL, customer TEXT NOT NULL, out TEXT NOT NULL, told INTEGER NOT NULL DEFAULT 0);
