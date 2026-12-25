// The application as the tests drive it: real routes and a real local database, with a fake model, a fake outside world and a fixed clock.
import { env } from "cloudflare:workers";
import { osterlea } from "../../business/osterlea/settings.ts";
import { names } from "../../business/osterlea/words.ts";
import { handle, type App } from "../../src/app.ts";
import { keywordFinder, passagesOf } from "../../src/chat/answer.ts";
import { configOf } from "../../src/config.ts";
import type { ChatModel, ChatRequest } from "../../src/ports/model.ts";

export const chi = (day: number, time: string) => Date.parse(`2027-01-${String(day).padStart(2, "0")}T${time}:00-06:00`) / 1000;
export const NOW = chi(14, "14:00"), HOUR = 3600; // a Thursday
export const SITE = "https://booking.test";
export const VARS: Record<string, string> = {
  SITE, STAFF_PAGES: "demo", BOT_CHECK: "off", VISITOR_SECRET: "test-visitor-secret", ALLOWED_SITES: "https://client.test",
  DEMO_DAILY_NEURONS: "1500", CHECK_RESERVE_NEURONS: "200", VISITOR_TYPED: "12", VISITOR_DOCUMENT_QUESTIONS: "4", MESSAGE_CHARS: "300", VISITOR_SESSIONS: "10",
  DAILY_ROWS_WRITTEN: "100000", VISITOR_ROWS_WRITTEN: "3000", CHECK_ROWS_WRITTEN: "4000", DESK_HOURS: "24", VISITOR_TRANSLATIONS: "10", WA_SENDER_DAILY: "200", WA_DAILY: "1000", WA_KEEP_HOURS: "24",
  WA_APP_SECRET: "test-app-secret", WA_VERIFY_TOKEN: "test-verify", WA_PHONE_NUMBER_ID: "P1", WA_TOKEN: "test-token", WA_DESK: "business", WA_GRAPH_VERSION: "v27.0",
};
const passages = passagesOf([{ title: "Color and patch test policy", text: "# Color\n\n## Why we ask\nA full color needs a clear patch test at least 48 hours before. A clear test lasts 6 months." }]);

export const step = (s: Record<string, string>) => JSON.stringify({ step: "other", service: "", staff: "", date: "", earliest: "", latest: "", reference: "", language: "en", english: "x", ...s });

export interface World { app: App; replies: string[]; asked: ChatRequest[]; sent: { url: string; init: RequestInit; body: any }[]; flush(): Promise<void>; outside: (url: string) => Response; vars: Record<string, string> } // eslint-disable-line @typescript-eslint/no-explicit-any
let visitors = 0;
export function world(vars: Partial<Record<string, string>> = {}, now = NOW): World {
  const waiting: Promise<unknown>[] = [];
  const w = { replies: [] as string[], asked: [] as ChatRequest[], sent: [] as World["sent"], outside: (_url: string) => Response.json({ messages: [{ id: `wamid.out-${crypto.randomUUID()}` }] }) } as World;
  const model: ChatModel = { id: "fake", async chat(req) { w.asked.push(req); const text = w.replies.shift() ?? "no more replies"; if (text === "FAIL") throw new Error("the model is down"); return { text, usage: { inputTokens: 900, outputTokens: 100 }, latencyMs: 1 }; } };
  w.vars = { ...VARS, ...vars } as Record<string, string>;
  w.app = {
    db: env.DB, assets: env.ASSETS, cfg: configOf(w.vars), business: osterlea, names, find: keywordFinder(passages), model, now,
    fetch: async (input, init = {}) => { const url = String(input); w.sent.push({ url, init, body: typeof init.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : init.body }); return w.outside(url); },
    waitUntil: (p) => { waiting.push(p); }, clock: () => w.app.now,
  };
  w.flush = async () => { while (waiting.length) await waiting.shift(); };
  return w;
}

export interface Answer { status: number; body: any; headers: Headers } // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Browser { token: string; ip: string; get(path: string): Promise<Answer>; post(path: string, body?: unknown, headers?: Record<string, string>): Promise<Answer> }
export function browser(w: World, ip = `203.0.113.${++visitors % 250}-${crypto.randomUUID().slice(0, 6)}`): Browser {
  const go = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> => {
    const res = await handle(new Request(SITE + path, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { "cf-connecting-ip": b.ip, "user-agent": "test", ...(method === "POST" ? { origin: SITE, "content-type": "application/json" } : {}), ...(b.token ? { authorization: `Bearer ${b.token}` } : {}), ...headers },
    }), w.app);
    const type = res.headers.get("content-type") ?? "", answer = { status: res.status, body: type.includes("json") ? await res.json() : await res.text(), headers: res.headers };
    if (method === "POST" && path === "/api/open" && (answer.body as { token?: string }).token) b.token = (answer.body as { token: string }).token;
    return answer;
  };
  const b: Browser = { token: "", ip, get: (path) => go("GET", path), post: (path, body = {}, headers) => go("POST", path, body, headers) };
  return b;
}
/** A browser with a desk and an open chat. */
export async function opened(w: World): Promise<Browser> { const b = browser(w); const r = await b.post("/api/open", { language: "en" }); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); return b; }
export const outs = (a: Answer) => (a.body.messages as { out?: any }[]).flatMap((m) => (m.out ? [m.out] : [])); // eslint-disable-line @typescript-eslint/no-explicit-any
export const last = (a: Answer, kind: string) => { const x = outs(a).filter((o) => o.kind === kind).at(-1); if (!x) throw new Error(`no ${kind} in ${JSON.stringify(a.body)}`); return x; };
export const tap = (b: Browser, action: string, value = "") => b.post("/api/chat", { action, value });
export const slotValue = (s: { staff: string; start: number }) => `${s.staff}|${s.start}`;
/** Books a free slot two days ahead, where it can still be moved and cancelled freely. */
export async function book(b: Browser, service = "haircut", day = "2027-01-16"): Promise<{ ref: string; start: number; staff: string }> {
  await tap(b, "book", service);
  const times = last(await tap(b, "day", day), "days");
  const card = last(await tap(b, "time", slotValue(times.slots[0])), "card");
  last(await tap(b, "confirm", card.changeId), "done");
  return card.items[0];
}
