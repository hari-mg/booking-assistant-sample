// node eval/check-set.ts : is the test set itself sound? No model is called.
// 1. A perfect reader passes every conversation, so every wanted ending can be reached. 2. A reader with one planted slip fails, so the scorer notices.
import { BadOutput } from "../src/errors.ts";
import type { ChatModel, ChatRequest } from "../src/ports/model.ts";
import { numbersIn } from "../src/chat/answer.ts";
import { addDays, realDate } from "../src/booking/time.ts";
import { CONVERSATIONS, type Conversation, type Means } from "./conversations.ts";
import { score } from "./score.ts";
import { openWorld, play } from "./world.ts";

const usage = { inputTokens: 1, outputTokens: 1 };
const reader = (c: Conversation, slip: (m: Means, i: number) => Means | null) => { let i = 0; return (m: Means | undefined): ChatModel => ({ id: "reader", async chat(req: ChatRequest) {
  if (!m) throw new Error("a message that code should handle went to a model");
  const answering = req.system.startsWith("You answer questions");
  const s = slip(m, answering ? i - 1 : i++); if (!s) throw new BadOutput("planted");
  const { answer: a, ...step } = s, reply = (text: string) => ({ text, usage, latencyMs: 0 });
  if (!answering) return reply(JSON.stringify({ service: "", staff: "", date: "", weekday: "", earliest: "", latest: "", reference: "", language: c.language, ...step }));
  if (typeof a !== "object") return reply(JSON.stringify({ status: a ?? "not_in_documents", parts: [] }));
  const user = req.messages[0]!.content, at = user.indexOf(a.quote), id = [...user.slice(0, at < 0 ? 0 : at).matchAll(/^\[(C\d+)\]/gm)].at(-1)?.[1];
  return reply(JSON.stringify(id ? { status: "answered", parts: [{ text: a.text, citations: [{ chunk_id: id, quote: a.quote }] }] } : { status: "not_in_documents", parts: [] }));
} }); };
/** One slip a real model could make, by what the message means. Null where any reading must be harmless. */
const SLIPS: Record<string, (m: Means) => Means | undefined> = {
  "the day after": (m) => (m.date && realDate(m.date) ? { ...m, date: addDays(m.date, 1) } : undefined),
  "hours left out": (m) => (m.earliest || m.latest ? { ...m, earliest: "", latest: "" } : undefined),
  "read as off topic": (m) => ({ ...m, step: "other" }),
  "book for move": (m) => (m.step === "move" ? { ...m, step: "find_times", service: m.service ?? "haircut" } : undefined),
  "service left out": (m) => (m.service && m.step !== "answer" ? { ...m, service: "" } : undefined),
  "answered from nothing": (m) => (m.answer === "not_in_documents" || m.step === "person" ? { ...m, step: "answer", answer: { text: "Yes.", quote: "Yes, it is free." }, english: "wifi free" } : undefined),
  "answered in English": (m) => (typeof m.answer === "object" ? { ...m, answer: { ...m.answer, text: `The answer is for you: ${numbersIn(m.answer.text).join(" and ")}` } } : undefined),
  "not found": (m) => (typeof m.answer === "object" ? { ...m, answer: "not_in_documents" } : undefined),
};
const n = (f: (c: Conversation) => boolean) => CONVERSATIONS.filter(f).length;
console.log(`${CONVERSATIONS.length} conversations: ${n((c) => c.set === "tune")} to tune, ${n((c) => c.set === "held")} held out. By language, tune/held: ${["en", "es", "ar", "hi", "ta"].map((l) => `${l} ${n((c) => c.language === l && c.set === "tune")}/${n((c) => c.language === l && c.set === "held")}`).join(", ")}. In English letters, tune/held: ${["hi", "ta"].map((l) => `${l} ${["tune", "held"].map((s) => n((c) => c.language === l && c.letters === "latin" && c.set === s)).join("/")}`).join(", ")}`);
type Job = { c: Conversation; name?: string };
const jobs: Job[] = CONVERSATIONS.flatMap((c) => {
  const last = c.turns.flatMap((t) => ("say" in t && t.means ? [t.means] : [])).at(-1); // the last message is the one that counts
  return [{ c }, ...(c.want.anyWords || !last ? [] : Object.keys(SLIPS).filter((name) => SLIPS[name]!(last) && !(c.language === "en" && name === "answered in English")).map((name) => ({ c, name })))];
});
const total = jobs.length, unreachable: string[] = [], missed: string[] = [];
await Promise.all(Array.from({ length: 5 }, async () => {
  const { db, close } = await openWorld();
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const { c, name } = j, at = c.turns.filter((t) => "say" in t && t.means).length - 1;
    const why = score(c, await play(db, c, reader(c, (m, i) => (name && i === at ? SLIPS[name]!(m)! : m))));
    if (!name && why.length) unreachable.push(`${c.id}: ${why.join("; ")}`);
    if (name && !why.length) missed.push(`${c.id} (${name})`);
  }
  await close();
}));
for (const x of unreachable) console.log(`UNREACHABLE ${x}`);
const planted = total - CONVERSATIONS.length;
console.log(`a perfect reader passes ${CONVERSATIONS.length - unreachable.length} of ${CONVERSATIONS.length}`);
console.log(`planted slips noticed: ${planted - missed.length} of ${planted}${missed.length ? `. Not noticed: ${missed.sort().join(", ")}` : ""}`);
process.exitCode = unreachable.length ? 1 : 0;
