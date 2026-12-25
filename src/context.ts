// What one request works with, and the chat engine's settings built from it.
import prices from "../config/prices.json" with { type: "json" };
import type { Business } from "./booking/business.ts";
import type { Finder } from "./chat/answer.ts";
import type { Deps } from "./chat/engine.ts";
import type { Usage } from "./errors.ts";
import type { Config } from "./config.ts";
import type { ChatModel } from "./ports/model.ts";
import type { BusinessWords } from "./words/format.ts";
import type { SetName } from "./words/phrases.ts";

export interface App {
  db: D1Database; assets: Pick<Fetcher, "fetch">; cfg: Config; business: Business; names: Record<SetName, BusinessWords>; find: Finder; model: ChatModel;
  now: number; fetch: typeof fetch; waitUntil(p: Promise<unknown>): void;
  /** The time this instant, for what happens after a wait; `now` is when the request came in. */
  clock(): number;
}

/** A model that isn't on Cloudflare (a local one, a client's own) is priced as the demo's model, so the limits behave the same everywhere. */
const STAND_IN = "@cf/google/gemma-4-26b-a4b-it";
export function neurons(modelId: string, u: Usage): number {
  const table = prices.chat as Record<string, { input: number; output: number }>;
  const p = table[modelId.slice(modelId.indexOf(":") + 1)] ?? table[STAND_IN]!;
  return (u.inputTokens * p.input + u.outputTokens * p.output) / 1_000_000;
}

/** `check`: the daily check, which showed its key. */
export interface By { visitor: string; address: string; check?: boolean }
export const deps = (app: App, by?: By): Deps => ({
  db: app.db, business: app.business, find: app.find, model: app.model, visitor: by?.visitor, ...(by?.check ? { purse: "check_neurons" as const } : { address: by?.address }),
  limits: { typed: app.cfg.typed, documentQuestions: app.cfg.documentQuestions, chars: app.cfg.chars, dayNeurons: by?.check ? app.cfg.checkNeurons : app.cfg.dayNeurons, translations: app.cfg.translations },
  neurons: (u) => neurons(app.model.id, u),
});
