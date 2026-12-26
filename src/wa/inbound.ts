// One message from WhatsApp, from whoever delivered it: Meta's webhook, or the demo's phone view on the same path (SPEC 4.6).
import { openChat, receive } from "../chat/engine.ts";
import { addMessage, callStaff, openChatOf } from "../chat/store.ts";
import { deps, type App, type By } from "../context.ts";
import { forget } from "../desks.ts";
import { coded, dayUtc, take } from "../shared/limits.ts";
import { aboutLeaving, HELD } from "./leaving.ts";
import type { Payload } from "./render.ts";
import { flush } from "./send.ts";
import type { Incoming } from "./incoming.ts";

/** One of the day's counts for the connected number: for one sender, then for all senders together. */
async function counted(app: App, sender: string, what: string): Promise<boolean> {
  const one = (who: string, max: number) => take(app.db, { period: dayUtc(app.now), who, what, amount: 1, max });
  return (await one(sender, app.cfg.wa.perSender)) && one("whatsapp", app.cfg.wa.perDay);
}

/** Whether a message of ours had reached the customer when they wrote theirs: sent, none of it refused or reported failed, and before. */
async function had(app: App, desk: string, chat: string, seq: number, wrote: number): Promise<boolean> {
  const r = await app.db.prepare(
    `SELECT COUNT(*) AS n, SUM(w.status IN ('failed', 'unknown', 'outside_window') OR f.id IS NOT NULL) AS refused, MAX(w.at) AS at
     FROM wa_sent w LEFT JOIN wa_seen f ON f.desk = w.desk AND f.id = 'failed:' || w.wamid WHERE w.desk = ? AND w.chat = ? AND w.seq = ?`,
  ).bind(desk, chat, seq).first<{ n: number; refused: number; at: number }>();
  return !!r && r.n > 0 && !r.refused && r.at < wrote;
}

/** `by`: whose limits, when it is the demo's phone view; a sender on the connected number is their own.
 *  Gives back what was sent and not kept: the last message to someone whose data was deleted. */
export async function inbound(app: App, desk: string, m: Incoming, by?: By): Promise<Payload[] | undefined> {
  const id = await coded(m.id, app.cfg.visitorSecret); // what stays after a deletion says neither which message nor whose (SPEC 4.12)
  // Meta repeats deliveries: the first one counts.
  if (!(await app.db.prepare("INSERT OR IGNORE INTO wa_seen (desk, id, at) VALUES (?, ?, ?)").bind(desk, id, app.now).run()).meta.changes) return;
  try { return await handle(app, desk, m, by); }
  catch (e) { await forget(app.db, desk, id); throw e; }
}

async function handle(app: App, desk: string, m: Incoming, by?: By): Promise<Payload[] | undefined> {
  const customer = `wa:${m.from}`, heard = m.at > 0 && m.at <= app.now ? m.at : app.now; // a late retry doesn't reopen the window
  // Written in the second their data went counts as before it: nobody has read the last message yet. On the demo's phone, which has no delay, it counts as after.
  const wrote = by ? heard + 1 : heard;
  const code = await coded(customer, app.cfg.visitorSecret), sender = `wa:${code}`; // the day's counts go under this, and outlive a deletion
  // Not for a message written before they had their data deleted (Meta brings some late), and with `again` only if something is held about them.
  const met = async (again = false) => (await app.db.prepare(
    `INSERT INTO customers (desk, id, name, phone, address, last_inbound) SELECT ?1, ?2, ?3, ?4, ?5, ?6
     WHERE NOT EXISTS (SELECT 1 FROM wa_seen WHERE desk = ?1 AND id = 'left:' || ?7 AND at >= ?9) AND (?8 = 0 OR ${HELD})
     ON CONFLICT DO UPDATE SET name = CASE WHEN ?3 = '' THEN name ELSE ?3 END, phone = CASE WHEN ?4 = '' THEN phone ELSE ?4 END, address = ?5, last_inbound = MAX(last_inbound, ?6)`,
  ).bind(desk, customer, m.name.slice(0, 40), m.phone.slice(0, 20), m.address, heard, code, again ? 1 : 0, wrote).run()).meta.changes > 0;
  const reached = (chat: string, seq: number) => had(app, desk, chat, seq, m.at), d = { ...deps(app, by ?? { visitor: sender, address: "" }), had: reached };
  // Before every limit and whoever has the chat: anyone may ask at any time for their data to be deleted.
  const left = await aboutLeaving({ app, d, desk, customer, address: m.address, input: m.input, wrote, code, met, counter: by ? desk : sender });
  if (left) return left.sent;
  // Past the day's cap nothing is answered and no model is called. The message is still kept for staff, up to as many again.
  const capped = desk === app.cfg.wa.desk && !(await counted(app, sender, "wa_in"));
  if (capped && !(await counted(app, sender, "wa_kept"))) { console.warn("WhatsApp: far past the day's cap, a message was dropped"); return; }
  if (!(await met())) return;
  const open = (await openChatOf(app.db, desk, customer, "wa"))?.id, chat = open ?? (await openChat(d, { desk, customer, channel: "wa" }, app.now)).chat;
  if (capped) {
    const tell = await take(app.db, { period: dayUtc(app.now), who: sender, what: "wa_told", amount: 1, max: 1 });
    const body = m.input.kind === "text" ? { text: m.input.text.slice(0, app.cfg.chars) } : { input: m.input };
    await app.db.batch([
      addMessage(app.db, desk, chat, "customer", body, app.now),
      ...(tell ? [addMessage(app.db, desk, chat, "assistant", { out: { kind: "say", key: "daily_limit" } }, app.now), callStaff(app.db, { id: chat, desk }, "past the day's cap", app.now)] : []),
    ]);
  } else await receive(d, { desk, chat, greeted: !open }, m.input, app.now);
  await flush(app, desk);
}
