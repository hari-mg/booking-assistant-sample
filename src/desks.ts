// A desk is one visitor's private salon (SPEC 4.3, 4.9): opened when a chat first opens, closed 24 hours after its last use, then deleted.
// The browser holds a random key. The database holds only its fingerprint. Adapted from sample 4's desks.
import { dayUtc, fingerprint } from "./shared/limits.ts";
import { IS_SEEDED, SEEDED } from "./web/seed.ts";

export interface Desk { id: string; createdAt: number; expiresAt: number }
const secret = (): string => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function deskOf(db: D1Database, token: string, now: number): Promise<Desk | null> {
  if (!token) return null;
  const d = await db.prepare("SELECT id, created_at AS createdAt, expires_at AS expiresAt FROM desks WHERE session_hash = ?").bind(await fingerprint(token)).first<Desk>();
  return d && d.expiresAt > now ? d : null;
}
/** The daily check's desks carry this in their name, so its visits are not counted as visitors'. */
const CHECK = "check-";
export async function openDesk(db: D1Database, now: number, hours: number, check = false): Promise<{ desk: Desk; token: string }> {
  await sweep(db, now, 2); // any new visit clears old data (SPEC 9)
  const token = secret(), desk = { id: (check ? CHECK : "") + crypto.randomUUID(), createdAt: now, expiresAt: now + hours * 3600 };
  await db.prepare("INSERT INTO desks (id, session_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?)").bind(desk.id, await fingerprint(token), now, now, desk.expiresAt).run();
  return { desk, token };
}
/** The one desk a connected WhatsApp number writes to. It does not close. */
export async function businessDesk(db: D1Database, id: string, now: number): Promise<string> {
  await db.prepare("INSERT OR IGNORE INTO desks (id, session_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?)").bind(id, `business:${id}`, now, now, now + 3650 * 86_400).run();
  return id;
}
/** Moves the closing time along, at most once in five minutes to save writes. */
export async function touch(db: D1Database, id: string, now: number, hours: number): Promise<void> {
  await db.prepare("UPDATE desks SET last_used = ?2, expires_at = ?2 + ?3 WHERE id = ?1 AND expires_at > ?2 AND last_used <= ?2 - 300").bind(id, now, hours * 3600).run();
}
export async function closeDesk(db: D1Database, id: string, now: number): Promise<void> {
  await db.prepare("UPDATE desks SET expires_at = ?2 WHERE id = ?1 AND expires_at > ?2").bind(id, now).run();
}

/** What is counted before a desk goes: no words, only how many (SPEC 4.9). */
async function counts(db: D1Database, id: string): Promise<[string, number][]> {
  const { results } = await db.prepare(`SELECT channel, status, reason, json_extract(state, '$.language') AS language FROM chats WHERE desk = ? AND NOT (${IS_SEEDED})`).bind(id).all<{ channel: string; status: string; reason: string; language: string }>();
  const booked = await db.prepare("SELECT 1 FROM changes WHERE desk = ? AND tool = 'book' AND state = 'done' LIMIT 1").bind(id).first(); // a customer's own, not a staff change
  // Which steps were asked for, read from what the chat showed.
  const steps = await db.prepare(
    `SELECT DISTINCT CASE json_extract(body, '$.out.kind') WHEN 'move_card' THEN 'move' WHEN 'cancel_card' THEN 'cancel' WHEN 'answer' THEN 'answer'
       WHEN 'days' THEN 'find_times' WHEN 'times' THEN CASE json_extract(body, '$.out.note') WHEN 'new_time' THEN 'move' ELSE 'find_times' END END AS step
     FROM messages WHERE desk = ?1 AND chat NOT IN (SELECT value FROM json_each(?2))`,
  ).bind(id, JSON.stringify(SEEDED.map((s) => `${id}:${s.id}`))).all<{ step: string | null }>();
  const n = new Map<string, number>(), add = (what: string) => n.set(what, (n.get(what) ?? 0) + 1);
  for (const c of results) { add(`chat_${c.channel}`); add(`language_${c.language}`); if (c.reason || c.status === "staff") add("handed_over"); }
  if (booked) add("booked");
  for (const s of steps.results) if (s.step) add(`step_${s.step}`);
  return [...n];
}
/** A message whose work failed is forgotten, so that when Meta sends it again it is handled. */
export async function forget(db: D1Database, desk: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM wa_seen WHERE desk = ? AND id = ?").bind(desk, id).run();
}
/** Everything of one customer goes at once, or nothing does (SPEC 4.12): the database lets go of their rows only, and only inside this transaction.
 *  `changes`: how many of theirs were done when they were asked. One more since, and nothing is deleted: they were not shown it.
 *  `left`: when, under a code made from their id, so that a message they wrote before it and that comes late does not bring them back.
 *  What is left besides is one line without a name. True when this call deleted them. */
