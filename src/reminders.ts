// Reminders 24 hours and 2 hours before, worked out from the booking as it stands when sent (SPEC 4.6): a moved booking gets the new
// time, a cancelled one none. A client's copy runs this on a schedule; the demo, which runs no scheduled jobs, has a staff button.
import { diaryOf } from "./booking/diary.ts";
import { addMessage, freshState, openChatOf } from "./chat/store.ts";
import type { App } from "./context.ts";
import { flush } from "./wa/send.ts";

const HOUR = 3600;
/** Each reminder costs a few database queries, and the free plan allows 50 a request. */
const MOST = 5;
/** `all`: the soonest coming appointments now (the demo's button), otherwise those now due. Returns how many were reminded. */
export async function remind(app: App, desk: string, o: { all?: boolean }): Promise<number> {
  const { db, now } = app;
  const { results: customers } = await db.prepare("SELECT id FROM customers WHERE desk = ?").bind(desk).all<{ id: string }>();
  const known = new Set(customers.map((c) => c.id));
  let sent = 0;
  for (const b of await diaryOf(db, app.business, desk, now)) {
    if (sent >= MOST) break; // a schedule picks up the rest on its next run
    if (b.status !== "booked" || b.start <= now || !known.has(b.customer)) continue;
    if (!o.all) {
      const left = b.start - now, kind = left <= 2 * HOUR ? "2h" : left <= 24 * HOUR ? "24h" : "";
      if (!kind || !(await db.prepare("INSERT OR IGNORE INTO reminders (desk, ref, start, kind) VALUES (?, ?, ?, ?)").bind(desk, b.ref, b.start, kind).run()).meta.changes) continue;
    }
    let chat = (await openChatOf(db, desk, b.customer))?.id;
    if (!chat) { // staff closed the last one: the reminder opens a new one, with no greeting
      const last = await db.prepare("SELECT channel, json_extract(state, '$.language') AS language FROM chats WHERE desk = ? AND customer = ? ORDER BY last_at DESC LIMIT 1").bind(desk, b.customer).first<{ channel: string; language: "en" }>();
      chat = crypto.randomUUID();
      await db.prepare("INSERT INTO chats (id, desk, customer, channel, status, state, created_at, last_at) VALUES (?, ?, ?, ?, 'assistant', ?, ?, ?)").bind(chat, desk, b.customer, last?.channel ?? (b.customer.startsWith("wa:") ? "wa" : "web"), JSON.stringify(freshState(last?.language ?? "en")), now, now).run();
    }
    await addMessage(db, desk, chat, "assistant", { out: { kind: "reminder", items: [{ ref: b.ref, service: b.service, staff: b.staff, start: b.start }] } }, now).run();
    sent++;
  }
  if (sent) await flush(app, desk);
  return sent;
}
