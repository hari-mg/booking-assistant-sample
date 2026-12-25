// node eval/site-report.ts : writes docs/release/release-report.json, the test results in a shape a case study page can read, from the same saved runs and sums as the Test report page (eval/report.ts).
// It stops when its numbers differ from that page, so the two can never say different things.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { CONVERSATIONS } from "./conversations.ts";
import { countHeld, missesOf, type Scored } from "./counts.ts";
// @ts-expect-error plain script for the browser, no types
import { SCORES } from "../src/screens/js/scores.js";

/** The two misses whose cause was in our code and is fixed. The score is from before the fix (docs/case-study.md). */
const FIXED = ["ar-06", "ta-05"];
const LANGUAGES: Record<string, string> = { en: "English", es: "Spanish", ar: "Arabic", hi: "Hindi", ta: "Tamil" };
const RUNS = [
  { role: "working", file: "claude", model: "Claude Sonnet 5.6", location: "Claude Code, on the author's computer", shown: SCORES.claude },
  { role: "demo", file: "gemma", model: "Gemma 4 26B", location: "A local copy, on the author's computer. The live demo runs the same model on Cloudflare", shown: SCORES.demo },
] as const;

export function siteReport() {
  const runs = RUNS.map((r) => {
    const s = JSON.parse(readFileSync(`results/scored-${r.file}.json`, "utf8")) as Scored, c = countHeld(s);
    const said = { ...c, missed: missesOf(c.missed) };
    if (JSON.stringify(said) !== JSON.stringify(r.shown)) throw new Error(`${r.model}: the saved runs and the Test report page differ. Run eval/report.ts first`);
    const misses = c.missed.map((id, i) => {
      const talk = CONVERSATIONS.find((x) => x.id === id)!, mine = s.held.filter((x) => x.id === id);
      return { id, asked: said.missed[i]!.english, language: LANGUAGES[talk.language], english_letters: (talk.language === "hi" || talk.language === "ta") && talk.letters === "latin", right_runs: mine.filter((x) => x.pass).length, runs: mine.length, what_happened: said.missed[i]!.note, fixed_since: FIXED.includes(id) };
    });
    return { role: r.role, model: r.model, location: r.location, run_date: s.date, commit: s.code, runs_per_conversation: 3, runs_right: c.runs, all: c.all, kinds: c.kinds, languages: Object.fromEntries(Object.entries(c.languages).map(([k, v]) => [LANGUAGES[k], v])), misses };
  });
  return { schema: "booking-assistant-site-report/1", sample: "booking-assistant", made_up_data: true, targets: "None were set before the run", runs, guarantees: SCORES.guarantees as { name: string; passed: number; of: number }[] };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync("docs/release", { recursive: true });
  writeFileSync("docs/release/release-report.json", `${JSON.stringify(siteReport(), null, 1)}\n`);
  console.log(siteReport().runs.map((r) => `${r.model}: ${r.all.join(" of ")}, ${r.misses.length} missed`).join("\n"));
}
