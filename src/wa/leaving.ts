// "Delete my data" on WhatsApp (SPEC 4.12). Code reads the words, never the model. One question, and then everything of that customer goes at once.
// The button carries its own proof: until when it counts and exactly which appointments its question named. So nothing about it is stored.
import { bookingFrom, contextOf } from "../booking/diary.ts";
import { toLocal } from "../booking/time.ts";
import { openChat, type Deps } from "../chat/engine.ts";
import { addMessage, chatOf, openChatOf, saveState, type Body, type Chat } from "../chat/store.ts";
import type { Input, Item, Out } from "../chat/types.ts";
import { answers, asksToDelete } from "../chat/words.ts";
import type { App } from "../context.ts";
import { erase } from "../desks.ts";
import { coded, dayUtc, take } from "../shared/limits.ts";
import { phrasesFor, SETS, setFor, type SetName } from "../words/phrases.ts";
import { goodbye, type Payload } from "./render.ts";
import { flush, sendLast } from "./send.ts";

const MINUTES = 15; // as long as a card counts
const ASKS = 20;    // a day for one sender: each answer costs the client money, and nobody needs more

/** Whether anything is held about a customer (?2) of a desk (?1). */
export const HELD = "(EXISTS (SELECT 1 FROM customers WHERE desk = ?1 AND id = ?2) OR EXISTS (SELECT 1 FROM chats WHERE desk = ?1 AND customer = ?2) OR EXISTS (SELECT 1 FROM tasks WHERE desk = ?1 AND scope = ?2))";

/** `wrote`: when it was written. `code`: made from the customer's id. `met`: notes who wrote and when, so a question can be sent; false when they are gone. `counter`: whose daily count of questions this is. */
interface Asking { app: App; d: Deps; desk: string; customer: string; address: string; input: Input; wrote: number; code: string; met(again: boolean): Promise<boolean>; counter: string }

/** What is held about someone: whether anything is, how many of their changes were done, and what they have coming. The count is read first, so a change made in between is noticed. */
async function heldOf({ app, desk, customer, code, wrote }: Asking): Promise<{ known: boolean; late: boolean; changes: number; coming: Item[] }> {
  const r = await app.db.prepare(
    `SELECT ${HELD} AS known, EXISTS (SELECT 1 FROM wa_seen WHERE desk = ?1 AND id = 'left:' || ?3 AND at >= ?4) AS late,
       (SELECT COUNT(*) FROM changes c JOIN tasks t ON t.id = c.task WHERE t.desk = ?1 AND t.scope = ?2 AND c.state = 'done') AS changes`,
  ).bind(desk, customer, code, wrote).first<{ known: number; late: number; changes: number }>();
  if (!r?.known || r.late) return { known: !!r?.known, late: !!r?.late, changes: 0, coming: [] };
  const c = await contextOf(app.db, app.business, desk, customer, app.now);
  // One that has begun and is not over goes too, so it is named too.
  const ends = (b: { service: string; start: number }) => b.start + (app.business.services.find((s) => s.id === b.service)?.minutes ?? 0) * 60;
  const coming = c.refs.flatMap((ref) => { const b = bookingFrom(c.records, ref); return b && b.customer === customer && b.status === "booked" && ends(b) > app.now ? [{ ref, service: b.service, staff: b.staff, start: b.start }] : []; });
  return { known: true, late: false, changes: r.changes, coming: coming.sort((a, z) => a.start - z.start) };
}

const proof = ({ app, desk, customer }: Asking, until: number, coming: Item[]) => coded(JSON.stringify(["erase", desk, customer, until, coming.map((i) => [i.ref, i.staff, i.start])]), app.cfg.visitorSecret);
/** The set travels too: once everything is gone, nothing else says which language to answer in. */
const setOf = (code: string): SetName | undefined => SETS.find((s) => s === code || s === code.split(".")[1]);
async function counts(a: Asking, code: string, coming: Item[]): Promise<boolean> {
  const [until = "", , mac] = code.split(".");
  return Number(until) > a.app.now && mac === (await proof(a, Number(until), coming));
}

/** The newest of the question and its "Nothing was deleted.": after that answer the question's button no longer counts. */
async function open(a: Asking, chat: Chat | null): Promise<boolean> {
  if (!chat) return false;
  const r = await a.app.db.prepare("SELECT json_extract(body, '$.out.kind') AS kind FROM messages WHERE desk = ? AND chat = ? AND who = 'assistant' AND (json_extract(body, '$.out.kind') = 'leave' OR json_extract(body, '$.out.key') = 'data_kept') ORDER BY seq DESC LIMIT 1").bind(a.desk, chat.id).first<{ kind: string }>();
  return r?.kind === "leave";
}

