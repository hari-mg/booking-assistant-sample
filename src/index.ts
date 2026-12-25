// Booking assistant that hands over to your staff (sample project, made-up data). The screens are plain files in src/screens.
import { osterlea } from "../business/osterlea/settings.ts";
import { names } from "../business/osterlea/words.ts";
import aftercare from "../business/osterlea/documents/aftercare.md";
import booking from "../business/osterlea/documents/booking-and-cancellation.md";
import children from "../business/osterlea/documents/children-and-access.md";
import color from "../business/osterlea/documents/color-and-patch-test.md";
import common from "../business/osterlea/documents/common-questions.md";
import hours from "../business/osterlea/documents/hours-and-location.md";
import products from "../business/osterlea/documents/products-and-returns.md";
import services from "../business/osterlea/documents/services-and-prices.md";
import vectors from "../business/osterlea/vectors.json" with { type: "json" };
import { createChatModel, createEmbedder } from "./adapters/models.ts";
import { handle } from "./app.ts";
import { keywordFinder, passagesOf, type Finder } from "./chat/answer.ts";
import { meaningFinder } from "./chat/find.ts";
import { configOf } from "./config.ts";

// In the order of their file names: the vectors in vectors.json are in this order too (test/unit/find.test.ts).
const pages = passagesOf([aftercare, booking, children, color, common, hours, products, services].map((text) => ({ title: /^# (.+)$/m.exec(text)?.[1] ?? "Salon pages", text })));
let find: Finder | undefined;
const finder = (vars: Record<string, unknown>): Finder => { const e = createEmbedder(vars); return e ? meaningFinder(pages, vectors, e) : keywordFinder(pages); };

export default {
  async fetch(request, env, ctx) {
    const vars = env as unknown as Record<string, unknown>;
    return handle(request, {
      db: env.DB, assets: env.ASSETS, cfg: configOf(env), business: osterlea, names, find: (find ??= finder(vars)), model: createChatModel(vars), now: Math.floor(Date.now() / 1000), clock: () => Math.floor(Date.now() / 1000),
      fetch: (input, init) => fetch(input, init), waitUntil: (p) => ctx.waitUntil(p),
    });
  },
} satisfies ExportedHandler<Env>;
