// Everything that goes to WhatsApp goes through here: the unsent messages of a desk's WhatsApp chats, inside the 24-hour window,
// to Meta for the connected number, or to a stand-in that only records them for the demo's phone view (SPEC 4.6).
import { messagesOf, type Message, type State } from "../chat/store.ts";
import type { Item, Out } from "../chat/types.ts";
import type { App } from "../context.ts";
import { toLocal } from "../booking/time.ts";
import { coded } from "../shared/limits.ts";
import { clock, longDay } from "../words/format.ts";
import { phrasesFor, setFor, type SetName } from "../words/phrases.ts";
import { render, text, type Payload, type Voice } from "./render.ts";

/** Free text only within 24 hours of the customer's last message; after that only approved templates. */
export const WINDOW = 86_400;

interface Template { type: "template"; template: { name: string; language: { code: string }; components: { type: "body"; parameters: { type: "text"; text: string }[] }[] } }
type Outgoing = Payload | Template;

/** The templates a client has approved by Meta: appointment_reminder, _booked, _moved and _cancelled. Their fixed words are in the set's language; the English-letter sets use the English one. */
function template(out: Out, v: Voice): Template[] {
  if (out.kind !== "reminder" && out.kind !== "done") return [];
  // One template for each thing that can happen, so its fixed words say which.
  const name = out.kind === "reminder" ? "appointment_reminder" : `appointment_${out.what.replace("_by_staff", "")}`, code = v.set.endsWith("-latin") ? "en" : v.set;
  return out.items.map((i: Item) => {
    const values = [v.names[v.set][i.service] ?? i.service, v.business.staff.find((s) => s.id === i.staff)?.name ?? i.staff, longDay(v.set, toLocal(v.business.zone, i.start).date), clock(v.set, v.business.zone, i.start), i.ref];
    return { type: "template", template: { name, language: { code }, components: [{ type: "body", parameters: values.map((t) => ({ type: "text", text: t })) }] } };
  });
}

/** What became of a message: Meta's id for it, or that it was refused, or that nobody knows, because no answer came. */
type Went = { id: string } | "failed" | "unknown";
/** Only the connected number's desk goes to Meta; a visitor's desk goes to the stand-in. */
async function send(app: App, desk: string, address: string, payload: Outgoing): Promise<Went> {
  if (desk !== app.cfg.wa.desk) return { id: `wamid.demo-${crypto.randomUUID()}` };
  if (!app.cfg.wa.token) { console.error("WA_TOKEN is missing: nothing was sent"); return "failed"; }
  return toMeta(app, address, payload);
}

async function toMeta(app: App, address: string, payload: Outgoing): Promise<Went> {
  const to = /^[A-Z]{2}\./.test(address) ? { recipient: address } : { to: address };
  try {
    const r = await app.fetch(`${app.cfg.wa.graph}/${app.cfg.wa.version}/${app.cfg.wa.phoneNumberId}/messages`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${app.cfg.wa.token}` },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...to, ...payload }), signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) { console.error("WhatsApp refused a message", r.status, (await r.text()).slice(0, 200)); return "failed"; }
    const id = ((await r.json()) as { messages?: { id?: string }[] }).messages?.[0]?.id;
    return id ? { id } : "unknown";
  } catch (e) { console.error("WhatsApp could not be reached", String(e).slice(0, 200)); return "unknown"; }
}

const bodyOf = (m: Message, v: Voice): Payload[] => (m.out ? render(m.out, v) : m.text ? text(m.text) : []);

export async function flush(app: App, desk: string): Promise<void> {
  const { results } = await app.db.prepare(
    `SELECT h.id, h.sent_seq AS sent, h.state, c.address, c.last_inbound AS heard FROM chats h JOIN customers c ON c.desk = h.desk AND c.id = h.customer
     WHERE h.desk = ? AND h.channel = 'wa' AND EXISTS (SELECT 1 FROM messages m WHERE m.desk = h.desk AND m.chat = h.id AND m.seq > h.sent_seq AND m.who <> 'customer')`,
  ).bind(desk).all<{ id: string; sent: number; state: string; address: string; heard: number }>();
  for (const chat of results) {
    const state = JSON.parse(chat.state) as State, set: SetName = setFor(state.language, state.letters);
    const voice: Voice = { set, words: phrasesFor(set), business: app.business, names: app.names, now: app.now, site: app.cfg.site };
    for (const m of (await messagesOf(app.db, desk, chat.id)).filter((x) => x.seq > chat.sent && x.who !== "customer")) {
      // Claimed before it is sent, so two requests at once never send one message twice.
      if (!(await app.db.prepare("UPDATE chats SET sent_seq = ?3 WHERE id = ?1 AND desk = ?2 AND sent_seq < ?3").bind(chat.id, desk, m.seq).run()).meta.changes) continue;
      const open = app.now - chat.heard < WINDOW;
      const list: Outgoing[] = open ? bodyOf(m, voice) : m.out ? template(m.out, voice) : [];
      if (!list.length) { await record(app, desk, chat.id, m.seq, `held-${crypto.randomUUID()}`, bodyOf(m, voice)[0] ?? null, "outside_window"); continue; }
      for (const payload of list) {
        const went = await send(app, desk, chat.address, payload), sent = typeof went === "object";
        await record(app, desk, chat.id, m.seq, sent ? went.id : `failed-${crypto.randomUUID()}`, payload, sent ? "sent" : went);
      }
    }
  }
}
/** Kept only while the chat is there, and under a code made from Meta's id, never the id itself (SPEC 4.12). */
const record = async (app: App, desk: string, chat: string, seq: number, wamid: string, body: unknown, status: string) =>
  app.db.prepare("INSERT OR IGNORE INTO wa_sent (wamid, desk, chat, seq, at, body, status) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE EXISTS (SELECT 1 FROM chats WHERE id = ?3 AND desk = ?2)").bind(await coded(wamid, app.cfg.visitorSecret), desk, chat, seq, app.clock(), JSON.stringify(body), status).run();

/** The last message to someone whose data was just deleted: sent, and not kept. */
export async function sendLast(app: App, desk: string, address: string, list: Payload[]): Promise<void> {
  for (const payload of list) await send(app, desk, address, payload);
}

/** Delivery reports arrive late and out of order; a status never moves backwards. All of a delivery's go in one query. */
export async function statuses(app: App, desk: string, list: { id: string; status: string }[]): Promise<void> {
  const rank = (s: string) => `CASE ${s} WHEN 'sent' THEN 1 WHEN 'failed' THEN 2 WHEN 'delivered' THEN 3 WHEN 'read' THEN 4 WHEN 'played' THEN 5 ELSE 9 END`;
  const update = app.db.prepare(`UPDATE wa_sent SET status = ?3 WHERE wamid = ?1 AND desk = ?2 AND ${rank("?3")} > ${rank("status")} AND NOT (?3 = 'failed' AND status <> 'sent')`);
  // A failure can be reported before the send is recorded here, so it is also noted on its own, for the typed yes to see.
  const note = app.db.prepare("INSERT OR IGNORE INTO wa_seen (desk, id, at) VALUES (?, 'failed:' || ?, ?)");
  const known = await Promise.all(list.map(async (s) => ({ ...s, id: await coded(s.id, app.cfg.visitorSecret) })));
  await app.db.batch(known.flatMap((s) => [update.bind(s.id, desk, s.status), ...(s.status === "failed" ? [note.bind(desk, s.id, app.now)] : [])]));
}