/** Null when the message is about something else. `sent`: what went out and was not kept. */
export async function aboutLeaving(a: Asking): Promise<{ sent?: Payload[] } | null> {
  const { app, desk, customer, input } = a;
  let wants: "ask" | "erase" | "keep", code = "", set: SetName | null = null, chat: Chat | null | undefined;
  if (input.kind === "tap" && (input.action === "erase" || input.action === "keep_data")) {
    wants = input.action === "erase" ? "erase" : "keep";
    code = input.value ?? "";
  } else if (input.kind === "text") {
    const said = answers(input.text);
    if (said) { // the button's words, or a yes, count only right after the question, once it had arrived
      chat = await openChatOf(app.db, desk, customer, "wa");
      const last = chat && (await app.db.prepare("SELECT seq, body FROM messages WHERE desk = ? AND chat = ? ORDER BY seq DESC LIMIT 1").bind(desk, chat.id).first<{ seq: number; body: string }>());
      const out = last ? (JSON.parse(last.body) as Body).out : undefined;
      if (out?.kind !== "leave") return null;
      const arrived = await a.d.had!(chat!.id, last!.seq);
      wants = said === "keep" ? "keep" : arrived ? "erase" : "ask";
      code = out.code;
    } else {
      set = asksToDelete(input.text);
      if (!set) return null;
      wants = "ask";
    }
  } else return null;

  const held = await heldOf(a), bye = async (s: SetName, canceled: number) => { const sent = goodbye(phrasesFor(s), canceled); await sendLast(app, desk, a.address, sent); return { sent }; };
  const mayAnswer = () => take(app.db, { period: dayUtc(app.now), who: a.counter, what: "leaving", amount: 1, max: ASKS });
  if (held.late) return {}; // written before the deletion and brought late: they have had their answer, and what they did since is not touched
  // Nothing is held: that is said, and nothing is kept now either.
  if (!held.known) return (await mayAnswer()) ? bye(set ?? setOf(code) ?? "en", 0) : {};
  chat ??= await openChatOf(app.db, desk, customer, "wa");

  if (wants === "erase" && (await open(a, chat)) && (await counts(a, code, held.coming))) {
    const spoken = chat!.state, at = (i: Item) => { const l = toLocal(app.business.zone, i.start); return `${l.date} ${l.time} with ${app.business.staff.find((s) => s.id === i.staff)?.name ?? i.staff}`; };
    const free = held.coming.length ? `. ${held.coming.map(at).join(" and ")} ${held.coming.length > 1 ? "are" : "is"} free again` : "";
    if (await erase(app.db, desk, customer, held.changes, `Deleted their data${free}`, app.now, { code: a.code, at: app.clock() })) return bye(setFor(spoken.language, spoken.letters), held.coming.length);
    const now = await heldOf(a);
    if (!now.known) return bye(setFor(spoken.language, spoken.letters), 0); // the same button, pressed twice at once
    held.coming = now.coming; // something was booked or changed in this very moment: ask again, with it named
  }

  if (!(await mayAnswer())) { console.warn("WhatsApp: too many questions about deleting data in a day"); return {}; }
  if (!(await a.met(true))) return bye(set ?? setOf(code) ?? "en", 0); // deleted by another press since we looked
  chat = (chat && (await chatOf(app.db, desk, chat.id))) ?? (await chatOf(app.db, desk, (await openChat(a.d, { desk, customer, channel: "wa", quiet: true }, app.now)).chat));
  if (!chat) return {};
  // Asked in another language than English, it is answered in that one. "Delete my data" is what the privacy page says to write, so it changes nothing.
  if (set && (set !== "en" || !chat.state.languageSet)) Object.assign(chat.state, { language: set.slice(0, 2), letters: set.endsWith("-latin") ? "latin" : "own", languageSet: true });
  const spoken = setFor(chat.state.language, chat.state.letters), until = app.now + MINUTES * 60;
  const out: Out = wants === "keep" ? { kind: "say", key: "data_kept" } : { kind: "leave", code: `${until}.${spoken}.${await proof(a, until, held.coming)}`, items: held.coming };
  const body: Body = input.kind === "text" ? { text: input.text.slice(0, app.cfg.chars) } : { input };
  await app.db.batch([addMessage(app.db, desk, chat.id, "customer", body, app.now), addMessage(app.db, desk, chat.id, "assistant", { out }, app.now), saveState(app.db, chat, app.now)]);
  await flush(app, desk);
  return {};
}
