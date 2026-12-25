// node eval/replay.ts held-claude-3 held-gemma-3
// Plays the saved replies of a run through the code as it is now, with no model: it shows what a change to our own code changes, and is never a new score.
import { readFileSync } from "node:fs";
import { CONVERSATIONS } from "./conversations.ts";
import type { ChatModel } from "../src/ports/model.ts";
import { score } from "./score.ts";
import { openWorld, play } from "./world.ts";

await Promise.all(process.argv.slice(2).map(async (file) => {
  const rows = readFileSync(`results/raw/${file}.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { id: string; run: number; pass: boolean; calls: { reply: string }[] });
  const { db, close } = await openWorld(), now = new Map<string, boolean[]>(), changed: string[] = [];
  for (const r of rows) {
    const left = r.calls.map((c) => c.reply), c = CONVERSATIONS.find((x) => x.id === r.id)!; let short = false;
    const saved: ChatModel = { id: "saved", chat: async () => { const text = left.shift(); if (text === undefined) { short = true; throw new Error("no saved reply left"); } return { text, usage: { inputTokens: 0, outputTokens: 0 }, latencyMs: 0 }; } };
    const pass = !score(c, await play(db, c, () => saved)).length;
    now.set(r.id, [...(now.get(r.id) ?? []), pass]);
    if (pass !== r.pass || short) changed.push(`${r.id}#${r.run} ${r.pass ? "passed" : "missed"}, now ${short ? "asks the model something new" : pass ? "passes" : "misses"}`);
  }
  await close();
  console.log(`${file}: ${[...now.values()].filter((x) => x.every(Boolean)).length} of ${now.size} conversations pass every run on today's code. ${changed.length ? `Changed: ${changed.join("; ")}` : "Nothing changed"}`);
}));
