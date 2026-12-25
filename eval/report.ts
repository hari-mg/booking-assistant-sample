// node eval/report.ts            writes the figures the test report page shows, src/screens/js/scores.js
// node eval/report.ts --save gemma tune-gemma-1 held-gemma-3 "model, in words" <commit>   first keeps those raw runs as results/scored-gemma.json
// Nothing on the page is typed by hand: the scores come from results/scored-*.json, the three guarantees from running their tests now.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONVERSATIONS } from "./conversations.ts";
import { countHeld, guaranteeOf, missesOf, type Scored } from "./counts.ts";

const lines = (f: string) => readFileSync(`results/raw/${f}.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, any>).sort((a, b) => a.id.localeCompare(b.id) || a.run - b.run);
const short = (l: Record<string, any>) => ({ id: l.id, run: l.run, pass: l.pass, why: l.why, answers: l.log.flatMap((s: any) => s.out).filter((m: any) => m.kind === "answer").flatMap((m: any) => m.parts) });
const [flag, name, tune, held, model, code] = process.argv.slice(2);
if (flag === "--save") {
  const rows = lines(held!), want = CONVERSATIONS.filter((c) => c.set === "held").length * 3;
  if (rows.length !== want) throw new Error(`${held} has ${rows.length} runs, not ${want}`);
  writeFileSync(`results/scored-${name}.json`, JSON.stringify({ model, date: new Date().toLocaleDateString("en-CA"), code, tune: lines(tune!).map(short), held: rows.map(short) }, null, 1));
}
const load = (n: string) => JSON.parse(readFileSync(`results/scored-${n}.json`, "utf8")) as Scored;
const claude = load("claude"), demo = load("gemma");

const out = join(mkdtempSync(join(tmpdir(), "booking-report-")), "tests.json");
try { execFileSync("npx", ["--no-install", "vitest", "run", "test/worker/double-booking.test.ts", "test/worker/booking.test.ts", "test/worker/chat.test.ts", "test/worker/whatsapp.test.ts", "--reporter=json", `--outputFile=${out}`], { stdio: "ignore" }); } catch { /* a failing test is counted below */ }
const tests = (JSON.parse(readFileSync(out, "utf8")).testResults as { assertionResults: { title: string; fullName: string; status: string }[] }[]).flatMap((f) => f.assertionResults);
const guarantees = guaranteeOf(tests);

const c = countHeld(claude), d = countHeld(demo);
const data = { date: claude.date, claude: { ...c, missed: missesOf(c.missed) }, demo: { ...d, missed: missesOf(d.missed) }, guarantees };
writeFileSync("src/screens/js/scores.js", `// Written by eval/report.ts from results/scored-claude.json, results/scored-gemma.json and the guarantee tests. Don't edit by hand.\nexport const SCORES = ${JSON.stringify(data, null, 1)};\n`);
console.log(JSON.stringify(data, null, 1));
if (guarantees.some((g) => g.passed !== g.of)) { console.error("A guarantee did not hold: nothing ships."); process.exit(1); }
