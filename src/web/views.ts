// What the chat, the inbox and the diary show, read from the database. A customer never receives the staff's English copy of a message.
import { bookingFrom, contextOf, diaryOf, readyMade, type Booking } from "../booking/diary.ts";
import { freeTimes } from "../booking/rules.ts";
import { bookingTools } from "../booking/tools.ts";
import type { Records } from "../ports/records.ts";
import { readLog } from "../shared/log.ts";
import { addDays, toLocal, toUtc } from "../booking/time.ts";
import { chatOf, messagesOf, type Body, type Message } from "../chat/store.ts";
import { shownChat } from "./seed.ts";
import type { Item, Out } from "../chat/types.ts";
import type { App } from "../context.ts";
import { changesOf, expireOld } from "../shared/approvals.ts";

export const DEMO_CUSTOMER = { id: "web", name: "Nina", phone: "+13125550148" }; // made up; 555-01xx numbers are kept for fiction

const forCustomer = ({ english: _1, untranslated: _2, by: _3, id: _4, ...m }: Message) => m; // those four are for staff
export async function chatState(app: App, desk: string, after: number) {
  // The newest web chat, closed or not, so a customer still sees "our staff closed this chat".
  const row = await app.db.prepare("SELECT id FROM chats WHERE desk = ? AND customer = ? ORDER BY rowid DESC LIMIT 1").bind(desk, DEMO_CUSTOMER.id).first<{ id: string }>();
  const chat = row && (await chatOf(app.db, desk, row.id));
  if (!chat) return { chat: null, status: null, language: "en", messages: [] };
  return { chat: chat.id, status: chat.status, language: chat.state.language, letters: chat.state.letters, messages: (await messagesOf(app.db, desk, chat.id)).filter((m) => m.seq > after).map(forCustomer) };
}

/** The demo's phone view: what the customer typed, and exactly what the adapter sent to the stand-in for Meta. */
export async function phoneState(app: App, desk: string, customer: string, after: number) {
  const { results } = await app.db.prepare(
    `SELECT m.seq, m.at, m.who, m.body, NULL AS sent, NULL AS status FROM messages m JOIN chats h ON h.id = m.chat AND h.desk = m.desk
      WHERE m.desk = ?1 AND h.customer = ?2 AND m.who = 'customer' AND m.seq > ?3
     UNION ALL SELECT w.seq, w.at, 'business', NULL, w.body, w.status FROM wa_sent w JOIN chats h ON h.id = w.chat AND h.desk = w.desk
      WHERE w.desk = ?1 AND h.customer = ?2 AND w.seq > ?3
     ORDER BY 1`,
  ).bind(desk, customer, after).all<{ seq: number; at: number; who: string; body: string | null; sent: string | null; status: string | null }>();
  const messages = results.map((r) => (r.who === "customer"
    ? forCustomer({ ...(JSON.parse(r.body!) as object), seq: r.seq, at: r.at, who: "customer" })
    : { seq: r.seq, at: r.at, who: r.who, sent: JSON.parse(r.sent!) as unknown, status: r.status }));
  // What the page needs besides the payloads: which chat this is, its language, and the newest thing the assistant said, so the diary can turn to its day.
  const row = await app.db.prepare("SELECT id FROM chats WHERE desk = ? AND customer = ? AND channel = 'wa' ORDER BY rowid DESC LIMIT 1").bind(desk, customer).first<{ id: string }>();
  const chat = row && (await chatOf(app.db, desk, row.id));
  if (!chat) return { messages, chat: null };
  const said = await app.db.prepare("SELECT body FROM messages WHERE desk = ? AND chat = ? AND who = 'assistant' ORDER BY seq DESC LIMIT 1").bind(desk, chat.id).first<{ body: string }>();
  return { messages, chat: chat.id, status: chat.status, card: chat.state.card?.changeId ?? null, language: chat.state.language, letters: chat.state.letters, last: said ? (JSON.parse(said.body) as Body).out : undefined };
}

// ---------------------------------------------------------------- staff

const names = async (app: App, desk: string) => new Map((await app.db.prepare("SELECT id, name FROM customers WHERE desk = ?").bind(desk).all<{ id: string; name: string }>()).results.map((c) => [c.id, c.name]));
const nameOf = (known: Map<string, string>, customer: string) => (customer.startsWith("other-") ? customer.slice(6) : customer.startsWith("walk-in-") ? "Walk-in" : known.get(customer) || "Customer");
const untouched = (app: App): Booking[] => { const r = readyMade(app.business, app.now), records = { value: r.shipped } as Records; return r.refs.map((x) => bookingFrom(records, x)!); };
const item = (b: Booking): Item => ({ ref: b.ref, service: b.service, staff: b.staff, start: b.start });

