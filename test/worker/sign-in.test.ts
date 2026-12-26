// Staff sign-in (SPEC 4.11): who gets in, what they reach, and that a visitor of the demo never does. Cloudflare Access is a stand-in (sign-in.ts).
import { describe, expect, it } from "vitest";
import { handle } from "../../src/app.ts";
import { configOf } from "../../src/config.ts";
import { db } from "../shared/helpers.ts";
import { browser, chi, HOUR, opened, SITE, tap, VARS, type Answer } from "./app.ts";
import { ask, AUD, from, ids, newKey, press, salon, signed, staffMember, text, writes, type Salon } from "./sign-in.ts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const waiting = async (s: Salon, name = "Priya") => { const who = from(); await writes(s, who, text("person"), name); return who; };
const status = async (r: Promise<Answer>) => (await r).status;

describe("who gets in", () => {
  it("lets in someone Cloudflare Access has signed in, and knows them by their email", async () => {
    const s = salon(), dana = await staffMember(s, "Dana@Example.com", null), me = await dana.get("me");
    expect(me.status).toBe(200); expect(me.body).toMatchObject({ email: "dana@example.com", name: "" });
    expect(me.headers.get("cache-control")).toBe("no-store");
  });
  it("refuses a request with no token, or with one anywhere but Access's own header", async () => {
    const s = salon(), token = await signed(s.key, s.claims("dana@example.com"));
    expect(await status(ask(s, "", "GET", "/staff/api/me"))).toBe(401);
    expect(await status(ask(s, "", "GET", "/staff/api/me", undefined, { cookie: `CF_Authorization=${token}` }))).toBe(401);
    expect(await status(ask(s, "", "GET", "/staff/api/me", undefined, { authorization: `Bearer ${token}` }))).toBe(401);
  });
  it("refuses every token that is not whole, ours, and in its time", async () => {
    const s = salon(), other = await newKey(s.key.kid), now = s.app.now, good = s.claims("dana@example.com") as Record<string, unknown>;
    const without = (k: string) => { const c = { ...good }; delete c[k]; return c; };
    const [h, , sig] = (await signed(s.key, good)).split("."), forged = `${h}.${btoa(JSON.stringify({ ...good, email: "owner@example.com" })).replace(/=+$/, "")}.${sig}`;
    const bad: Record<string, string> = {
      "another key under our key's name": await signed(other, good), "a changed email": forged, "an unknown key": await signed(await newKey(), good),
      "no algorithm": await signed(s.key, good, { alg: "none" }), "a shared-secret algorithm": await signed(s.key, good, { alg: "HS256" }), "a key it brings itself": await signed(other, good, { jwk: other.jwk, jku: "https://evil.example/keys" }),
      "another app": await signed(s.key, { ...good, aud: ["b".repeat(64)] }), "no app": await signed(s.key, without("aud")), "another team": await signed(s.key, { ...good, iss: "https://evil.cloudflareaccess.com" }),
      "out of time": await signed(s.key, { ...good, exp: now }), "no end": await signed(s.key, without("exp")), "an end that is not a number": await signed(s.key, { ...good, exp: "9999999999" }), "not begun": await signed(s.key, { ...good, nbf: now + 120 }),
      "the team's own session token": await signed(s.key, { ...good, type: "org" }), "a program's token, with no person": await signed(s.key, { ...without("email"), common_name: "x.access" }), "an email that is not text": await signed(s.key, { ...good, email: ["dana@example.com"] }),
      "junk": "a.b.c", "two parts": "a.b", "very long": "a".repeat(20_000),
    };
    for (const [why, token] of Object.entries(bad)) for (const [method, path, body] of [["GET", "me"], ["GET", "inbox"], ["POST", "reminders", {}]] as const) expect(await status(ask(s, token, method, `/staff/api/${path}`, body)), `${why}, ${path}`).toBe(401);
    expect(await status(ask(s, await signed(s.key, { ...good, aud: AUD }), "GET", "/staff/api/me")), "the app named as plain text").toBe(200);
  });
  it("stops at the moment the sign-in ends", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com");
    s.app.now += 3599; expect((await dana.get("inbox")).status).toBe(200);
    s.app.now += 1; expect((await dana.get("inbox"))).toMatchObject({ status: 401, body: { error: "You're signed out. Sign in again." } });
  });
  it("asks for the team's keys once, follows a change of keys, and does not ask again for every made-up one", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com");
    await dana.get("me"); await dana.get("inbox"); expect(s.asked4keys()).toBe(1);
    const next = await newKey(); s.keys = [next, s.key]; s.app.now += 61;
    expect(await status(ask(s, await signed(next, s.claims("dana@example.com")), "GET", "/staff/api/me"))).toBe(200); expect(s.asked4keys()).toBe(2);
    const made = await newKey(), token = await signed(made, s.claims("dana@example.com"));
    for (let i = 0; i < 5; i++) expect(await status(ask(s, token, "GET", "/staff/api/me"))).toBe(401);
    expect(s.asked4keys()).toBe(2);
  });
  it("lets nobody in when the keys can't be read, and says so; those already read still work", async () => {
    const s = salon(); s.down = true;
    const token = await signed(s.key, s.claims("dana@example.com"));
    expect(await ask(s, token, "GET", "/staff/api/me")).toMatchObject({ status: 503, body: { error: "Your sign-in couldn't be checked just now. Try again in a minute." } });
    s.down = false; expect(await status(ask(s, token, "GET", "/staff/api/me"))).toBe(200);
    s.down = true; s.app.now += 3000; expect(await status(ask(s, token, "GET", "/staff/api/me"))).toBe(200);
  });
  it("is not there at all until a sign-in is set", async () => {
    const s = salon({ ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" }), token = await signed(s.key, s.claims("dana@example.com"));
    for (const path of ["/staff", "/staff/api/me", "/staff/api/inbox"]) expect(await status(ask(s, token, "GET", path)), path).toBe(404);
    expect(s.asked4keys()).toBe(0);
  });
  it("refuses a change asked for by another site, though the browser would sign it", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com");
    for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }] as Record<string, string>[]) expect((await dana.post("name", { name: "Eve" }, headers)).status, JSON.stringify(headers)).toBe(403);
    expect((await dana.get("me")).body.name).toBe("Dana");
  });
});