export async function erase(db: D1Database, desk: string, customer: string, changes: number, sentence: string, now: number, left: { code: string; at: number }): Promise<boolean> {
  const them = "(SELECT customer FROM leaving WHERE desk = ?1)", tasks = `(SELECT id FROM tasks WHERE desk = ?1 AND scope IN ${them})`, theirs = `(SELECT id FROM changes WHERE desk = ?1 AND task IN ${tasks})`, chats = `(SELECT id FROM chats WHERE desk = ?1 AND customer IN ${them})`;
  const gone = (table: string, which: string) => db.prepare(`DELETE FROM ${table} WHERE ${which}`).bind(desk);
  const done = await db.batch([
    db.prepare(`INSERT INTO leaving (desk, customer) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM customers WHERE desk = ?1 AND id = ?2)
      AND (SELECT COUNT(*) FROM changes c JOIN tasks t ON t.id = c.task WHERE t.desk = ?1 AND t.scope = ?2 AND c.state = 'done') = ?3`).bind(desk, customer, changes),
    // Before the deletes, so its number is higher than any staff's page has seen, and the page looks again.
    db.prepare(`INSERT INTO log (desk, time_utc, who, what, sentence) SELECT ?1, ?2, 'customer', 'chat', ?3 WHERE EXISTS ${them}`).bind(desk, now, sentence),
    db.prepare(`INSERT INTO wa_seen (desk, id, at) SELECT ?1, 'left:' || ?2, ?3 WHERE EXISTS ${them} ON CONFLICT DO UPDATE SET at = excluded.at`).bind(desk, left.code, left.at),
    // Whoever proved one of these appointments (4.4) has the id in their own chat, and wrong tries were counted under its reference.
    db.prepare(`UPDATE chats SET state = replace(state, ?2, '""') WHERE desk = ?1 AND EXISTS ${them} AND instr(state, ?2) > 0`).bind(desk, JSON.stringify(customer)),
    db.prepare(`DELETE FROM counters WHERE who = ?1 AND what IN (SELECT 'miss:' || rec FROM records WHERE desk = ?1 AND kind = 'booking' AND field = 'customer' AND value IN ${them})`).bind(desk),
    gone("reminders", `desk = ?1 AND ref IN (SELECT rec FROM records WHERE desk = ?1 AND kind = 'booking' AND field = 'customer' AND value IN ${them})`),
    gone("log", `desk = ?1 AND (record IN ${them} OR task IN ${tasks})`),
    gone("chat_requests", `desk = ?1 AND (chat IN ${chats} OR change_id IN ${theirs})`),
    gone("records", `desk = ?1 AND change_id IN ${theirs}`),
    gone("change_checks", `change_id IN ${theirs}`), gone("change_writes", `change_id IN ${theirs}`), gone("changes", `desk = ?1 AND task IN ${tasks}`),
    gone("wa_sent", `desk = ?1 AND chat IN ${chats}`), gone("messages", `desk = ?1 AND chat IN ${chats}`), gone("chats", `desk = ?1 AND customer IN ${them}`),
    gone("chat_notices", `desk = ?1 AND customer IN ${them}`), gone("customers", `desk = ?1 AND id IN ${them}`), gone("tasks", `desk = ?1 AND scope IN ${them}`),
    gone("leaving", "desk = ?1"),
  ]);
  return done[0]!.meta.changes > 0;
}
/** Deletes every row of the desks that closed longest ago. The database refuses it for a desk that is still live. */
export async function sweep(db: D1Database, now: number, most: number): Promise<number> {
  const { results } = await db.prepare("SELECT id FROM desks WHERE expires_at <= ? ORDER BY expires_at LIMIT ?").bind(now, most).all<{ id: string }>();
  let gone = 0;
  for (const { id } of results) {
    const its = "change_id IN (SELECT id FROM changes WHERE desk = ?)";
    try {
      const stats = id.startsWith(CHECK) ? [] : await counts(db, id);
      await db.batch([
        ...stats.map(([what, n]) => db.prepare("INSERT INTO stats (day, what, n) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM desks WHERE id = ?4) ON CONFLICT DO UPDATE SET n = n + ?3").bind(dayUtc(now), what, n, id)),
        ...["change_checks", "change_writes"].map((t) => db.prepare(`DELETE FROM ${t} WHERE ${its}`).bind(id)),
        ...["records", "changes", "log", "tasks", "messages", "chats", "chat_requests", "chat_notices", "customers", "wa_seen", "wa_sent", "reminders"].map((t) => db.prepare(`DELETE FROM ${t} WHERE desk = ?`).bind(id)),
        db.prepare("DELETE FROM counters WHERE who = ?").bind(id),
        db.prepare("DELETE FROM desks WHERE id = ?").bind(id),
      ]);
      gone++;
    } catch (e) { console.error("a closed desk couldn't be deleted", String(e).slice(0, 200)); } // the daily check reports a desk that stays
  }
  await db.batch([
    db.prepare("DELETE FROM counters WHERE period < ?").bind(dayUtc(now - 2 * 86_400)),
    db.prepare("DELETE FROM wa_seen WHERE at < ?").bind(now - 8 * 86_400), // Meta retries for up to 7 days
  ]);
  return gone;
}