/** `real`: the salon's own inbox, where a late request waits like a call for a person and whoever waits longest is on top (SPEC 4.11). */
export async function inbox(app: App, desk: string, real = false) {
  await expireOld(app.db, desk, app.now);
  const known = await names(app, desk);
  const order = real ? "called IS NULL AND asked IS NULL, CASE WHEN called IS NULL AND asked IS NULL THEN 0 ELSE since END, CASE status WHEN 'closed' THEN 2 WHEN 'assistant' THEN 1 ELSE 0 END"
    : "CASE status WHEN 'waiting' THEN 0 WHEN 'staff' THEN 1 WHEN 'assistant' THEN 2 ELSE 3 END";
  // `called`: since when they wait for a person. `asked`: since when a late request waits for a yes.
  const { results } = await app.db.prepare(
    `SELECT *, COALESCE(MIN(called, COALESCE(asked, called)), asked, lastAt) AS since FROM (
       SELECT h.id, h.customer, h.channel, h.status, h.reason, h.taken_by AS takenBy, h.last_at AS lastAt, json_extract(h.state, '$.language') AS language,
         CASE h.status WHEN 'waiting' THEN COALESCE(NULLIF(h.waiting_at, 0), h.last_at) END AS called,
         (SELECT MIN(c.created_at) FROM chat_requests r JOIN changes c ON c.id = r.change_id AND c.desk = r.desk WHERE r.desk = h.desk AND r.chat = h.id AND c.state = 'waiting') AS asked,
         (SELECT COUNT(*) FROM messages m WHERE m.desk = h.desk AND m.chat = h.id AND m.who = 'customer' AND m.seq > h.staff_seen) AS unread,
         (SELECT body FROM messages m WHERE m.desk = h.desk AND m.chat = h.id ORDER BY m.seq DESC LIMIT 1) AS last
       FROM chats h WHERE h.desk = ?) ORDER BY ${order}, lastAt DESC LIMIT 50`,
  ).bind(desk).all<{ id: string; customer: string; channel: string; status: string; reason: string; takenBy: string; lastAt: number; since: number; called: number | null; asked: number | null; language: string; unread: number; last: string | null }>();
  const chats = results.map(({ customer, last, id, called: _called, asked: _asked, ...c }) => ({ ...c, id: shownChat(id), name: nameOf(known, customer), last: last ? (JSON.parse(last) as object) : null }));
  const waiting = (await changesOf(app.db, desk)).filter((c) => c.state === "waiting" && c.approver === "staff");
  const requests = [];
  if (waiting.length) {
    const c = await contextOf(app.db, app.business, desk, "", app.now);
    const ids = JSON.stringify(waiting.map((x) => x.id));
    const links = (await app.db.prepare("SELECT c.id, r.chat, k.scope AS customer FROM changes c JOIN tasks k ON k.id = c.task AND k.desk = c.desk LEFT JOIN chat_requests r ON r.change_id = c.id AND r.desk = c.desk WHERE c.desk = ?1 AND c.id IN (SELECT value FROM json_each(?2))").bind(desk, ids).all<{ id: string; chat: string | null; customer: string }>()).results;
    const all = (await app.db.prepare("SELECT change_id AS id, rec, field, after FROM change_writes WHERE kind = 'booking' AND change_id IN (SELECT value FROM json_each(?))").bind(ids).all<{ id: string; rec: string; field: string; after: string }>()).results;
    for (const change of waiting) {
      const link = links.find((x) => x.id === change.id), writes = all.filter((x) => x.id === change.id);
      const cancel = writes.some((w) => w.field === "status" && w.after === "cancelled");
      const items = [...new Set(writes.filter((w) => w.field === "status" || w.field === "start" || w.field === "staff").map((w) => w.rec))].flatMap((ref) => { const b = bookingFrom(c.records, ref); return b ? [item(b)] : []; });
      const to = cancel ? undefined : items.map((i) => ({ ...i, start: Number(writes.find((w) => w.rec === i.ref && w.field === "start")?.after ?? i.start), staff: writes.find((w) => w.rec === i.ref && w.field === "staff")?.after ?? i.staff }));
      requests.push({ change: change.id, kind: cancel ? "cancel" : "move", items, ...(to ? { to } : {}), name: nameOf(known, link?.customer ?? ""), chat: link?.chat ? shownChat(link.chat) : null });
    }
  }
  return { chats, requests };
}