describe("the settings", () => {
  const cfg = (more: Record<string, string>) => configOf({ ...VARS, ...more });
  it("take only a Cloudflare Access address with its app, and stop on half of them", () => {
    expect(cfg({}).signIn).toBeNull();
    expect(cfg({ ACCESS_TEAM_DOMAIN: "https://my-team.cloudflareaccess.com/", ACCESS_AUD: AUD }).signIn).toEqual({ team: "https://my-team.cloudflareaccess.com", aud: AUD });
    for (const more of [{ ACCESS_TEAM_DOMAIN: "https://my-team.cloudflareaccess.com" }, { ACCESS_AUD: AUD }] as Record<string, string>[]) expect(() => cfg(more)).toThrow(/ACCESS_TEAM_DOMAIN and ACCESS_AUD/);
    for (const team of ["https://evil.example", "http://my-team.cloudflareaccess.com", "https://my-team.cloudflareaccess.com.evil.example", "https://evil.example/.cloudflareaccess.com", "https://a" + "@my-team.cloudflareaccess.com", "my-team"]) expect(() => cfg({ ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: AUD }), team).toThrow(/ACCESS_TEAM_DOMAIN/);
  });
  it("take a stand-in on this computer only when the whole app runs on this computer", () => {
    const local = { ACCESS_TEAM_DOMAIN: "http://127.0.0.1:8788", ACCESS_AUD: "stand-in" };
    expect(cfg({ ...local, SITE: "http://127.0.0.1:8788" }).signIn).toEqual({ team: "http://127.0.0.1:8788", aud: "stand-in" });
    expect(() => cfg(local)).toThrow(/ACCESS_TEAM_DOMAIN/);
    expect(() => cfg({ ...local, ACCESS_TEAM_DOMAIN: "http://192.168.1.9:8788", SITE: "http://127.0.0.1:8788" })).toThrow(/ACCESS_TEAM_DOMAIN/);
  });
});

