// Every request: WhatsApp's webhook, the website's API, and the headers every answer carries (SPEC 3, 4.6, 4.7).
import { businessDesk } from "./desks.ts";
import type { App } from "./context.ts";
import { coded, dayUtc, metered } from "./shared/limits.ts";
import { parseWebhook, signatureOk } from "./wa/incoming.ts";
import { inbound } from "./wa/inbound.ts";
import { statuses as delivered } from "./wa/send.ts";
import { api, json, staffApi, whoIs } from "./web/api.ts";

export type { App };
/** Every file a browser may ask for; anything else is not found. */
const PAGES: Record<string, string> = { "/": "/index.html", "/widget": "/widget.html", "/staff": "/staff.html", "/staff/": "/staff.html", "/privacy": "/privacy.html", "/privacy/": "/privacy.html" };
const FONTS = ["alexandria-arabic", "alexandria-latin", "alexandria-latin-ext", "anek-devanagari-devanagari", "anek-devanagari-latin", "anek-devanagari-latin-ext", "anek-latin-latin", "anek-latin-latin-ext", "anek-tamil-latin", "anek-tamil-latin-ext", "anek-tamil-tamil"].map((n) => `/fonts/${n}.woff2`);
const FILES = new Set([...FONTS, "/fonts/OFL.txt", "/salon.css", "/staff.css", "/privacy.css", "/embed.js", "/theme.js", ...["api", "chat", "desk", "dom", "main", "pages", "phone", "scores", "staff", "team", "widget", "words"].map((n) => `/js/${n}.js`)]);
const BOT = "https://challenges.cloudflare.com";
const MAX_WEBHOOK = 3 * 1024 * 1024; // Meta says a delivery can be up to 3 MB

async function webhook(request: Request, app: App): Promise<Response> {
  const { wa } = app.cfg;
  if (request.method === "GET") {
    const q = new URL(request.url).searchParams;
    if (wa.verifyToken && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === wa.verifyToken) return new Response(q.get("hub.challenge") ?? "", { headers: { "content-type": "text/plain" } });
    return new Response("Refused", { status: 403 });
  }
  if (request.method !== "POST" || !wa.appSecret || !wa.phoneNumberId) return new Response("There is nothing here.", { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_WEBHOOK) return new Response("Too large", { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_WEBHOOK) return new Response("Too large", { status: 413 });
  if (!(await signatureOk(wa.appSecret, bytes, request.headers.get("x-hub-signature-256")))) return new Response("Bad signature", { status: 401 });
  let body: unknown;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { return new Response("Not JSON", { status: 400 }); }
  const { messages, statuses } = parseWebhook(body, wa.phoneNumberId);
  if (!messages.length && !statuses.length) return new Response("ok");
  const desk = await businessDesk(app.db, wa.desk, app.now);
  // One turn is as much as a request's database queries allow (50 on the free plan). When a delivery holds several messages, the first
  // not yet handled is done, and the answer asks Meta to send the delivery again for the rest: it retries anything but a 200, for 7 days.
  let todo = messages;
  if (messages.length > 1) {
    const codes = await Promise.all(messages.map((m) => coded(m.id, app.cfg.visitorSecret)));
    const { results } = await app.db.prepare("SELECT id FROM wa_seen WHERE desk = ?1 AND id IN (SELECT value FROM json_each(?2))").bind(desk, JSON.stringify(codes)).all<{ id: string }>();
    const seen = new Set(results.map((r) => r.id));
    todo = messages.filter((_, i) => !seen.has(codes[i]!));
  }
  // Answered at once; the model is called after (Meta asks for a fast answer and repeats what it thinks was lost).
  app.waitUntil((async () => {
    if (statuses.length) await delivered(app, desk, statuses);
    if (todo[0]) await inbound(app, desk, todo[0]);
  })().catch((e) => console.error("a WhatsApp delivery failed", String(e).slice(0, 300))));
  return todo.length > 1 ? new Response("Send again for the rest", { status: 503 }) : new Response("ok");
}

export async function handle(request: Request, app: App): Promise<Response> {
  const { pathname } = new URL(request.url);
  let res: Response;
  if (pathname === "/webhook/whatsapp") res = await webhook(request, app);
  else if (pathname.startsWith("/api/")) {
    const m = metered(app.db);
    res = await api(request, { ...app, db: m.db });
    const rows = m.rows();
    if (rows) { // what a request wrote counts to the day's total, this visitor's share and their address's, in one query. The daily check has its own count.
      const by = await whoIs(request, app), add = app.db.prepare("INSERT INTO counters (period, who, what, amount) VALUES (?1, ?2, ?4, ?3) ON CONFLICT DO UPDATE SET amount = amount + ?3");
      const what = by.check && pathname === "/api/check" ? "cleanup_rows" : "rows"; // clearing up after others must not use up what the check may write
      app.waitUntil(app.db.batch((by.check ? [by.visitor] : ["all", by.visitor, by.address]).map((who) => add.bind(dayUtc(app.now), who, rows + 3, what))));
    }
    res = new Response(res.body, res);
    res.headers.append("server-timing", `db;desc="${m.queries()} queries"`);
  } else if (pathname.startsWith("/staff/api/")) {
    const m = metered(app.db);
    res = await staffApi(request, { ...app, db: m.db });
    res = new Response(res.body, res);
    res.headers.append("server-timing", `db;desc="${m.queries()} queries"`);
  } else if (pathname.startsWith("/staff") && PAGES[pathname] && !app.cfg.signIn) res = json({ error: "There is nothing here." }, 404); // the salon's own page comes with its sign-in
  else if (["GET", "HEAD"].includes(request.method) && (Object.hasOwn(PAGES, pathname) || FILES.has(pathname))) {
    const file = await app.assets.fetch(new Request(new URL(PAGES[pathname] ?? pathname, request.url)));
    res = file.ok ? new Response(file.body, file) : new Response("There is nothing here.", { status: 404 });
  } else res = json({ error: "There is nothing here." }, 404);
  const out = new Response(request.method === "HEAD" ? null : res.body, res); // link checkers ask with HEAD
  // Only the widget may be framed, and only by the listed sites (SPEC 4.7).
  const framers = pathname === "/widget" ? ["'self'", ...app.cfg.allowedSites].join(" ") : "'none'";
  // A page may run and load only our own files, and the bot check's.
  const bot = app.cfg.botCheck ? ` ${BOT}` : "";
  const loads = Object.hasOwn(PAGES, pathname) ? `script-src 'self'${bot}; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; ${bot ? `frame-src${bot}; ` : ""}` : "";
  out.headers.set("content-security-policy", `default-src 'none'; ${loads}frame-ancestors ${framers}; base-uri 'none'`);
  if (res.ok && Object.hasOwn(PAGES, pathname)) out.headers.set("cache-control", "public, max-age=0, must-revalidate, no-transform"); // or Cloudflare adds its own script to the page
  if (res.ok && FONTS.includes(pathname)) out.headers.set("cache-control", "public, max-age=31536000, immutable");
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "same-origin");
  if (app.cfg.site.startsWith("https:")) out.headers.set("strict-transport-security", "max-age=31536000");
  return out;
}