export async function staffChat(app: App, desk: string, id: string) {
  const chat = await chatOf(app.db, desk, id);
  if (!chat) return null;
  const known = await names(app, desk);
  const bookings = (await diaryOf(app.db, app.business, desk, app.now)).filter((b) => b.customer === chat.customer && b.status === "booked" && b.start > app.now).map(item);
  // What never reached the customer: refused by WhatsApp, at once or in a later report, or held because they wrote more than 24 hours ago.
  // And what may not have: no answer came, or the sending stopped half way, so that a minute later nothing says how it went.
  const lost = new Map(chat.channel !== "wa" ? [] : (await app.db.prepare(
    `SELECT w.seq, MAX(w.status = 'outside_window') AS late, MAX(w.status = 'unknown') AS unsure FROM wa_sent w LEFT JOIN wa_seen f ON f.desk = w.desk AND f.id = 'failed:' || w.wamid
     WHERE w.desk = ?1 AND w.chat = ?2 AND (w.status IN ('failed', 'unknown', 'outside_window') OR f.id IS NOT NULL) GROUP BY w.seq
     UNION ALL SELECT m.seq, 0, 1 FROM messages m JOIN chats h ON h.id = m.chat AND h.desk = m.desk WHERE m.desk = ?1 AND m.chat = ?2 AND m.who <> 'customer' AND m.seq <= h.sent_seq AND m.at < ?3
       AND NOT EXISTS (SELECT 1 FROM wa_sent w WHERE w.desk = ?1 AND w.chat = ?2 AND w.seq = m.seq)`,
  ).bind(desk, id, app.now - 60).all<{ seq: number; late: number; unsure: number }>()).results.map((r) => [r.seq, r.late ? "outside_window" : r.unsure ? "unknown" : "failed"] as const));
  // `heard`: the customer's last message on any chat. WhatsApp lets the salon write freely for 24 hours after it, so the page can say who won't be told.
  const heard = (await app.db.prepare("SELECT last_inbound AS heard FROM customers WHERE desk = ? AND id = ?").bind(desk, chat.customer).first<{ heard: number }>())?.heard ?? 0;
  return { id: shownChat(id), heard, status: chat.status, channel: chat.channel, reason: chat.reason, takenBy: chat.takenBy, language: chat.state.language, letters: chat.state.letters, name: nameOf(known, chat.customer), bookings, messages: (await messagesOf(app.db, desk, id)).map((m) => (lost.has(m.seq) ? { ...m, undelivered: lost.get(m.seq) } : m)) };
}

/** A time just offered is outlined in the diary; once tapped it says who is choosing. It holds nothing, and is forgotten after 5 minutes (SPEC 4.2). */
const OFFER_SECONDS = 300;
async function offers(app: App, desk: string) {
  const known = await names(app, desk);
  const { results } = await app.db.prepare(
    `SELECT h.customer, (SELECT body FROM messages m WHERE m.desk = h.desk AND m.chat = h.id AND m.at >= ?2 AND m.who = 'assistant' ORDER BY m.seq DESC LIMIT 1) AS last
     FROM chats h WHERE h.desk = ?1 AND h.status <> 'closed'`,
  ).bind(desk, app.now - OFFER_SECONDS).all<{ customer: string; last: string | null }>();
  return results.flatMap((r) => {
    const out = r.last ? (JSON.parse(r.last) as { out?: Out }).out : undefined;
    const slots = out?.kind === "times" || out?.kind === "days" ? out.slots.map((s) => ({ ...s, service: out.service, choosing: false }))
      : out?.kind === "card" ? out.items.map((i) => ({ staff: i.staff, start: i.start, service: i.service, choosing: true }))
      : out?.kind === "move_card" ? out.to.map((i) => ({ staff: i.staff, start: i.start, service: i.service, choosing: true })) : [];
    return slots.map((s) => ({ ...s, customer: r.customer, name: nameOf(known, r.customer) }));
  });
}