describe("the connected number's chats", () => {
  it("open for staff who signed in: read, take over, reply on WhatsApp, hand back, close", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"); await waiting(s);
    const [c] = (await dana.get("inbox")).body.chats; expect(c).toMatchObject({ name: "Priya", channel: "wa", status: "waiting", reason: "asked" });
    expect((await dana.get(`chat?id=${c.id}`)).body.messages.find((m: Any) => m.who === "customer")).toMatchObject({ text: "person" });
    expect((await dana.post("take", { chat: c.id })).status).toBe(200);
    s.sent.length = 0; expect((await dana.post("reply", { chat: c.id, text: "Hello, this is Dana." })).body).toEqual({ sent: true });
    expect(s.sent.map((x) => [x.url, x.body.text?.body])).toEqual([["https://graph.facebook.com/v27.0/P1/messages", "Hello, this is Dana."]]);
    expect((await dana.get(`chat?id=${c.id}`)).body.messages.at(-1)).toMatchObject({ who: "staff", text: "Hello, this is Dana.", by: "Dana" });
    expect((await dana.post("return", { chat: c.id })).status).toBe(200); expect((await dana.post("close", { chat: c.id })).status).toBe(200);
  });
  it("never open for a visitor of the demo, whatever they send", async () => {
    const s = salon(); await waiting(s); const dana = await staffMember(s, "dana@example.com"), [{ id: chat }] = (await dana.get("inbox")).body.chats;
    const b = await opened(s);
    for (const path of ["me", "inbox", "diary", "activity", "log", `chat?id=${chat}`]) expect((await b.get(`/staff/api/${path}`)).status, path).toBe(401);
    for (const path of ["take", "reply", "return", "close", "seen", "answer", "change", "reminders", "name"]) expect((await b.post(`/staff/api/${path}`, { chat, text: "x", name: "Eve" })).status, path).toBe(401);
    expect((await b.get("/api/staff/inbox")).body.chats.map((c: Any) => c.id)).not.toContain(chat);
    expect((await b.get(`/api/staff/chat?id=${chat}`)).status).toBe(404); expect((await b.post("/api/staff/take", { chat })).status).toBe(409);
    for (const token of [`business:${s.desk}`, s.desk, `${s.desk}${"x".repeat(20)}`]) { const eve = browser(s); eve.token = token; expect([401, 410]).toContain((await eve.get("/api/chat")).status); }
  });
  it("a staff sign-in opens the salon's own desk and no visitor's", async () => {
    const s = salon(), b = await opened(s), dana = await staffMember(s, "dana@example.com"); await tap(b, "person");
    const theirs = (await b.get("/api/staff/inbox")).body.chats.map((c: Any) => c.id), mine = (await b.get("/api/chat")).body.chat; expect(theirs).toContain(mine);
    expect((await dana.get("inbox")).body.chats).toEqual([]); expect((await dana.get(`chat?id=${mine}`)).status).toBe(404); expect((await dana.post("close", { chat: mine })).status).toBe(409);
  });
  it("works before anyone has written, with an empty inbox", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com");
    expect((await dana.get("inbox")).body).toMatchObject({ chats: [], requests: [], me: { email: "dana@example.com", name: "Dana" } }); expect((await dana.get("diary?date=2027-01-16")).body.staff.length).toBe(4); expect((await dana.get("activity")).status).toBe(200);
  });
  it("is not shut by the demo's daily limits", async () => {
    const s = salon({ DAILY_ROWS_WRITTEN: "0", VISITOR_ROWS_WRITTEN: "0", STAFF_PAGES: "off" }), dana = await staffMember(s, "dana@example.com"); await waiting(s);
    const [{ id: chat }] = (await dana.get("inbox")).body.chats; expect((await dana.post("take", { chat })).status).toBe(200);
  });
  it("translates more staff replies a day than one visitor of the demo gets", async () => {
    const s = salon({ VISITOR_TRANSLATIONS: "1" }), dana = await staffMember(s, "dana@example.com"), who = from();
    s.replies = [JSON.stringify({ step: "other", service: "", staff: "", date: "", earliest: "", latest: "", reference: "", language: "es", english: "I want to talk to a person please" })];
    await writes(s, who, text("Quiero hablar con una persona por favor")); await writes(s, who, press("person"));
    const [{ id: chat }] = (await dana.get("inbox")).body.chats; await dana.post("take", { chat });
    for (const said of ["Uno", "Dos", "Tres"]) { s.replies = [said]; s.sent.length = 0; await dana.post("reply", { chat, text: "One" }); expect(s.sent.at(-1)!.body.text.body).toBe(said); }
  });
  it("keeps one request under the free plan's 50 database queries", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = from();
    await writes(s, who, press("book|haircut")); const time = ids(s.sent.map((x) => x.body)).find((i) => i.startsWith("time|")); expect(time, JSON.stringify(ids(s.sent.map((x) => x.body)))).toBeDefined();
    const card = await writes(s, who, press(time!)); await writes(s, who, press(ids(card).find((i) => i.startsWith("confirm|"))!));
    const day = async (d: number) => (await dana.get(`diary?date=2027-01-${d}`)).body.staff.flatMap((p: Any) => p.bookings).find((x: Any) => x.yours);
    const mine = (await Promise.all([15, 16, 17, 19].map(day))).find(Boolean); expect(mine?.name).toBe("Priya");
    const slots = await dana.get(`times?ref=${mine.ref}`), to = slots.body.slots[0];
    const moved = await dana.post("change", { tool: "staff_move", args: { moves: [{ ref: mine.ref, staff: to.staff, start: to.start }] } }); expect(moved.body.ok).toBe(true);
    for (const r of [slots, moved, await dana.get("inbox"), await dana.get("activity")]) { const q = Number(/(\d+) queries/.exec(r.headers.get("server-timing") ?? "")?.[1]); expect(q).toBeGreaterThan(0); expect(q).toBeLessThanOrEqual(50); }
  });
});

