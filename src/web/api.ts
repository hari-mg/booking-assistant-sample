// The website's requests (SPEC 3, 4.5, 4.9). A visitor is the customer of their own desk and, in this demo, its only staff.
// The key travels in a header the chat's own frame adds, not in a cookie, so it works inside another site's page and can't be sent for them.
import { z } from "zod";
import { bookingFrom, contextOf, diaryOf, readyMade } from "../booking/diary.ts";
import { eachFreeTime } from "../booking/rules.ts";
import { addDays, realDate, toLocal } from "../booking/time.ts";
import { closeChat, giveBack, answerRequest, reply, staffChange, takeOver } from "../chat/desk.ts";
import { deliver, openChat, receive, SHARED, type Deps } from "../chat/engine.ts";
import { chatOf, openChatOf } from "../chat/store.ts";
import { ACTIONS, LANGUAGES, type Input } from "../chat/types.ts";
import { deps, type App, type By } from "../context.ts";
import { businessDesk, closeDesk, deskOf, openDesk, sweep, tidy, touch, type Desk, forget } from "../desks.ts";
import { remind } from "../reminders.ts";
import { dayUtc, fingerprint, lineOf, take, visitorKey } from "../shared/limits.ts";
import { readLog } from "../shared/log.ts";
import { tidy as visible } from "../shared/tools.ts";
import { parseWebhook, signatureOk } from "../wa/incoming.ts";
import { inbound } from "../wa/inbound.ts";
import type { Payload } from "../wa/render.ts";
import { flush, WINDOW } from "../wa/send.ts";
import { LANGUAGE_NAMES, phrasesFor, SETS } from "../words/phrases.ts";
import { json, Say } from "./say.ts";
import { nameOf, setName, signedIn } from "./sign-in.ts";
import { seededActivity, seededChat, seededInbox, seedStatements, storedChat } from "./seed.ts";
import { activity, chatState, DEMO_CUSTOMER, diary, inbox, moveTimes, phoneState, staffChat } from "./views.ts";

export { json };

const MAX_BODY = 16_384;
// `id`: the browser's own name for one message, so that sending it again while the first try is still being answered does nothing.
const Once = z.string().max(64).optional();
/** What a person typed, without the characters nobody can see. */
const Typed = z.string().transform(visible);
const Send = z.union([z.strictObject({ text: Typed, id: Once }), z.strictObject({ action: z.enum(ACTIONS), value: z.string().max(200).optional(), id: Once })]);
const Id = z.string().min(1).max(64);
const AGAIN = "Your first try is still being answered. Press Try again in a moment.";
async function once(db: D1Database, desk: string, id: string | undefined, now: number): Promise<void> {
  if (id && !(await db.prepare("INSERT OR IGNORE INTO wa_seen (desk, id, at) VALUES (?, 'web:' || ?, ?)").bind(desk, id, now).run()).meta.changes) throw new Say(409, AGAIN);
}
const read = <T>(schema: z.ZodType<T>, body: unknown): T => { const r = schema.safeParse(body); if (!r.success) throw new Say(400, "The request couldn't be read."); return r.data; };
const demoSecret = "phone-view"; // signs the demo phone's own messages, which never cross a network

async function bodyOf(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new Say(413, "That is too long.");
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new Say(400, "The request couldn't be read."); }
}

async function botCheck(app: App, token: unknown, ip: string): Promise<void> {
  if (!app.cfg.botCheck) return;
  const refuse = new Say(403, "The check that you are a person didn't pass. Reload the page and try again.");
  if (typeof token !== "string" || !token || token.length > 2048) throw refuse;
  try {
    const r = await app.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: app.cfg.botCheck.secret, response: token, remoteip: ip }) });
    if (!r.ok || ((await r.json()) as { success?: boolean }).success !== true) throw refuse;
  } catch { throw refuse; } // a check that can't run refuses
}

