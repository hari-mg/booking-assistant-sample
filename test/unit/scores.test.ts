// The test report page shows what the saved runs say, and nothing else.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countHeld, missesOf, type Scored } from "../../eval/counts.ts";
// @ts-expect-error plain script for the browser, no types
import { SCORES as shownScores } from "../../src/screens/js/scores.js";

type Shown = ReturnType<typeof countHeld>;
const SCORES = shownScores as { claude: Shown; demo: Shown; guarantees: { passed: number; of: number }[] };
const saved = (n: string) => JSON.parse(readFileSync(`results/scored-${n}.json`, "utf8")) as Scored;
describe("the figures on the test report page", () => {
  it.each([["claude", "claude"], ["demo", "gemma"]] as const)("%s is what the saved runs say", (shown, file) => {
    const c = countHeld(saved(file));
    expect(SCORES[shown]).toEqual({ ...c, missed: missesOf(c.missed) });
  });
  it("counts a conversation with one failed run, or a run missing, as not passed", () => {
    const s = saved("claude"), one = s.held.map((r) => (r.id === "en-15" && r.run === 2 ? { ...r, pass: false } : r));
    expect([countHeld({ ...s, held: one }).all, countHeld({ ...s, held: s.held.slice(1) }).all]).toEqual([[29, 30], [29, 30]]);
  });
  it("adds up: the kinds and the languages each make the total", () => {
    for (const m of [SCORES.claude, SCORES.demo]) for (const part of [m.kinds, m.languages]) expect(Object.values(part).reduce<number[]>((a, [p, n]) => [a[0]! + p, a[1]! + n], [0, 0])).toEqual(m.all);
  });
  it("shows only guarantees whose every test passed", () => { for (const g of SCORES.guarantees) expect(g.passed).toBe(g.of); });
});
