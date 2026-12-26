// What staff do with chats (SPEC 4.5): take over, reply, hand back, close, and the diary presses whose result the customer is told.
import { bookingFrom, contextOf, type Booking, type Ctx } from "../booking/diary.ts";
import { answer, byHand, NOBODY } from "../channels/staff.ts";
import type { Pressed } from "../channels/press.ts";
import { numbersIn } from "./answer.ts";
import { dayUtc, take } from "../shared/limits.ts";
import { deliver, SHARED, type Deps } from "./engine.ts";
import { ask, ESTIMATE } from "./model.ts";
import { addMessage, chatOf, openChatOf } from "./store.ts";
import type { Item, Out, Status } from "./types.ts";

async function move(d: Deps, at: { desk: string; chat: string }, from: Status[], to: Status, out: Out | null, now: number): Promise<boolean> {
  const moved = await d.db.prepare(`UPDATE chats SET status = ?3, last_at = ?4, taken_by = CASE ?3 WHEN 'staff' THEN ?5 WHEN 'assistant' THEN '' ELSE taken_by END WHERE id = ?1 AND desk = ?2 AND status IN (${from.map((s) => `'${s}'`).join()})`).bind(at.chat, at.desk, to, now, d.staff ?? "").run();
  if (!moved.meta.changes) return false;
  if (out) await addMessage(d.db, at.desk, at.chat, "assistant", { out }, now).run();
  await noted(d, at, DID[to], now).run();
  return true;
}
const DID: Record<Status, string> = { staff: "Took over the chat", assistant: "Returned the chat to the assistant", closed: "Closed the chat", waiting: "" };
/** A line in the log about a chat, under its customer. */
const noted = (d: Deps, at: { desk: string; chat: string }, sentence: string, now: number): D1PreparedStatement =>
  d.db.prepare("INSERT INTO log (desk, time_utc, task, who, who_detail, what, sentence, record, detail) SELECT ?1, ?3, '', 'staff', ?5, 'chat', ?4, customer, '{}' FROM chats WHERE id = ?2 AND desk = ?1").bind(at.desk, at.chat, now, sentence, d.staff ?? NOBODY);
// Each press says where it may start from, so of two staff pressing the same one, the first wins and the second is told (SPEC 10, F).
export const takeOver = (d: Deps, at: { desk: string; chat: string }, now: number) => move(d, at, ["assistant", "waiting"], "staff", null, now);
export const giveBack = (d: Deps, at: { desk: string; chat: string }, now: number) => move(d, at, ["waiting", "staff"], "assistant", { kind: "say", key: "back" }, now);
export const closeChat = (d: Deps, at: { desk: string; chat: string }, now: number) => move(d, at, ["assistant", "waiting", "staff"], "closed", { kind: "say", key: "closed" }, now);

async function mayTranslate(d: Deps, desk: string, now: number): Promise<boolean> {
  const one = (who: string, max: number) => take(d.db, { period: dayUtc(now), who, what: "translations", amount: 1, max });
  const max = d.limits.translations;
  if (max === undefined) return true;
  return (await one(d.visitor ?? desk, max)) && (!d.address || (await one(d.address, max * SHARED)));
}
export type Replied = { sent: true } | { sent: false; warning: "numbers"; translated: string } | { sent: false; warning: "not_with_staff" };
/** Staff write English. The customer gets it in their language; a number that changed on the way is shown to staff before anything is sent. */
export async function reply(d: Deps, r: { desk: string; chat: string; text: string; anyway?: string; id?: string }, now: number): Promise<Replied> {
  const chat = await chatOf(d.db, r.desk, r.chat);
  if (!chat || chat.status !== "staff") return { sent: false, warning: "not_with_staff" };
  const { language, letters } = chat.state;
  let text = r.anyway ?? r.text, translated = true; // `anyway`: the translation staff were shown and chose to send, word for word
  // Each translation costs the day's model budget, so a visitor gets only so many; past that the reply goes as typed, and says so.
  if (r.anyway === undefined && language !== "en" && !(await mayTranslate(d, r.desk, now))) translated = false;
  else if (r.anyway === undefined && language !== "en") {
    const script = letters === "latin" && (language === "hi" || language === "ta") ? ", written in English letters" : "";
    const names = { es: "Spanish", ar: "Arabic", hi: "Hindi", ta: "Tamil" };
    const t = await ask(d, ESTIMATE.translate, { system: `Translate the staff member's reply into ${names[language]}${script}, in neutral wording about the customer's gender. Keep every number as it is. Reply with the translation only.`, messages: [{ role: "user", content: r.text }], maxOutputTokens: 400 }, now);
    if (t && t !== "failed") {
      text = t.text.trim();
      if (numbersIn(text).sort().join() !== numbersIn(r.text).sort().join()) return { sent: false, warning: "numbers", translated: text };
    } else translated = false; // the reply still goes, as typed, and says so
  }
  if ((await chatOf(d.db, r.desk, r.chat))?.status !== "staff") return { sent: false, warning: "not_with_staff" }; // closed while translating
  await d.db.batch([
    addMessage(d.db, r.desk, r.chat, "staff", { text, english: r.text, ...(d.staff ? { by: d.staff } : {}), ...(r.id ? { id: r.id } : {}) }, now),
    ...(translated ? [] : [addMessage(d.db, r.desk, r.chat, "assistant", { out: { kind: "say", key: "not_translated" } }, now)]),
    d.db.prepare("UPDATE chats SET last_at = ?3 WHERE id = ?1 AND desk = ?2").bind(r.chat, r.desk, now),
    noted(d, r, "Replied", now),
  ]);
  return { sent: true };
}

