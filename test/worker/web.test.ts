// The website's API (SPEC 3, 4.5, 4.9, 10): the visitor is the customer and, in this demo, the staff of their own desk only.
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../shared/helpers.ts";
import { book, browser, chi, HOUR, last, NOW, opened, outs, SITE, slotValue, step, tap, world, type World } from "./app.ts";

let w: World;
beforeEach(async () => { w = world(); await db.prepare("DELETE FROM counters WHERE who = 'all'").run(); });
const count = async (table: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe("opening the demo", () => {
  it("writes nothing for someone who only looks", async () => {
    const before = [await count("desks"), await count("chats"), await count("counters")];
    const b = browser(w), cfg = await b.get("/api/config"), free = await b.get("/api/free");
    expect(cfg.body).toMatchObject({ business: { name: "Osterlea Hair & Beauty", zone: "America/Chicago" }, botCheck: null, demo: true });
    expect(free.body.times.length).toBeGreaterThanOrEqual(3); expect(new Set(free.body.times.map((t: { staff: string }) => t.staff)).size).toBe(free.body.times.length);
    expect([await count("desks"), await count("chats"), await count("counters")]).toEqual(before);
  });
  it("gives a token once, and keeps only its fingerprint", async () => {
    const b = browser(w), r = await b.post("/api/open", { language: "es" });
    expect(r.body.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(r.body).toMatchObject({ status: "assistant", language: "es" }); expect(outs(r).map((o) => o.kind)).toEqual(["hello"]);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM desks WHERE session_hash = ?").bind(b.token).first<{ n: number }>())!.n).toBe(0);
    const again = await b.post("/api/open"); expect(again.body.token).toBeUndefined(); expect(outs(again).map((o) => o.kind)).toEqual(["hello"]);
  });
  it("refuses a request with no token, a wrong one, or from another site", async () => {
    const b = await opened(w);
    expect((await browser(w).get("/api/chat")).status).toBe(401);
    const wrong = browser(w); wrong.token = "A".repeat(43); expect((await wrong.get("/api/chat")).status).toBe(410);
    expect((await b.post("/api/chat", { action: "mine" }, { origin: "https://client.test" })).status).toBe(403);
    expect((await b.post("/api/chat", { action: "mine" }, { origin: "" })).status).toBe(403);
  });
  it("shows a second browser nothing of the first", async () => {
    const a = await opened(w), b = await opened(w);
    const mine = await book(a); await a.post("/api/chat", { action: "person" });
    const chat = (await a.get("/api/staff/inbox")).body.chats[0].id;
    expect((await b.get("/api/staff/inbox")).body.chats.map((c: { id: string }) => c.id)).not.toContain(chat);
    expect((await b.get(`/api/staff/chat?id=${chat}`)).status).toBe(404);
    expect((await b.post("/api/staff/reply", { chat, text: "hi" })).status).toBe(404);
    expect((await b.post("/api/staff/take", { chat })).status).toBe(409);
    expect((await b.get(`/api/calendar?ref=${mine.ref}`)).status).toBe(404);
    expect(JSON.stringify((await b.get("/api/staff/diary?date=2027-01-16")).body)).not.toContain(mine.ref);
  });
  it("limits the desks one visitor can open in a day", async () => {
    const tight = world({ VISITOR_SESSIONS: "2" }), ip = "198.51.100.9";
    for (const status of [200, 200, 429]) expect((await browser(tight, ip).post("/api/open")).status).toBe(status);
  });
  it("asks the bot check before the first write, and only then", async () => {
    const guarded = world({ BOT_CHECK: "turnstile", TURNSTILE_SITEKEY: "1x00000000000000000000AA", TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" });
    let pass = false; guarded.outside = () => Response.json({ success: pass });
    const b = browser(guarded);
    expect((await b.get("/api/config")).body.botCheck).toBe("1x00000000000000000000AA");
    expect((await b.post("/api/open")).status).toBe(403);
    expect((await b.post("/api/open", { bot: "nope" })).status).toBe(403);
    pass = true; expect((await b.post("/api/open", { bot: "ok-token" })).status).toBe(200);
    expect(guarded.sent.at(-1)!.url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const calls = guarded.sent.length; await b.post("/api/open"); expect(guarded.sent.length).toBe(calls);
    guarded.outside = () => new Response("down", { status: 500 }); expect((await browser(guarded).post("/api/open", { bot: "x" })).status).toBe(403);
  });
});

describe("booking over the API", () => {
  it("books by taps with no model call, and puts it in the staff diary and a calendar file", async () => {
    const b = await opened(w), mine = await book(b);
    expect(w.asked).toEqual([]);
    const diary = (await b.get("/api/staff/diary?date=2027-01-16")).body;
    expect(diary.staff.flatMap((s: { bookings: { ref: string; name: string }[] }) => s.bookings).find((x: { ref: string }) => x.ref === mine.ref)).toMatchObject({ name: "Nina", service: "haircut" });
    const ics = await b.get(`/api/calendar?ref=${mine.ref}`);
    expect(ics.headers.get("content-type")).toContain("text/calendar"); expect(ics.body).toContain("DTSTART:20270116T160000Z".slice(0, 17));
  });
  it("takes a typed message through the model", async () => {
    const b = await opened(w); w.replies = [step({ step: "find_times", service: "haircut", date: "2027-01-16" })];
    const r = await b.post("/api/chat", { text: "haircut Saturday?" });
    expect(last(r, "times").slots).toHaveLength(3);
    expect(r.body.messages[0]).toMatchObject({ who: "customer", text: "haircut Saturday?" });
  });
  it("returns only what is new after a number, and never the staff's English copy", async () => {
    const b = await opened(w), first = await b.get("/api/chat"), seq = first.body.messages.at(-1).seq;
    w.replies = [step({ step: "other", language: "es", english: "secret english" })];
    await b.post("/api/chat", { text: "hola que tal hoy" });
    const next = await b.get(`/api/chat?after=${seq}`);
    expect(next.body.messages.every((m: { seq: number }) => m.seq > seq)).toBe(true);
    expect(JSON.stringify(next.body)).not.toContain("secret english"); expect(next.body.language).toBe("es");
  });
  it("switches language from the picker without a model call", async () => {
    const b = await opened(w), r = await tap(b, "language", "ta");
    expect(r.body.language).toBe("ta"); expect(w.asked).toEqual([]);
  });
  it("refuses junk and over-long bodies without a write", async () => {
    const b = await opened(w), before = await count("messages");
    for (const body of [{}, { action: "drop" }, { text: 5 }, { action: "book", value: {} }, []]) expect((await b.post("/api/chat", body)).status, JSON.stringify(body)).toBe(400);
    expect((await b.post("/api/chat", { text: "x".repeat(20_000) })).status).toBe(413);
    expect(await count("messages")).toBe(before);
  });
  it("counts typed messages per visitor, not per desk", async () => {
    const tight = world({ VISITOR_TYPED: "1" }), ip = "198.51.100.77";
    const a = browser(tight, ip); await a.post("/api/open"); tight.replies = [step({})]; await a.post("/api/chat", { text: "one" });
    const b = browser(tight, ip); await b.post("/api/open");
    expect(outs(await b.post("/api/chat", { text: "two" })).map((o) => o.key)).toContain("typed_limit");
  });
  it("starts again with a fresh desk on reset", async () => {
    const b = await opened(w); await book(b); const old = b.token;
    expect((await b.post("/api/reset")).status).toBe(200);
    expect((await b.get("/api/chat")).status).toBe(410);
    b.token = ""; await b.post("/api/open"); expect(b.token).not.toBe(old);
    expect((await tap(b, "mine")).body.messages.at(-1).out).toMatchObject({ kind: "mine", items: [] });
  });
  it("keeps one request under the free plan's 50 database queries", async () => {
    const b = await opened(w);
    await tap(b, "book", "full_color");
    const times = last(await tap(b, "day", "2027-01-19"), "days");
    const card = await tap(b, "time", slotValue(times.slots.at(-1)));
    const done = await tap(b, "confirm", last(card, "card").changeId);
    for (const r of [card, done]) { const q = Number(/(\d+) queries/.exec(r.headers.get("server-timing") ?? "")?.[1]); expect(q).toBeGreaterThan(0); expect(q).toBeLessThanOrEqual(50); }
  });
});

describe("the staff side", () => {
  it("is refused unless the demo switch is on", async () => {
    for (const STAFF_PAGES of ["", "off", "yes"]) {
      const shut = world({ STAFF_PAGES }), b = await opened(shut);
      for (const path of ["inbox", "diary?date=2027-01-16", "log", "chat?id=x"]) expect((await b.get(`/api/staff/${path}`)).status, path).toBe(403);
      for (const path of ["take", "reply", "answer", "change", "reminders"]) expect((await b.post(`/api/staff/${path}`, { chat: "x" })).status, path).toBe(403);
    }
  });
  it("lists a waiting chat with what is unread, and clears it when opened", async () => {
    const b = await opened(w); await tap(b, "person");
    let [c] = (await b.get("/api/staff/inbox")).body.chats;
    expect(c).toMatchObject({ status: "waiting", channel: "web", name: "Nina", reason: "asked" }); expect(c.unread).toBeGreaterThan(0);
    const chat = await b.get(`/api/staff/chat?id=${c.id}`); expect(chat.body.messages.length).toBeGreaterThan(0);
    await b.post("/api/staff/seen", { chat: c.id });
    [c] = (await b.get("/api/staff/inbox")).body.chats; expect(c.unread).toBe(0);
  });
  it("takes over, replies, hands back and closes; a second take is told", async () => {
    const b = await opened(w); await tap(b, "person"); const [{ id: chat }] = (await b.get("/api/staff/inbox")).body.chats;
    expect((await b.post("/api/staff/reply", { chat, text: "hi" })).body).toMatchObject({ sent: false, warning: "not_with_staff" });
    expect((await b.post("/api/staff/take", { chat })).status).toBe(200);
    expect((await b.post("/api/staff/take", { chat })).status).toBe(409);
    expect((await b.post("/api/staff/reply", { chat, text: "Hello, this is Dana." })).body.sent).toBe(true);
    expect((await b.get("/api/chat")).body.messages.at(-1)).toMatchObject({ who: "staff", text: "Hello, this is Dana." });
    expect((await b.post("/api/staff/return", { chat })).status).toBe(200);
    expect((await b.post("/api/staff/return", { chat })).status).toBe(409);
    expect((await b.post("/api/staff/close", { chat })).status).toBe(200);
    expect((await b.post("/api/staff/close", { chat })).status).toBe(409);
    expect((await b.get("/api/chat")).body.status).toBe("closed");
  });
  it("answers a late request, and the customer hears", async () => {
    const early = world({}, chi(16, "00:00") - 20 * HOUR), b = await opened(early); // booked while still free to change
    const mine = await book(b, "haircut", "2027-01-16");
    early.app.now = chi(15, "18:00");
    await tap(b, "cancel", mine.ref);
    last(await tap(b, "send"), "say");
    const [req] = (await b.get("/api/staff/inbox")).body.requests;
    expect(req).toMatchObject({ kind: "cancel", items: [{ ref: mine.ref }], name: "Nina" });
    expect((await b.post("/api/staff/answer", { change: req.change, agree: true })).body.ok).toBe(true);
    expect(last(await b.get("/api/chat"), "done")).toMatchObject({ what: "cancelled" });
    expect((await b.get("/api/staff/inbox")).body.requests).toEqual([]);
  });
  it("changes the diary by hand, only with a staff tool", async () => {
    const b = await opened(w), mine = await book(b);
    expect((await b.post("/api/staff/change", { tool: "cancel", args: { ref: mine.ref } })).body.ok).toBe(false);
    expect((await b.post("/api/staff/change", { tool: "staff_cancel", args: { ref: mine.ref } })).body.ok).toBe(true);
    expect(last(await b.get("/api/chat"), "done")).toMatchObject({ what: "cancelled_by_staff" });
    expect((await b.get("/api/staff/log")).body.rows.length).toBeGreaterThan(0);
  });
  it("outlines the times on offer for five minutes", async () => {
    const b = await opened(w); const offered = last(await tap(b, "book", "haircut"), "times").slots;
    const on = async () => (await b.get("/api/staff/diary?date=2027-01-15")).body.staff.flatMap((s: { id: string; offered: { start: number; choosing: boolean }[] }) => s.offered.map((o) => ({ staff: s.id, ...o })));
    expect((await on()).map((o: { start: number }) => o.start).sort()).toEqual(offered.map((s: { start: number }) => s.start).sort());
    await tap(b, "time", slotValue(offered[0]));
    expect(await on()).toMatchObject([{ start: offered[0].start, choosing: true }]);
    w.app.now = NOW + 301; expect(await on()).toEqual([]);
  });
  it("sends a reminder from the booking as it stands now, none for a cancelled one", async () => {
    const b = await opened(w), mine = await book(b);
    expect((await b.post("/api/staff/reminders")).body.sent).toBe(1);
    expect(last(await b.get("/api/chat"), "reminder").items).toMatchObject([{ ref: mine.ref, start: mine.start }]);
    await b.post("/api/staff/change", { tool: "staff_cancel", args: { ref: mine.ref } });
    expect((await b.post("/api/staff/reminders")).body.sent).toBe(0);
  });
});

describe("headers", () => {
  it("lets only listed sites frame the widget, and nobody the rest", async () => {
    const b = browser(w);
    expect((await b.get("/widget")).headers.get("content-security-policy")).toContain("frame-ancestors 'self' https://client.test");
    for (const path of ["/", "/api/config", "/nowhere"]) expect((await b.get(path)).headers.get("content-security-policy"), path).toContain("frame-ancestors 'none'");
    const r = await b.get("/api/config");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff"); expect(r.headers.get("cache-control")).toBe("no-store");
    expect(SITE).toBe("https://booking.test"); expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("stops with the setting's name when a limit is missing", () => expect(() => world({ VISITOR_TYPED: "" })).toThrow(/VISITOR_TYPED/));
});

describe("clean-up", () => {
  it("deletes every row of a desk that closed, keeps daily counts without words, and leaves the live one", async () => {
    const then = Math.floor(Date.now() / 1000) - 30 * HOUR, old = world({}, then), b = await opened(old);
    await tap(b, "book", "haircut"); await tap(b, "person");
    const t = last(await tap(b, "more"), "days"); const c = last(await tap(b, "time", slotValue(t.slots[0])), "card"); await tap(b, "confirm", c.changeId);
    const desk = (await db.prepare("SELECT desk FROM chats ORDER BY rowid DESC LIMIT 1").first<{ desk: string }>())!.desk;
    const live = world({}, Math.floor(Date.now() / 1000)), keep = await opened(live);
    await opened(live); // any new visit clears old desks
    for (const table of ["desks WHERE id", "chats WHERE desk", "messages WHERE desk", "records WHERE desk", "changes WHERE desk", "log WHERE desk", "tasks WHERE desk", "customers WHERE desk"])
      expect((await db.prepare(`SELECT COUNT(*) AS n FROM ${table} = ?`).bind(desk).first<{ n: number }>())!.n, table).toBe(0);
    expect((await keep.get("/api/chat")).status).toBe(200);
    const stats = (await db.prepare("SELECT what, n FROM stats").all<{ what: string; n: number }>()).results;
    expect(Object.fromEntries(stats.map((s) => [s.what, s.n]))).toMatchObject({ "chat_web": 1, "language_en": 1, "booked": 1, "handed_over": 1 });
  });
});

describe("the same message sent twice", () => {
  it("is taken once, on the website and on the phone", async () => {
    const b = browser(w);
    await b.post("/api/open");
    for (const [path, body] of [["/api/chat", { text: "Talk to a person", id: "one" }], ["/api/phone", { text: "Talk to a person", id: "two" }]] as const) {
      expect([path, (await b.post(path, body)).status]).toEqual([path, 200]);
      const before = await count("messages");
      expect([path, (await b.post(path, body)).status]).toEqual([path, 409]);
      expect([path, await count("messages")]).toEqual([path, before]);
    }
  });
});
