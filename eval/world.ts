// One conversation, start to finish, in the real chat engine and booking core, on a database in this computer's memory. Only the model is swapped.
import { readdirSync, readFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { osterlea } from "../business/osterlea/settings.ts";
import { diaryOf, type Booking } from "../src/booking/diary.ts";
import { request } from "../src/booking/request.ts";
import { toUtc } from "../src/booking/time.ts";
import { byHand } from "../src/channels/staff.ts";
import { confirm } from "../src/channels/customer.ts";
import saved from "../business/osterlea/vectors.json" with { type: "json" };
import { cloudflare } from "../scripts/cloudflare.ts";
import { createEmbedder } from "../src/adapters/models.ts";
import { keywordFinder, passagesOf, type Finder } from "../src/chat/answer.ts";
import { meaningFinder } from "../src/chat/find.ts";
import { openChat, receive, type Deps } from "../src/chat/engine.ts";
import { chatOf, type Chat } from "../src/chat/store.ts";
import type { Input, Item, Out } from "../src/chat/types.ts";
import type { Slot } from "../src/booking/rules.ts";
import { configOf } from "../src/config.ts";
import { neurons } from "../src/context.ts";
import type { ChatModel } from "../src/ports/model.ts";
import { changesOf } from "../src/shared/approvals.ts";
import type { Conversation, Means } from "./conversations.ts";

const statements = (sql: string): string[] => { // a trigger's own semicolons sit between BEGIN and END
  const out: string[] = []; let s = "";
  for (const line of sql.split("\n")) {
    const text = line.replace(/--.*$/, "").trimEnd(); if (!text.trim()) continue;
    s += `${text}\n`;
    if (/^\s*CREATE TRIGGER/i.test(s) ? /\bEND;$/i.test(text) : text.endsWith(";")) { out.push(s); s = ""; }
  }
  return s.trim() ? [...out, s] : out;
};
export async function openWorld(): Promise<{ db: D1Database; close(): Promise<void> }> {
  const here = await getPlatformProxy<{ DB: D1Database }>({ configPath: "wrangler.jsonc", persist: false, remoteBindings: false }), db = here.env.DB;
  for (const f of readdirSync("migrations").sort()) for (const s of statements(readFileSync(`migrations/${f}`, "utf8"))) await db.prepare(s).run();
  return { db, close: () => here.dispose() };
}
const vars = (JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")) as { vars: Record<string, string> }).vars;
const cfg = configOf({ VISITOR_SECRET: "eval", TURNSTILE_SITEKEY: "x", TURNSTILE_SECRET: "x", ...vars }); // the demo's own limits, but for the day's shared budget
const docs = readdirSync("business/osterlea/documents").sort().map((f) => { const text = readFileSync(`business/osterlea/documents/${f}`, "utf8"); return { title: /^# (.*)$/m.exec(text)![1]!, text }; });
/** By words, which needs no account. FIND=meaning uses the demo's own search, on Cloudflare. */
export const find: Finder = process.env.FIND === "meaning" ? meaningFinder(passagesOf(docs), saved, createEmbedder({ ...(await cloudflare()).vars, EMBED_TIMEOUT_MS: "30000" })!) : keywordFinder(passagesOf(docs));

export interface Call { system: string; user: string; reply: string; error?: string; tokensIn: number; tokensOut: number; ms: number }
export interface Run { before: Booking[]; after: Booking[]; chat: Chat; outs: Out[]; log: { did: string; out: Out[] }[]; stuck: string; offered: Slot[][]; requests: Item[]; calls: Call[]; neurons: number }
export type ModelFor = (means: Means | undefined) => ChatModel;
const NINA = "nina", PHONES = { nina: "+13125550139", omar: "+13125550148" };
let made = 0;

export async function play(db: D1Database, c: Conversation, modelFor: ModelFor): Promise<Run> {
  const desk = `eval-${++made}-${crypto.randomUUID().slice(0, 8)}`, b = osterlea; let now = Date.parse(c.now) / 1000;
  await db.prepare("INSERT INTO desks (id, session_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?)").bind(desk, desk, now, now, now + 30 * 86_400).run();
  await db.batch(Object.entries(PHONES).map(([id, phone]) => db.prepare("INSERT INTO customers (desk, id, name, phone) VALUES (?, ?, ?, ?)").bind(desk, id, id === "nina" ? "Nina" : "Omar", phone)));
  for (const h of c.has ?? []) {
    const customer = h.for ?? NINA, start = toUtc(b.zone, h.date, h.at)!, r = await request(db, b, { desk, customer, tool: "book", args: { ref: h.ref, service: h.service, staff: h.staff, start } }, now);
    if (!r.ok || !(await confirm(db, b, { desk, changeId: r.changeId, customer }, now)).ok) throw new Error(`${c.id}: the starting diary can't hold ${h.ref} (${r.ok ? "not confirmed" : r.why})`);
  }
  const calls: Call[] = []; let means: Means | undefined, spent = 0;
  const model: ChatModel = { id: "eval", async chat(req) {
    const user = req.messages.at(-1)!.content, t0 = Date.now();
    try { const r = await modelFor(means).chat(req); calls.push({ system: req.system, user, reply: r.text, tokensIn: r.usage.inputTokens, tokensOut: r.usage.outputTokens, ms: Date.now() - t0 }); return r; }
    catch (e) { calls.push({ system: req.system, user, reply: "", error: `${(e as Error).name}: ${(e as Error).message}`.slice(0, 300), tokensIn: 0, tokensOut: 0, ms: Date.now() - t0 }); throw e; }
  } };
  const d: Deps = { db, business: b, find, model, limits: { ...cfg, dayNeurons: Number.MAX_SAFE_INTEGER / 4 }, neurons: (u) => { const n = neurons("eval", u); spent += n; return n; } };
  const { chat } = await openChat(d, { desk, customer: NINA, channel: c.channel ?? "web" }, now), before = await diaryOf(db, b, desk, now), outs: Out[] = [], log: Run["log"] = [], offered: Slot[][] = []; let stuck = "";
  const last = <K extends Out["kind"]>(...kinds: K[]) => outs.findLast((o): o is Extract<Out, { kind: K }> => (kinds as string[]).includes(o.kind));
  for (const t of c.turns) {
    now += 20; let input: Input, did: string;
    const card = last("card", "move_card", "cancel_card");
    if ("say" in t) { means = t.means; input = { kind: "text", text: t.say }; did = `types: ${t.say}`; }
    else if ("pick" in t) {
      const times = last("times", "days"), s = times?.slots[0];
      if (!times || !s) { stuck = "no time was offered to tap"; break; }
      if (!("note" in times) || times.note === "new_time") offered.push(times.slots); // the nearest ones, said to be so, need not fit the wish
      input = { kind: "tap", action: "time", value: `${s.staff}|${s.start}` }; did = `taps ${s.staff} ${new Date(s.start * 1000).toLocaleString("en-US", { timeZone: b.zone })}`;
    } else if ("taken" in t) {
      const i = card && "items" in card ? card.items.at(-1) : undefined;
      if (!i) { stuck = "no card to take the time from"; break; }
      if (!(await byHand(db, b, { desk, tool: "take_time", args: { ref: "W1", service: i.service, staff: i.staff, start: i.start } }, now)).ok) throw new Error(`${c.id}: the time could not be taken`);
      continue;
    } else {
      if (!card || (t.tap === "confirm" && !card.changeId) || (t.tap === "send" && !card.late)) { stuck = `nothing to ${t.tap}`; break; }
      input = { kind: "tap", action: t.tap, value: t.tap === "confirm" ? card.changeId! : undefined }; did = `taps ${t.tap}`;
    }
    const out = await receive(d, { desk, chat }, input, now); outs.push(...out); log.push({ did, out });
  }
  const after = await diaryOf(db, b, desk, now), waiting = (await changesOf(db, desk)).filter((x) => x.state === "waiting" && x.approver === "staff");
  const requests = waiting.map((x) => { const a = x.args as { ref?: string; moves?: { ref: string; staff: string; start: number }[] }, m = a.moves?.[0], old = after.find((y) => y.ref === (m?.ref ?? a.ref))!; return { ref: old.ref, service: old.service, staff: m?.staff ?? old.staff, start: m?.start ?? old.start }; });
  return { before, after, chat: (await chatOf(db, desk, chat))!, outs, log, stuck, offered, requests, calls, neurons: spent };
}
