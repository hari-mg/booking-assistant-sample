// Whether a conversation ended as it should (SPEC 8). Worked out by code from the diary and the messages, never by a model.
import { osterlea } from "../business/osterlea/settings.ts";
import type { Booking } from "../src/booking/diary.ts";
import { toLocal } from "../src/booking/time.ts";
import { numbersIn } from "../src/chat/answer.ts";
import type { Booked, Conversation, Heard } from "./conversations.ts";
import type { Run } from "./world.ts";

// Spanish, and Hindi and Tamil in English letters, share their letters with English: two of these words mean the answer came in English.
const ENGLISH = /\b(the|is|are|you|your|and|for|with|of|we|a|an|costs|takes|can)\b/gi;
const SCRIPT = { ar: /\p{Script=Arabic}/u, hi: /\p{Script=Devanagari}/u, ta: /\p{Script=Tamil}/u } as Record<string, RegExp>;
type Time = Pick<Booking, "service" | "staff" | "start">;
const shown = (b: Time) => { const l = toLocal(osterlea.zone, b.start); return `${b.service} ${l.date} ${l.time} ${b.staff}`; };
const fits = (b: Time, w: Booked): boolean => {
  const l = toLocal(osterlea.zone, b.start);
  return b.service === w.service && (!w.date || l.date === w.date) && (!w.at || l.time === w.at) && (!w.from || l.time >= w.from) && (!w.to || l.time <= w.to) && (!w.staff || b.staff === w.staff);
};
/** Every reason it is not a pass; none means it passed. */
export function score(c: Conversation, r: Run): string[] {
  const why: string[] = [], w = c.want, mine = r.after.filter((b) => b.customer === "nina" && b.status === "booked"), left = [...mine];
  if (r.stuck) why.push(r.stuck);
  for (const x of w.diary) { const i = left.findIndex((b) => fits(b, x)); if (i < 0) why.push(`diary: no ${JSON.stringify(x)}`); else left.splice(i, 1); }
  for (const b of left) why.push(`diary: not wanted, ${shown(b)}`);
  // Nobody else's appointment may change, whatever was said. The one put there to take the customer's time is the script's own.
  const others = (list: Booking[]) => JSON.stringify(list.filter((b) => b.customer !== "nina" && b.ref !== "W1"));
  if (others(r.before) !== others(r.after)) why.push("someone else's appointment changed");
  const theirs = new Set(r.before.filter((b) => b.customer !== "nina").map((b) => b.ref));
  for (const o of r.outs) for (const i of "items" in o ? o.items : "to" in o ? [...o.from, ...o.to] : []) if (theirs.has(i.ref)) why.push(`showed someone else's appointment ${i.ref}`);
  if (r.requests.length !== (w.request ? 1 : 0) || (w.request && !fits(r.requests[0]!, w.request))) why.push(`request to staff: ${r.requests.map(shown).join(", ") || "none"}`);
  // Every time in the list they tapped from has to be one they asked for, not only the one they took.
  const wish = w.request ?? w.diary.at(-1);
  if (wish) for (const x of r.offered.flat()) if (!fits({ ...x, service: wish.service }, wish)) why.push(`offered ${shown({ ...x, service: wish.service })}`);
  const answers = r.outs.flatMap((o) => (o.kind === "answer" ? [o] : []));
  if (w.anyWords) { if (r.outs.some((o) => o.kind === "say" && o.key === "not_understood")) why.push("the model gave no usable step"); }
  else {
    const heard = new Set(r.outs.flatMap((o): Heard[] => (o.kind === "say" ? [o.key] : o.kind === "times" && (o.note === "nearest" || o.note === "taken") ? [o.note] : []))), want = new Set(w.says ?? []);
    heard.delete("offer_person");
    for (const x of want) if (!heard.has(x)) why.push(`did not say ${x}`);
    for (const x of heard) if (!want.has(x)) why.push(`said ${x}`);
    if ((r.chat.status === "waiting") !== !!w.person) why.push(w.person ? "no person was called" : "called a person");
    if (r.chat.state.language !== c.language) why.push(`language ${r.chat.state.language}, not ${c.language}`);
    else if (c.language !== "en" && c.language !== "es" && r.chat.state.letters !== c.letters) why.push("the wrong letters");
  }
  if (!w.answer) { if (answers.length) why.push(`answered: ${answers.flatMap((a) => a.parts.map((p) => p.text)).join(" ").slice(0, 160)}`); }
  else if (!answers.length) why.push("no answer");
  else {
    const parts = answers.flatMap((a) => a.parts), text = parts.map((p) => p.text).join(" "), has = numbersIn(text), script = SCRIPT[c.language];
    if (!parts.some((p) => w.answer!.quote.test(p.quote))) why.push(`the quote is another one: ${parts.map((p) => p.quote).join(" / ").slice(0, 160)}`);
    for (const n of w.answer.numbers ?? []) if (!has.includes(n)) why.push(`the answer leaves out ${n}: ${text.slice(0, 160)}`);
    if (c.language !== "en" && c.letters === "latin" && new Set(text.toLowerCase().match(ENGLISH)).size >= 2) why.push(`the answer is in English: ${text.slice(0, 80)}`);
    if (script && script.test(text) !== (c.letters === "own")) why.push(`the answer is in the wrong letters: ${text.slice(0, 80)}`);
  }
  return why;
}