describe("who did what", () => {
  it("asks for a name once, and until then only lets them look", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com", null); await waiting(s);
    const [{ id: chat }] = (await dana.get("inbox")).body.chats;
    expect(await dana.post("take", { chat })).toMatchObject({ status: 409, body: { error: "Add your name first." } });
    for (const name of ["", "   ", "x".repeat(41), 5, "\u202e\u200b"]) expect((await dana.post("name", { name })).status, JSON.stringify(name)).toBe(400);
    expect((await dana.post("name", { name: "  Dana  " })).body).toMatchObject({ name: "Dana" }); expect((await dana.get("me")).body.name).toBe("Dana");
    expect((await dana.post("take", { chat })).status).toBe(200);
  });
  it("lets no two people use one name, so a name in the list is one person", async () => {
    const s = salon(); await staffMember(s, "dana@example.com"); const mei = await staffMember(s, "mei@example.com", null);
    for (const name of ["Dana", "dana", " DANA ", "Staff", "assistant"]) expect(await mei.post("name", { name }), name).toMatchObject({ status: 409, body: { error: "That name is taken. Add an initial or a last name." } });
    expect((await mei.post("name", { name: "Mei" })).status).toBe(200);
    expect((await (await staffMember(s, "dana@example.com", null)).post("name", { name: "Dana" })).status).toBe(200);
  });
  it("shows whose press each was, in the inbox and in the activity list, and a new name leaves the old lines alone", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), mei = await staffMember(s, "mei@example.com", "Mei"); await waiting(s);
    const [{ id: chat }] = (await dana.get("inbox")).body.chats; await dana.post("take", { chat });
    expect((await mei.get("inbox")).body.chats[0]).toMatchObject({ status: "staff", takenBy: "Dana" }); expect((await mei.get(`chat?id=${chat}`)).body.takenBy).toBe("Dana");
    expect(await mei.post("take", { chat })).toMatchObject({ status: 409, body: { error: "Dana already has this chat." } });
    expect((await mei.post("reply", { chat, text: "Mei here." })).body).toEqual({ sent: true });
    await dana.post("name", { name: "Dana K" }); await dana.post("close", { chat });
    const rows = (await mei.get("activity")).body.rows.map((r: Any) => `${r.who}: ${r.what}`);
    for (const said of ["Dana: Took over the chat", "Mei: Replied", "Dana: Changed their name to Dana K", "Dana K: Closed the chat"]) expect(rows).toContain(said);
  });
  it("clears who has a chat once it goes back to the assistant", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"); await waiting(s); const [{ id: chat }] = (await dana.get("inbox")).body.chats;
    await dana.post("take", { chat }); await dana.post("return", { chat }); expect((await dana.get("inbox")).body.chats[0]).toMatchObject({ status: "assistant", takenBy: "" });
  });
  it("puts the person's name on a change by hand and on an answer to a late request", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = from(); s.app.now = chi(15, "10:00") - 26 * HOUR;
    dana.token = await signed(s.key, s.claims("dana@example.com", { exp: s.app.now + 40 * HOUR }));
    await writes(s, who, press("book|haircut")); const time = ids(s.sent.map((x) => x.body)).find((i) => i.startsWith("time|"))!; const card = await writes(s, who, press(time)); await writes(s, who, press(ids(card).find((i) => i.startsWith("confirm|"))!));
    const all = async () => (await Promise.all([14, 15, 16].map((d) => dana.get(`diary?date=2027-01-${d}`)))).flatMap((r) => r.body.staff.flatMap((p: Any) => p.bookings)).filter((x: Any) => x.yours);
    const [mine] = await all(); s.app.now = mine.start - 5 * HOUR; s.sent.length = 0;
    await writes(s, who, press(`cancel|${mine.ref}`)); await writes(s, who, press("send"));
    const [r] = (await dana.get("inbox")).body.requests; expect(r).toMatchObject({ kind: "cancel", name: "Priya" });
    expect((await dana.post("answer", { change: r.change, agree: true })).body.ok).toBe(true); expect(await all()).toEqual([]);
    expect((await dana.get("activity")).body.rows.filter((x: Any) => x.who === "Dana").map((x: Any) => x.what).join(" | ")).toMatch(/Haircut/);
  });
  it("sees nothing of this in the demo: its staff stay \"Staff\"", async () => {
    const s = salon(), b = await opened(s); await tap(b, "person"); const chat = (await b.get("/api/chat")).body.chat; await b.post("/api/staff/take", { chat });
    expect((await b.get("/api/staff/activity")).body.rows.filter((r: Any) => r.what === "Took over the chat").map((r: Any) => r.who)).toEqual(["Staff"]);
  });
});

describe("what only the demo does", () => {
  it("giving a time away to a made-up customer is refused", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com");
    expect((await dana.post("change", { tool: "take_time", args: { ref: "ABCDEFGH", service: "haircut", staff: "dana", start: chi(16, "15:00") } })).status).toBe(400);
  });
  it("the reminders button sends each reminder that is due, once", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = from();
    await writes(s, who, press("book|haircut")); const time = ids(s.sent.map((x) => x.body)).find((i) => i.startsWith("time|"))!; const card = await writes(s, who, press(time)); await writes(s, who, press(ids(card).find((i) => i.startsWith("confirm|"))!));
    const start = Number(time.split("|")[2]); dana.token = await signed(s.key, s.claims("dana@example.com", { exp: start, nbf: 0 }));
    s.app.now = start - 30 * HOUR; expect((await dana.post("reminders")).body).toEqual({ sent: 0 });
    s.app.now = start - 20 * HOUR; expect((await dana.post("reminders")).body).toEqual({ sent: 1 }); expect((await dana.post("reminders")).body).toEqual({ sent: 0 });
  });
});