// ---------------------------------------------------------------- the diary

const bookingsIn = (c: Ctx): Booking[] => c.refs.map((x) => bookingFrom(c.records, x)).filter((x) => x !== null);
const diary = async (d: Deps, desk: string, now: number): Promise<Booking[]> => bookingsIn(await contextOf(d.db, d.business, desk, "", now));
const item = (b: Booking): Item => ({ ref: b.ref, service: b.service, staff: b.staff, start: b.start });
/** Tells each customer what a staff press changed about their appointments, in their open chat. */
async function tell(d: Deps, desk: string, before: Booking[], now: number): Promise<void> {
  const after = await diary(d, desk, now), was = new Map(before.map((b) => [b.ref, b]));
  const changed = after.filter((b) => { const o = was.get(b.ref); return o && (o.status !== b.status || o.start !== b.start || o.staff !== b.staff); });
  for (const customer of new Set(changed.map((b) => b.customer))) {
    const chat = await openChatOf(d.db, desk, customer);
    // No open chat: kept for their next one, if they ever had one (the ready-made customers never did).
    if (!chat && !(await d.db.prepare("SELECT 1 FROM chats WHERE desk = ? AND customer = ? LIMIT 1").bind(desk, customer).first())) continue;
    const theirs = changed.filter((b) => b.customer === customer);
    for (const status of ["cancelled", "booked"] as const) {
      const items = theirs.filter((b) => b.status === status).map(item);
      const what = status === "cancelled" ? "cancelled_by_staff" : "moved_by_staff";
      if (!items.length) continue;
      const out: Out = { kind: "done", what, items };
      await (chat ? addMessage(d.db, desk, chat.id, "assistant", { out }, now) : d.db.prepare("INSERT INTO chat_notices (desk, customer, out) SELECT ?1, ?2, ?3 WHERE ?2 NOT LIKE 'wa:%' OR EXISTS (SELECT 1 FROM tasks WHERE desk = ?1 AND scope = ?2)").bind(desk, customer, JSON.stringify(out))).run();
    }
  }
}

type Told = Pressed & { more?: true };
/** Staff agree or decline a late request. The customer is told in the chat that asked. */
export async function answerRequest(d: Deps, r: { desk: string; changeId: string; agree: boolean }, now: number): Promise<Told> {
  const out = await answer(d.db, d.business, { ...r, by: d.staff }, now);
  return { ...out, ...(await told(d, r.desk, now)) };
}
/** Telling customers comes after the change is saved, so a failure here is no failure of the press. `more`: some are still to be told, in a request of its own. */
async function told(d: Deps, desk: string, now: number): Promise<{ more?: true }> {
  try { await deliver(d, desk, now); return {}; } catch (e) { console.error("customers still to be told", String(e).slice(0, 200)); return { more: true }; }
}

/** A change by hand in the staff diary. */
export async function staffChange(d: Deps, r: { desk: string; tool: string; args: unknown }, now: number): Promise<Told> {
  const c = await contextOf(d.db, d.business, r.desk, "", now), before = bookingsIn(c);
  const out = await byHand(d.db, d.business, { ...r, by: d.staff }, now, c);
  if (out.ok) await tell(d, r.desk, before, now);
  return { ...out, ...(await told(d, r.desk, now)) }; // a waiting request may have gone out of date
}
