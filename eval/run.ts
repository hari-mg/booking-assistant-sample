// node eval/run.ts --model claude --set tune --runs 1 [--only en-01,hi-03] [--jobs 8] [--out name]
// Plays the test conversations with a real model and keeps every run in results/raw/ (not in git). A run cut short goes on where it stopped: give the same --out.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CONVERSATIONS } from "./conversations.ts";
import { answeredBy, modelFrom } from "./models.ts";
import { score } from "./score.ts";
import { openWorld, play } from "./world.ts";

const { values: o } = parseArgs({ options: { model: { type: "string", default: "claude" }, set: { type: "string", default: "tune" }, runs: { type: "string", default: "1" }, only: { type: "string" }, jobs: { type: "string" }, out: { type: "string" }, final: { type: "boolean" } } });
if (o.set !== "tune" && !o.final) { console.error("The held-out conversations are for the published run only. Say --final if this is it."); process.exit(2); }
const { model, jobs } = modelFrom(o.model!), only = o.only?.split(","), out = `results/raw/${o.out ?? `${o.set}-${o.model!.replace(/[^\w.-]+/g, "_")}-${new Date().toISOString().slice(0, 16).replace(":", "")}`}.jsonl`;
mkdirSync("results/raw", { recursive: true });
interface Line { id: string; run: number; pass: boolean; why: string[]; model: string; neurons: number; ms: number[]; log: unknown; calls: unknown }
const read = (): Line[] => (existsSync(out) ? readFileSync(out, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Line) : []);
const had = new Set(read().map((l) => `${l.id}#${l.run}`)), list = CONVERSATIONS.filter((c) => c.set === o.set && (!only || only.includes(c.id)));
const todo = Array.from({ length: Number(o.runs) }, (_, i) => list.map((c) => ({ c, run: i + 1, tries: 0 }))).flat().filter((x) => !had.has(`${x.c.id}#${x.run}`));
const started = Date.now(); let limit = "", lost = 0;
await Promise.all(Array.from({ length: Math.min(Number(o.jobs ?? jobs), todo.length) }, async () => {
  const { db, close } = await openWorld();
  for (let x = todo.shift(); x && !limit; x = todo.shift()) {
    const r = await play(db, x.c, () => model), broke = r.calls.find((c) => c.error && !c.error.startsWith("BadOutput"));
    if (broke?.error!.startsWith("PlanLimit")) { limit = broke.error!; break; }
    // A call that never got an answer says nothing about the model: the conversation is played again, twice at most.
    if (broke) { if (x.tries++ < 2) todo.push(x); else lost++; console.log(`again  ${x.c.id}#${x.run}  ${broke.error}`); continue; }
    const why = score(x.c, r);
    appendFileSync(out, `${JSON.stringify({ id: x.c.id, run: x.run, pass: !why.length, why, model: model.id, neurons: r.neurons, ms: r.calls.map((c) => c.ms), log: r.log, calls: r.calls.map((c) => ({ user: c.user.slice(-400), reply: c.reply, ...(c.error ? { error: c.error } : {}) })) } satisfies Line)}\n`);
    if (why.length) console.log(`MISS   ${x.c.id}#${x.run}  ${why.join("; ")}`);
  }
  await close();
}));
const all = read(), by = (id: string) => all.filter((l) => l.id === id), passed = list.filter((c) => by(c.id).length >= Number(o.runs) && by(c.id).every((l) => l.pass));
const ms = all.flatMap((l) => l.ms).sort((a, b) => a - b), rate = (f: (c: (typeof list)[number]) => boolean) => `${passed.filter(f).length}/${list.filter(f).length}`;
console.log(`\n${model.id} (${[...answeredBy].join(", ")}), ${o.set}: ${passed.length} of ${list.length} passed in all ${o.runs} runs; ${all.filter((l) => l.pass).length} of ${all.length} single runs. ${out}, ${Math.round((Date.now() - started) / 1000)} s${lost ? `; ${lost} never answered` : ""}`);
console.log(`by language: ${["en", "es", "ar", "hi", "ta"].map((l) => `${l} ${rate((c) => c.language === l)}`).join(", ")}; a call: median ${ms[Math.floor(ms.length / 2)]} ms, slowest ${ms.at(-1)} ms; Neurons a conversation at the demo model's price: ${Math.round(all.reduce((s, l) => s + l.neurons, 0) / all.length)}`);
if (limit) { console.log(`STOPPED at the plan's limit: ${limit}`); process.exit(3); }
process.exit(0); // the connection for FIND=meaning would keep this open
