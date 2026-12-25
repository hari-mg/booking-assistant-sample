// Every model call in the chat goes through here: the day's budget is reserved first and settled to what the call really cost (SPEC 4.9).
import { BadOutput, ModelGone, QuotaExceeded, type Usage } from "../errors.ts";
import { dayUtc, give, take } from "../shared/limits.ts";
import type { ChatModel, ChatRequest } from "../ports/model.ts";

/** `address`: the visitor's address, which gets at most half the day's budget, so one place can't close typed replies for everyone.
 *  `purse`: the daily check spends its own part of the day, so a busy day can't fail it and it takes nothing from visitors. */
export interface Budget { db: D1Database; model: ChatModel; limits: { dayNeurons: number }; neurons(usage: Usage): number; address?: string; purse?: "neurons" | "check_neurons" }
/** Estimated Neurons per kind of call (SPEC 4.9). */
export const ESTIMATE = { understand: 11, answer: 37, translate: 5 };
/** Null when the day's budget can't cover the call. "failed" when the model didn't give a usable reply. */
export async function ask(b: Budget, estimate: number, req: ChatRequest, now: number): Promise<{ text: string } | "failed" | null> {
  const c = { period: dayUtc(now), who: "all", what: b.purse ?? "neurons" };
  if (!(await take(b.db, { ...c, amount: estimate, max: b.limits.dayNeurons }))) return null;
  const counts = [c];
  if (b.address) {
    const share = { ...c, who: b.address };
    if (!(await take(b.db, { ...share, amount: estimate, max: b.limits.dayNeurons / 2 }))) { await give(b.db, { ...c, amount: estimate }); return null; }
    counts.push(share);
  }
  const settle = async (actual: number) => {
    for (const count of counts)
      if (actual < estimate) await give(b.db, { ...count, amount: estimate - actual });
      else await take(b.db, { ...count, amount: actual - estimate, max: Number.MAX_SAFE_INTEGER });
  };
  try {
    const r = await b.model.chat(req);
    await settle(b.neurons(r.usage));
    return { text: r.text };
  } catch (e) {
    // A refused call costs nothing; a failed one may have been billed, so the estimate stands when the usage is unknown.
    if (e instanceof ModelGone || e instanceof QuotaExceeded) await settle(0);
    else if (e instanceof BadOutput && e.usage) await settle(b.neurons(e.usage));
    return "failed";
  }
}
