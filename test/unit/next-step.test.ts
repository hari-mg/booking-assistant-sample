// SPEC 2.3, "After each decision": every combination has one outcome and a way out. Same method as research/next-step-check.py.
import { describe, expect, it } from "vitest";
import { nextStep, type TaskState } from "../../src/shared/next-step.ts";

const END = ["done", "sent_back", "rejected", "out_of_date", "expired"];
const combos = (k: number): string[][] => (k === 0 ? [[]] : combos(k - 1).flatMap((c) => ["waiting", ...END].map((s) => [...c, s])));

describe("what follows a decision", () => {
  it("has one sound outcome for every combination", () => {
    let n = 0;
    const used = new Set<string>();
    for (const others of [0, 1, 2, 3].flatMap(combos)) for (const reply of [null, "waiting", ...END]) {
      const lost = others.some((s) => s !== "waiting" && s !== "done");
      if (reply === "waiting" && lost) continue; // the database makes it out of date
      if (reply === "done" && others.some((s) => s !== "done")) continue; // the database refuses it
      if (reply === null && others.length === 0) continue; // tested on its own below
      for (const state of (reply === null ? ["paused", "stopped"] : ["waiting", "stopped"]) as TaskState[]) {
        if (state === "stopped" && [...others, reply].includes("sent_back")) continue; // Send back is off
        n++;
        const next = nextStep({ others, reply, state }), undecided = others.includes("waiting") || reply === "waiting", at = JSON.stringify({ others, reply, state, next });
        used.add(next);
        expect(["stay", "finished", "left", "new_round"], at).toContain(next);
        if (undecided) expect(next, at).toBe("stay");
        if (next === "stay") expect(undecided || (reply === null && state === "paused"), at).toBe(true);
        if (next === "finished") expect(reply === "done" && !lost, at).toBe(true);
      }
    }
    expect(n).toBe(1955);
    expect([...used].sort()).toEqual(["finished", "left", "new_round", "stay"]);
  });
  const row = (others: string[], reply: string | null, state: TaskState, want: string) => it(`${others.join("+") || "no change"}, reply ${reply ?? "not written"}, ${state}: ${want}`, () => expect(nextStep({ others, reply, state })).toBe(want));
  row(["done"], "done", "waiting", "finished");
  row(["done", "sent_back"], "out_of_date", "waiting", "new_round");
  row([], "sent_back", "waiting", "new_round");
  row(["expired", "out_of_date"], "out_of_date", "waiting", "left");
  row(["sent_back", "expired"], "out_of_date", "waiting", "new_round");
  row(["done"], "rejected", "waiting", "left");
  row(["rejected"], "out_of_date", "waiting", "new_round");
  row(["done"], null, "stopped", "left");
  row([], null, "stopped", "left");
  row(["done"], null, "paused", "stay");
  row(["done"], null, "working", "stay");
});
