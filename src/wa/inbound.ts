// One message from WhatsApp, from whoever delivered it: Meta's webhook, or the demo's phone view on the same path (SPEC 4.6).
import { openChat, receive } from "../chat/engine.ts";
import { addMessage, callStaff, openChatOf } from "../chat/store.ts";
import { deps, type App, type By } from "../context.ts";
import { forget } from "../desks.ts";
import { dayUtc, take } from "../shared/limits.ts";
import { flush } from "./send.ts";
import type { Incoming } from "./incoming.ts";

/** One of the day's counts for the connected number: for one sender, then for all senders together. */
async function counted(app: App, from: string, what: string): Promise<boolean> {
  const one = (who: string, max: number) => take(app.db, { period: dayUtc(app.now), who, what, amount: 1, max });
  return (await one(`wa:${from}`, app.cfg.wa.perSender)) && one("whatsapp", app.cfg.wa.perDay);
}

/** Whether a message of ours had reached the customer when they wrote theirs: sent, none of it refused or reported failed, and before. */
async function had(app: App, desk: string, chat: string, seq: number, wrote: number): Promise<boolean> {
  const r = await app.db.prepare(
    `SELECT COUNT(*) AS n, SUM(w.status IN ('failed', 'outside_window') OR f.id IS NOT NULL) AS refused, MAX(w.at) AS at
     FROM wa_sent w LEFT JOIN wa_seen f ON f.desk = w.desk AND f.id = 'failed:' || w.wamid WHERE w.desk = ? AND w.chat = ? AND w.seq = ?`,
  ).bind(desk, chat, seq).first<{ n: number; refused: number; at: number }>();
  return !!r && r.n > 0 && !r.refused && r.at < wrote;
}

/** `by`: whose limits, when it is the demo's phone view; a sender on the connected number is their own. */
export async function inbound(app: App, desk: string, m: Incoming, by?: By): Promise<void> {
  // Meta repeats deliveries: the first one counts.
  if (!(await app.db.prepare("INSERT OR IGNORE INTO wa_seen (desk, id, at) VALUES (?, ?, ?)").bind(desk, m.id, app.now).run()).meta.changes) return;
  try { await handle(app, desk, m, by); }
  catch (e) { await forget(app.db, desk, m.id); throw e; }
}

async function handle(app: App, desk: string, m: Incoming, by?: By): Promise<void> {
  // Past the day's cap nothing is answered and no model is called. The message is still kept for staff, up to as many again.
  const capped = desk === app.cfg.wa.desk && !(await counted(app, m.from, "wa_in"));
  if (capped && !(await counted(app, m.from, "wa_kept"))) { console.warn("WhatsApp: far past the day's cap, a message was dropped"); return; }
  const customer = `wa:${m.from}`, heard = m.at > 0 && m.at <= app.now ? m.at : app.now; // a late retry doesn't reopen the window
  await app.db.prepare(
    `INSERT INTO customers (desk, id, name, phone, address, last_inbound) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT DO UPDATE SET name = CASE WHEN ?3 = '' THEN name ELSE ?3 END, phone = CASE WHEN ?4 = '' THEN phone ELSE ?4 END, address = ?5, last_inbound = MAX(last_inbound, ?6)`,
  ).bind(desk, customer, m.name.slice(0, 40), m.phone.slice(0, 20), m.from, heard).run();
  const d = { ...deps(app, by ?? { visitor: customer, address: "" }), had: (chat: string, seq: number) => had(app, desk, chat, seq, m.at) };
  const chat = (await openChatOf(app.db, desk, customer, "wa"))?.id ?? (await openChat(d, { desk, customer, channel: "wa" }, app.now)).chat;
  if (capped) {
    const tell = await take(app.db, { period: dayUtc(app.now), who: customer, what: "wa_told", amount: 1, max: 1 });
    const body = m.input.kind === "text" ? { text: m.input.text.slice(0, app.cfg.chars) } : { input: m.input };
    await app.db.batch([
      addMessage(app.db, desk, chat, "customer", body, app.now),
      ...(tell ? [addMessage(app.db, desk, chat, "assistant", { out: { kind: "say", key: "daily_limit" } }, app.now), callStaff(app.db, { id: chat, desk } as Parameters<typeof callStaff>[1], "past the day's cap")] : []),
    ]);
  } else await receive(d, { desk, chat }, m.input, app.now);
  await flush(app, desk);
}