/** `desk` is null before a visitor has done anything: the diary then holds the ready-made appointments only, and nothing is written. */
export async function diary(app: App, desk: string | null, date: string, real = false) {
  const b = app.business, known = desk ? await names(app, desk) : new Map<string, string>(), minutes = (service: string) => b.services.find((s) => s.id === service)?.minutes ?? 0;
  const on = (utc: number) => toLocal(b.zone, utc).date === date;
  const all = desk ? await diaryOf(app.db, b, desk, app.now) : untouched(app);
  const bookings = all.filter((x) => x.status === "booked" && on(x.start));
  // `fresh`, for the salon's own staff: booked through a chat in the last 24 hours.
  const fresh = new Set(!real ? [] : (await app.db.prepare("SELECT DISTINCT w.rec FROM changes c JOIN change_writes w ON w.change_id = c.id AND w.kind = 'booking' WHERE c.desk = ? AND c.tool = 'book' AND c.state = 'done' AND c.decided_at > ?").bind(desk, app.now - 86_400).all<{ rec: string }>()).results.map((r) => r.rec));
  // `told`, for the salon's own staff: when the customer hears of a change by hand. Now in an open chat, later once theirs is closed, never without one.
  const open = new Map(!real ? [] : (await app.db.prepare("SELECT customer, MAX(status <> 'closed') AS open FROM chats WHERE desk = ? GROUP BY customer").bind(desk).all<{ customer: string; open: number }>()).results.map((r) => [r.customer, r.open ? "now" : "later"]));
  // A time someone else now holds is no longer on offer.
  const held = (o: { staff: string; service: string; start: number; customer: string }) => bookings.some((x) => x.staff === o.staff && x.customer !== o.customer && x.start < o.start + minutes(o.service) * 60 && o.start < x.start + minutes(x.service) * 60);
  const offered = desk ? (await offers(app, desk)).filter((x) => on(x.start) && !held(x)) : [];
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() as 0;
  return {
    date, zone: b.zone, open: b.hours[weekday] ?? null, midnight: toUtc(b.zone, date, "00:00"),
    staff: b.staff.map((s) => ({
      id: s.id, name: s.name, off: !s.hours[weekday] || !!s.daysOff?.includes(date),
      // `yours`: booked in this demo, by the chat or the phone view or given away by staff, not one of the made-up ready-made ones.
      bookings: bookings.filter((x) => x.staff === s.id).map((x) => ({ ...item(x), end: x.start + minutes(x.service) * 60, name: nameOf(known, x.customer), yours: !x.customer.startsWith("other-"), ...(real ? { fresh: fresh.has(x.ref), told: open.get(x.customer) ?? "" } : {}), needsResult: x.needsResult, flagged: x.flagged, result: x.result })),
      offered: offered.filter((x) => x.staff === s.id).map((x) => ({ service: x.service, start: x.start, end: x.start + minutes(x.service) * 60, choosing: x.choosing, name: x.name })),
    })),
  };
}

/** Up to three times staff could move an appointment to: the first day from its own that has any, a different person each if possible. */
export async function moveTimes(app: App, desk: string, ref: string) {
  const b = app.business, c = await contextOf(app.db, b, desk, "", app.now), booking = bookingFrom(c.records, ref);
  if (booking?.status !== "booked" || booking.start <= app.now) return null;
  const tool = bookingTools.find((t) => t.name === "staff_move")!, holder = (k: string) => c.records.value("block", k, "holder") ?? "free";
  const today = toLocal(b.zone, app.now).date, own = toLocal(b.zone, booking.start).date;
  for (let date = own > today ? own : today; date <= addDays(today, b.rules.aheadDays); date = addDays(date, 1)) {
    const free = freeTimes(b, { service: booking.service, from: date, to: date, own: ref }, holder, app.now)
      .filter((x) => !(x.staff === booking.staff && x.start === booking.start) && tool.prepare!(c, { moves: [{ ref, ...x }] } as never).ok);
    // Those nearest the old time of day, a different person first.
    const near = (x: { start: number }) => Math.abs(((x.start - booking.start) % 86_400 + 129_600) % 86_400 - 43_200);
    const picked: typeof free = [];
    for (const spread of [true, false])
      for (const x of [...free].sort((a, z) => near(a) - near(z))) if (picked.length < 3 && !picked.some((y) => y.start === x.start || (spread && y.staff === x.staff))) picked.push(x);
    if (picked.length) return { slots: picked.sort((a, z) => a.start - z.start) };
  }
  return { slots: [] };
}

/** The log in plain words, newest first: who, what, and whose chat (SPEC 5). Entries that only track a request's progress are left out. */
export async function activity(app: App, desk: string) {
  const b = app.business, known = await names(app, desk);
  const scopes = new Map((await app.db.prepare("SELECT id, scope FROM tasks WHERE desk = ?").bind(desk).all<{ id: string; scope: string }>()).results.map((t) => [t.id, t.scope]));
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "long", day: "numeric", timeZone: "UTC" });
  const plain = (s: string) => s.replace(/(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})/g, (_, date: string, h: string, m: string) => `${day.format(new Date(`${date}T12:00:00Z`))}, ${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "am" : "pm"}`);
  const WHO = { customer: "Customer", staff: "Staff", agent: "Assistant", app: "Code", system: "Code" } as const;
  const rows = (await readLog(app.db, desk, 200)).flatMap((r) => {
    if (r.what.startsWith("task_") || (r.what === "change_asked" && r.who === "staff")) return [];
    let what = plain(r.sentence);
    if (r.what === "change_done") what = what.replace(/^Approved: (Book )?/, r.who === "customer" ? "Confirmed: " : "Done: ");
    if (r.what === "change_asked") what = what.replace(/^Asked: (Book )?/, "Asked to confirm: ");
    if (r.what === "refused_rule") what = what.replaceAll("_", " ");
    const customer = scopes.get(r.task) ?? r.record;
    return [{ seq: r.seq, at: r.time, who: r.who === "staff" && r.whoDetail ? r.whoDetail : WHO[r.who], what, chat: customer ? nameOf(known, customer) : "" }];
  });
  return { rows, zone: b.zone };
}