/** Whether Cloudflare knows our bot-check secret, asked with a made-up visitor: "ok" when only the visitor is refused. A wrong secret would refuse everyone. */
async function botSecret(app: App): Promise<string> {
  if (!app.cfg.botCheck) return "off";
  try {
    const r = await app.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ secret: app.cfg.botCheck.secret, response: "daily-check" }) });
    const said = (await r.json()) as { success?: boolean; "error-codes"?: string[] }, codes = said["error-codes"] ?? [];
    return said.success === false && codes.length === 1 && codes[0] === "invalid-input-response" ? "ok" : said.success ? "anyone passes" : codes.join(", ").slice(0, 100) || `answered ${r.status}`;
  } catch { return "no answer"; }
}
/** What the daily check asks for after its own booking (SPEC 9): closed desks go, a few at a time, and it hears of any that should be gone already. */
const SWEEP = 8; // about 34 queries; the free plan allows 50 a request
async function cleanUp(app: App, by: By) {
  if (!by.check) throw new Say(403, "Refused.");
  const { db, now } = app, deleted = await sweep(db, now, SWEEP), day = dayUtc(now);
  const late = (await db.prepare("SELECT COUNT(*) AS n FROM desks WHERE expires_at <= ?").bind(now - 86_400).first<{ n: number }>())!.n;
  // Everything counted today and yesterday, in one query.
  const { results } = await db.prepare("SELECT period, who, what, amount FROM counters WHERE period IN (?, ?) AND who IN ('all', 'check')").bind(day, dayUtc(now - 86_400)).all<{ period: string; who: string; what: string; amount: number }>();
  const sum = (what: string, who?: string, days = [day]) => results.filter((r) => r.what === what && (!who || r.who === who) && days.includes(r.period)).reduce((n, r) => n + r.amount, 0);
  const both = [day, dayUtc(now - 86_400)];
  return {
    deleted, more: deleted === SWEEP, closed_over_a_day_ago: late, bot_secret: await botSecret(app), search_failed: { visitors: sum("search_failed", "all", both), check: sum("search_failed", "check", both) },
    check_neurons: sum("check_neurons"), visitor_neurons: sum("neurons"), rows_written: sum("rows") + sum("cleanup_rows"),
  };
}

/** One free time per stylist, the first from tomorrow, for the page with its chat closed. It writes nothing. */
async function freeNow(app: App, desk: Desk | null) {
  const b = app.business, from = addDays(toLocal(b.zone, app.now).date, 1);
  let holder: (block: string) => string;
  if (desk) { const c = await contextOf(app.db, b, desk.id, "", app.now); holder = (k) => c.records.value("block", k, "holder") ?? "free"; }
  else { const ready = readyMade(b, app.now); holder = (k) => ready.shipped("block", k, "holder") ?? "free"; }
  // The first thing each stylist does, so someone who only does beauty has a time too.
  return { times: b.staff.flatMap((s) => { const does = b.services.find((x) => x.staff.includes(s.id)), first = does && eachFreeTime(b, { service: does.id, staff: s.id, from, to: addDays(from, 7) }, holder, app.now).next().value; return first ? [first] : []; }) };
}