/** The connected number's desk never closes, so its chats are cleared by age (SPEC 4.9): every message of a chat last used before `before`.
 *  A customer with an appointment coming keeps their name, number and language, for the reminder. One who has written since is left alone. */
export async function tidy(db: D1Database, id: string, before: number, coming: () => Promise<string[]>): Promise<void> {
  const quiet = "desk = ?1 AND last_at < ?2 AND customer NOT IN (SELECT id FROM customers WHERE desk = ?1 AND last_inbound >= ?2)";
  const old = `SELECT id FROM chats WHERE ${quiet}`;
  if (!(await db.prepare(`${old} LIMIT 1`).bind(id, before).first())) return;
  const kept = JSON.stringify(await coming());
  await db.batch([
    ...["messages", "wa_sent", "chat_requests"].map((t) => db.prepare(`DELETE FROM ${t} WHERE desk = ?1 AND chat IN (${old})`).bind(id, before)),
    db.prepare(`DELETE FROM chats WHERE ${quiet} AND customer NOT IN (SELECT value FROM json_each(?3))`).bind(id, before, kept),
    db.prepare("DELETE FROM chat_notices WHERE desk = ?1 AND customer NOT IN (SELECT customer FROM chats WHERE desk = ?1) AND customer NOT IN (SELECT value FROM json_each(?2))").bind(id, kept),
    db.prepare("DELETE FROM customers WHERE desk = ?1 AND last_inbound < ?2 AND id NOT IN (SELECT customer FROM chats WHERE desk = ?1) AND id NOT IN (SELECT value FROM json_each(?3))").bind(id, before, kept),
  ]);
}