function calendar(app: App, b: { ref: string; service: string; staff: string; start: number }): Response {
  const stamp = (t: number) => new Date(t * 1000).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const s = app.business.services.find((x) => x.id === b.service)!, who = app.business.staff.find((x) => x.id === b.staff)!;
  const safe = (t: string) => t.replace(/[\\;,]/g, "\\$&");
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//booking-assistant//EN", "BEGIN:VEVENT", `UID:${b.ref}@booking-assistant`, `DTSTAMP:${stamp(app.now)}`, `DTSTART:${stamp(b.start)}`, `DTEND:${stamp(b.start + s.minutes * 60)}`,
    `SUMMARY:${safe(`${s.name} with ${who.name}`)}`, `LOCATION:${safe(app.business.name)}`, `DESCRIPTION:Reference ${b.ref}. A sample project with made-up data.`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
  return new Response(body, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="appointment-${b.ref}.ics"`, "cache-control": "no-store" } });
}

/** Whose limits a request counts against: this browser at this address, and the address whatever the browser says it is. */
export async function whoIs(request: Request, app: App): Promise<By> {
  const key = request.headers.get("x-check-key");
  if (key && app.cfg.checkKey && (await fingerprint(key)) === (await fingerprint(app.cfg.checkKey))) return { visitor: "check", address: "a:check", check: true };
  const ip = lineOf(request.headers.get("cf-connecting-ip") ?? ""), day = dayUtc(app.now);
  return { visitor: await visitorKey(ip, request.headers.get("user-agent") ?? "", day, app.cfg.visitorSecret), address: `a:${await visitorKey(ip, "", day, app.cfg.visitorSecret)}` };
}

/** Only reads and our own pages' presses get further. */
function ours(request: Request, site: string): boolean {
  const post = request.method === "POST";
  if (!post && request.method !== "GET") throw new Say(405, "There is nothing here.");
  if (post && (request.headers.get("origin") !== site || !["same-origin", null].includes(request.headers.get("sec-fetch-site")))) throw new Say(403, "Refused: the request came from another site.");
  return post;
}
/** What went wrong, as the page shows it. */
function told(path: string, e: unknown): Response {
  if (e instanceof Say) return json({ error: e.message }, e.status);
  console.error(path, e);
  return json({ error: "The server couldn't finish that. Nothing is booked without your yes. Reload to see where things stand." }, 500);
}

export async function api(request: Request, app: App): Promise<Response> {
  const url = new URL(request.url), path = url.pathname.slice(5), { db, cfg, now } = app;
  try {
    const post = ours(request, cfg.site);
    const token = /^Bearer\s+([A-Za-z0-9_-]{20,100})$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
    const desk = await deskOf(db, token, now), ip = request.headers.get("cf-connecting-ip") ?? "";
    const by = await whoIs(request, app), { visitor } = by, d = deps(app, by);

    if (!post && path === "config") {
      const b = app.business;
      return json({ demo: true, business: { name: b.name, zone: b.zone, currency: b.currency, hours: b.hours, services: b.services, staff: b.staff.map((s) => ({ id: s.id, name: s.name })), patchTest: b.rules.patchTest?.service ?? null, aheadDays: b.rules.aheadDays }, names: app.names, words: Object.fromEntries(SETS.map((s) => [s, phrasesFor(s)])), languages: LANGUAGES, languageNames: LANGUAGE_NAMES, maxChars: cfg.chars, botCheck: cfg.botCheck?.sitekey ?? null, staff: cfg.staffOpen });
    }
    if (!post && path === "free") return json(await freeNow(app, desk));

    const body = post ? await bodyOf(request) : {};
    if (request.headers.has("x-check-key") && !by.check) throw new Say(403, "Refused.");
    if (post && path === "check") return json(await cleanUp(app, by));
    if (post) {
      const most: Record<string, number> = by.check ? { [by.visitor]: cfg.checkRows } : { all: cfg.rowsPerDay, [by.visitor]: cfg.rowsPerVisitor, [by.address]: cfg.rowsPerVisitor * SHARED };
      const { results } = await db.prepare("SELECT who, amount FROM counters WHERE period = ? AND what = 'rows' AND who IN ('all', ?, ?)").bind(dayUtc(now), by.visitor, by.address).all<{ who: string; amount: number }>();
      if (results.some((r) => r.amount >= (most[r.who] ?? Infinity))) throw new Say(429, "The demo has reached its limit for today. It opens again after 00:00 UTC.");
    }

    if (post && path === "open") {
      const open = read(z.object({ language: z.enum(LANGUAGES).optional().catch(undefined), bot: z.unknown().optional() }), body);
      let at = desk, made = "";
      if (!at) {
        if (!by.check) await botCheck(app, open.bot, ip);
        const session = (who: string, max: number) => take(db, { period: dayUtc(now), who, what: "sessions", amount: 1, max });
        if (!(await session(by.visitor, cfg.sessions)) || !(await session(by.address, cfg.sessions * SHARED))) throw new Say(429, "You've opened the demo many times today. It opens again after 00:00 UTC.");
        const fresh = await openDesk(db, now, cfg.deskHours, by.check);
        at = fresh.desk; made = fresh.token;
        await db.batch([db.prepare("INSERT INTO customers (desk, id, name, phone) VALUES (?, ?, ?, ?)").bind(at.id, DEMO_CUSTOMER.id, DEMO_CUSTOMER.name, DEMO_CUSTOMER.phone), ...seedStatements(db, at.id, now)]);
        // Any new visit also clears the connected number's old chats.
        await tidy(db, cfg.wa.desk, now - cfg.wa.keepHours * 3600, async () => (await diaryOf(db, app.business, cfg.wa.desk, now)).filter((b) => b.status === "booked" && b.start > now).map((b) => b.customer));
      } else await touch(db, at.id, now, cfg.deskHours);
      await openChat(d, { desk: at.id, customer: DEMO_CUSTOMER.id, channel: "web", language: open.language }, now);
      return json({ ...(made ? { token: made } : {}), ...(await chatState(app, at.id, 0)) });
    }

    if (!token && !post && cfg.staffOpen && path.startsWith("staff/")) {
      if (path === "staff/inbox") return json(seededInbox(now));
      if (path === "staff/chat") { const c = seededChat(url.searchParams.get("id") ?? "", now); if (!c) throw new Say(404, "There is no such chat."); return json(c); }
      if (path === "staff/activity") return json({ rows: seededActivity(now), zone: app.business.zone });
      if (path === "staff/diary") {
        const date = url.searchParams.get("date") || toLocal(app.business.zone, now).date;
        if (!realDate(date)) throw new Say(400, "That date doesn't exist.");
        return json(await diary(app, null, date));
      }
    }
    if (!token) throw new Say(401, "Open the chat first.");
    if (!desk) throw new Say(410, "This demo was cleared, 24 hours after it was last used. Open the chat to start again.");
    await touch(db, desk.id, now, cfg.deskHours);
    const after = Number(url.searchParams.get("after")) || 0;

    if (path === "chat") {
      if (!post) return json(await chatState(app, desk.id, after));
      const sent = read(Send, body);
      await once(db, desk.id, sent.id, now);
      const input: Input = "text" in sent ? { kind: "text", text: sent.text } : { kind: "tap", action: sent.action, value: sent.value ?? "" };
      const chat = (await openChatOf(db, desk.id, DEMO_CUSTOMER.id, "web"))?.id ?? (await openChat(d, { desk: desk.id, customer: DEMO_CUSTOMER.id, channel: "web" }, now)).chat;
      const before = (await db.prepare("SELECT MAX(seq) AS seq FROM messages WHERE desk = ?").bind(desk.id).first<{ seq: number | null }>())?.seq ?? 0;
      try { await receive(d, { desk: desk.id, chat }, input, now); } catch (e) { await forget(db, desk.id, `web:${sent.id}`); throw e; } // a try that failed here can be made again
      await flush(app, desk.id);
      return json(await chatState(app, desk.id, before));
    }
    if (path === "phone") {
      const customer = "wa:US.demo";
      if (post) {
        const sent = read(z.union([z.strictObject({ text: z.string().max(1000), id: Once }), z.strictObject({ reply: z.string().max(200), id: Once })]), body);
        await once(db, desk.id, sent.id, now);
        const message = "text" in sent ? { type: "text", text: { body: sent.text } } : { type: "interactive", interactive: { type: "button_reply", button_reply: { id: sent.reply, title: "" } } };
        // Built and signed as Meta would, then read by the adapter's own code; replies go to a stand-in for Meta (SPEC 4.6).
        const raw = new TextEncoder().encode(JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "demo" }, contacts: [{ profile: { name: DEMO_CUSTOMER.name }, user_id: "US.demo" }], messages: [{ from: DEMO_CUSTOMER.phone.slice(1), from_user_id: "US.demo", id: `wamid.demo-in-${crypto.randomUUID()}`, timestamp: String(now), ...message }] } }] }] }));
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(demoSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const mac = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, raw))].map((x) => x.toString(16).padStart(2, "0")).join("");
        if (!(await signatureOk(demoSecret, raw, `sha256=${mac}`))) throw new Error("the phone view's own signature failed");
        let left: Payload[] | undefined; // the last message after a deletion is not kept, so it travels with this answer
        try { for (const m of parseWebhook(JSON.parse(new TextDecoder().decode(raw)), "demo").messages) left = await inbound(app, desk.id, m, by); } catch (e) { await forget(db, desk.id, `web:${sent.id}`); throw e; }
        if (left) return json({ ...(await phoneState(app, desk.id, customer, after)), left });
      }
      return json(await phoneState(app, desk.id, customer, after));
    }
    if (post && path === "reset") { await closeDesk(db, desk.id, now); return json({ ok: true }); }
    if (!post && path === "calendar") {
      const ref = url.searchParams.get("ref") ?? "", c = await contextOf(db, app.business, desk.id, DEMO_CUSTOMER.id, now);
      const b = c.refs.includes(ref) ? bookingFrom(c.records, ref) : null;
      const mine = b && (await db.prepare("SELECT 1 FROM customers WHERE desk = ? AND id = ?").bind(desk.id, b.customer).first());
      if (!b || !mine || b.status !== "booked") throw new Say(404, "There is no such appointment.");
      return calendar(app, b);
    }
    if (path.startsWith("staff/")) {
      // Open only when the demo's switch says so, and then only on the visitor's own desk (SPEC 8).
      if (!cfg.staffOpen) throw new Say(403, "The staff pages are not open here.");
      return await staff(app, desk.id, d, path.slice(6), url, post, body, false);
    }
    throw new Say(404, "There is nothing here.");
  } catch (e) { return told(path, e); }
}

/** The salon's own staff, signed in (SPEC 4.11): the connected number's chats and diary, never a visitor's. */
export async function staffApi(request: Request, app: App): Promise<Response> {
  const url = new URL(request.url), path = url.pathname.slice("/staff/api/".length), { db, cfg, now } = app;
  try {
    if (!cfg.signIn) throw new Say(404, "There is nothing here.");
    const email = await signedIn(request, app);
    if (!email) throw new Say(401, "You're signed out. Sign in again.");
    const post = ours(request, cfg.site), body = post ? await bodyOf(request) : {};
    // A page left open from before someone else signed in would press, and write, under their name.
    if (post && (request.headers.get("x-staff") ?? encodeURIComponent(email)) !== encodeURIComponent(email)) throw new Say(409, "Someone else has signed in here. Reload the page.");
    const id = await businessDesk(db, cfg.wa.desk, now), name = await nameOf(db, id, email);
    if (!post && path === "me") return json({ email, name });
    if (post && path === "name") {
      const wanted = read(z.object({ name: Typed.pipe(z.string().trim().min(1).max(40)) }), body).name.replace(/\s+/g, " ");
      await setName(db, id, email, wanted, now);
      return json({ email, name: wanted });
    }
    // What the page looks at every few seconds. `mark` moves with anything the rest of the page shows, so only then is the rest read again.
    if (!post && path === "inbox") {
      const m = await db.prepare("SELECT (SELECT COALESCE(MAX(seq), 0) FROM log WHERE desk = ?1) AS log, (SELECT COUNT(*) FROM wa_seen WHERE desk = ?1 AND id >= 'failed:' AND id < 'failed;') + (SELECT COUNT(*) FROM wa_sent WHERE desk = ?1 AND status IN ('failed', 'unknown', 'outside_window')) AS lost").bind(id).first<{ log: number; lost: number }>();
      return json({ ...(await inbox(app, id, true)), me: { email, name }, mark: `${m!.log}.${m!.lost}` });
    }
    if (post && !name) throw new Say(409, "Add your name first.");
    const all = deps(app); // no visitor and no address: the demo's shares don't apply to the salon's own staff
    return await staff(app, id, { ...all, limits: { ...all.limits, translations: cfg.wa.perDay }, staff: name }, path, url, post, body, true);
  } catch (e) { return told(path, e); }
}

/** The staff view (SPEC 4.5) of one desk. `real`: the salon's own, where nothing is done to make a demo. */
async function staff(app: App, id: string, d: Deps, path: string, url: URL, post: boolean, body: unknown, real: boolean): Promise<Response> {
  const { db, now } = app;
  if (!post) {
    if (path === "inbox") return json(await inbox(app, id, real));
    if (path === "log") return json({ rows: await readLog(db, id, 500) });
    if (path === "activity") return json(await activity(app, id));
    if (path === "times") { const t = await moveTimes(app, id, url.searchParams.get("ref") ?? ""); if (!t) throw new Say(404, "There is no such appointment."); return json(t); }
    if (path === "chat") { const c = await staffChat(app, id, storedChat(id, url.searchParams.get("id") ?? "")); if (!c) throw new Say(404, "There is no such chat."); return json(c); }
    if (path === "diary") {
      const date = url.searchParams.get("date") || toLocal(app.business.zone, now).date;
      if (!realDate(date)) throw new Say(400, "That date doesn't exist.");
      return json(await diary(app, id, date, real));
    }
    throw new Say(404, "There is nothing here.");
  }
  // What was pressed is saved by now. What couldn't go to a customer in this request goes in the next: the page asks for it (`more`).
  const done = async (value: object) => {
    try { await flush(app, id); } catch (e) { console.error("messages still to go", String(e).slice(0, 200)); return json({ ...value, more: true }); }
    return json(value);
  };
  switch (path) {
    case "take": case "return": case "close": {
      const chat = storedChat(id, read(z.object({ chat: Id }), body).chat), press = { take: takeOver, return: giveBack, close: closeChat }[path];
      if (!(await press(d, { desk: id, chat }, now))) throw new Say(409, path === "take" ? ((c) => (c?.status === "staff" && c.takenBy ? `${c.takenBy} already has this chat.` : "Someone already has this chat, or it is closed."))(await chatOf(db, id, chat)) : "This chat has already moved on. Reload to see it.");
      return done({ ok: true });
    }
    case "seen": {
      const chat = storedChat(id, read(z.object({ chat: Id }), body).chat);
      await db.prepare("UPDATE chats SET staff_seen = COALESCE((SELECT MAX(seq) FROM messages WHERE desk = ?2 AND chat = ?1), 0) WHERE id = ?1 AND desk = ?2").bind(chat, id).run();
      return json({ ok: true });
    }
    case "reply": {
      const r = read(z.object({ chat: Id, text: Typed.pipe(z.string().trim().min(1).max(1000)), anyway: z.string().min(1).max(2000).optional(), id: Once }), body);
      r.chat = storedChat(id, r.chat);
      const chat = await chatOf(db, id, r.chat);
      if (!chat) throw new Say(404, "There is no such chat.");
      if (chat.channel === "wa") {
        const c = await db.prepare("SELECT last_inbound AS heard FROM customers WHERE desk = ? AND id = ?").bind(id, chat.customer).first<{ heard: number }>();
        if (!c || now - c.heard >= WINDOW) return json({ sent: false, warning: "outside_window" });
      }
      // The page names each reply, so one sent again because no answer came back goes once.
      const seen = r.id && `reply:${r.chat}:${r.id}`;
      if (seen && !(await db.prepare("INSERT OR IGNORE INTO wa_seen (desk, id, at) VALUES (?, ?, ?)").bind(id, seen, now).run()).meta.changes) {
        if (await db.prepare("SELECT 1 FROM messages WHERE desk = ? AND chat = ? AND json_extract(body, '$.id') = ?").bind(id, r.chat, r.id).first()) return done({ sent: true });
        // One that stopped before the reply was kept would hold this one back for good.
        if (!(await db.prepare("UPDATE wa_seen SET at = ?3 WHERE desk = ?1 AND id = ?2 AND at <= ?3 - 120").bind(id, seen, now).run()).meta.changes) throw new Say(409, "Your first try is still on its way. Look here again in a moment.");
      }
      const free = async () => { if (seen) await forget(db, id, seen); }; // not sent: it may be tried again
      const out = await reply(d, { desk: id, ...r }, now).catch(async (e) => { await free(); throw e; });
      if (out.sent) return done(out);
      await free();
      return json(out);
    }
    case "answer": {
      const r = read(z.object({ change: Id, agree: z.boolean() }), body);
      return done(await answerRequest(d, { desk: id, changeId: r.change, agree: r.agree }, now));
    }
    case "change": {
      const r = read(z.object({ tool: Id, args: z.record(z.string(), z.unknown()) }), body);
      if (real && r.tool === "take_time") throw new Say(400, "The request couldn't be read."); // the demo's made-up other customer
      return done(await staffChange(d, { desk: id, tool: r.tool, args: r.args }, now));
    }
    case "deliver": await deliver(d, id, now); return done({ ok: true });
    case "reminders": {
      if (real) return json({ sent: await remind(app, id, {}) }); // only those due, each once
      if (!(await take(db, { period: dayUtc(now), who: id, what: "reminders", amount: 1, max: 10 }))) throw new Say(429, "Reminders were sent many times today already.");
      return json({ sent: await remind(app, id, { all: true }) });
    }
    default: throw new Say(404, "There is nothing here.");
  }
}
