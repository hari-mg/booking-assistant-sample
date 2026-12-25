// One test for each fault the fresh review of the two channels found (2026-12-23).
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../../src/app.ts";
import { staffChange } from "../../src/chat/desk.ts";
import { deps } from "../../src/context.ts";
import { sweep } from "../../src/desks.ts";
import { metered } from "../../src/shared/limits.ts";
import { flush } from "../../src/wa/send.ts";
import { db } from "../shared/helpers.ts";
import { browser, HOUR, last, opened, SITE, step, tap, world, type Browser, type World } from "./app.ts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let w: World, n = 0;
// The connected number's desk is one and the same for every test, so each starts it clean.
beforeEach(async () => {
  w = world();
  await db.batch(["counters", "messages", "chats", "wa_sent", "wa_seen", "customers"].map((t) => db.prepare(`DELETE FROM ${t}`)));
  await db.prepare("UPDATE desks SET expires_at = 1 WHERE id = 'business'").run();
  await sweep(db, w.app.now, 100);
});

const post = (value: object, to = w) => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "P1" }, ...value } }] }] });
  return handle(new Request(`${SITE}/webhook/whatsapp`, { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", "test-app-secret").update(body).digest("hex")}` } }), to.app);
};
const sender = () => `US.r${++n}${crypto.randomUUID().slice(0, 6)}`.replaceAll("-", "");
const message = (from: string, more: object, at = w.app.now) => ({ from_user_id: from, id: `wamid.in-${++n}-${crypto.randomUUID()}`, timestamp: String(at), ...more });
const text = (body: string) => ({ type: "text", text: { body } });
const press = (id: string) => { const kind = id.startsWith("book|") || id.startsWith("day|") ? "list_reply" : "button_reply"; return { type: "interactive", interactive: { type: kind, [kind]: { id, title: "x" } } }; };
/** Sends one message a few seconds after the last, and returns what went back to Meta because of it. */
async function say(from: string, more: object, to = w): Promise<Any[]> {
  to.app.now += 5;
  const before = to.sent.length;
  expect((await post({ messages: [message(from, more, to.app.now)] }, to)).status).toBe(200);
  await to.flush();
  return to.sent.slice(before).map((s) => s.body);
}
const idsOf = (p: Any): string[] => p.interactive?.action.buttons?.map((b: Any) => b.reply.id) ?? p.interactive?.action.sections.flatMap((s: Any) => s.rows.map((r: Any) => r.id)) ?? [];
const bodyOf = (p: Any): string => p.text?.body ?? p.interactive?.body.text ?? "";
const all = (sent: Any[]) => sent.map(bodyOf).join(" | ");
const idFor = (sent: Any[], prefix: string) => { const id = sent.flatMap(idsOf).find((i) => i.startsWith(prefix)); expect(id, JSON.stringify(sent)).toBeDefined(); return id!; };
/** Up to the card for a haircut on a given day, not yet confirmed. */
async function cardFor(from: string, day = "2027-01-19"): Promise<{ confirm: string; time: string }> {
  await say(from, press("book|haircut"));
  const time = idFor(await say(from, press(`day|${day}`)), "time|");
  return { confirm: idFor(await say(from, press(time)), "confirm|"), time };
}
const booked = async (from: string) => (await db.prepare("SELECT COUNT(*) AS n FROM records WHERE desk = 'business' AND kind = 'booking' AND field = 'customer' AND value = ?").bind(`wa:${from}`).first<{ n: number }>())!.n;

describe("a typed yes on WhatsApp books only a card the customer had", () => {
  async function upToTime(from: string): Promise<string> {
    await say(from, press("book|haircut"));
    return idFor(await say(from, press("day|2027-01-19")), "time|");
  }
  it("not one Meta refused; it is sent again, and the next yes books it", async () => {
    const from = sender(), time = await upToTime(from), ok = w.outside;
    w.outside = () => new Response("no", { status: 400 });
    await say(from, press(time));
    w.outside = ok;
    const again = await say(from, text("ok"));
    expect(await booked(from)).toBe(0); expect(again.flatMap(idsOf).join()).toContain("confirm|");
    expect(all(await say(from, text("ok")))).toContain("Booked.");
  });
  it("not one that wasn't there yet when they wrote: a time and ok in one delivery", async () => {
    const from = sender(), time = await upToTime(from);
    w.app.now += 5;
    const both = { messages: [message(from, press(time)), message(from, text("ok"))] };
    for (let i = 0; i < 2; i++) { await post(both); await w.flush(); w.app.now += 30; }
    expect(await booked(from)).toBe(0);
  });
  it("not one sent after a yes that arrives late", async () => {
    const from = sender(), time = await upToTime(from), early = w.app.now;
    await say(from, press(time));
    w.app.now += 600;
    await post({ messages: [message(from, text("ok"), early)] }); await w.flush();
    expect(await booked(from)).toBe(0);
  });
});

describe("a delivery with several messages", () => {
  async function counted(value: object): Promise<{ status: number; queries: number }> {
    const real = w.app.db, m = metered(real); w.app.db = m.db;
    const r = await post(value); await w.flush(); w.app.db = real;
    return { status: r.status, queries: m.queries() };
  }
  it("loses none: one is handled a request, and Meta is asked to send the rest again", async () => {
    const three = [sender(), sender(), sender()], value = { messages: three.map((from) => message(from, press("book|haircut"))) };
    const seen: number[] = [], queries: number[] = [];
    for (let i = 0; i < 3; i++) { const r = await counted(value); seen.push(r.status); queries.push(r.queries); w.app.now += 30; }
    expect(seen).toEqual([503, 503, 200]);
    expect(Math.max(...queries), queries.join()).toBeLessThanOrEqual(50);
    expect(new Set(w.sent.map((s) => s.body.recipient))).toEqual(new Set(three));
  });
  it("takes many delivery reports and a message in one request", async () => {
    const statuses = Array.from({ length: 60 }, (_, i) => ({ id: `wamid.none-${i}`, status: "delivered" }));
    const r = await counted({ statuses, messages: [message(sender(), press("book|haircut"))] });
    expect(r.status).toBe(200); expect(r.queries).toBeLessThanOrEqual(50); expect(w.sent.length).toBeGreaterThan(0);
  });
});

describe("one Confirm when others hold the same time", () => {
  it("stays under 50 queries and answers, and the others are told when they press", async () => {
    const four = [sender(), sender(), sender(), sender()], cards: { confirm: string; time: string }[] = [];
    for (const from of four) cards.push(await cardFor(from));
    expect(new Set(cards.map((c) => c.time)).size).toBe(1); // the same time for all four
    const real = w.app.db, m = metered(real); w.app.db = m.db;
    const sent = await say(four[0]!, press(cards[0]!.confirm)); w.app.db = real;
    expect(all(sent)).toContain("Booked."); expect(m.queries()).toBeLessThanOrEqual(50);
    const late = await say(four[1]!, press(cards[1]!.confirm));
    expect(await booked(four[1]!)).toBe(0); expect(late.flatMap(idsOf).join()).toContain("time|");
  });
});

describe("limits that cost money", () => {
  it("counts staff translations per visitor", async () => {
    w = world({ VISITOR_TRANSLATIONS: "2" });
    const b = await opened(w);
    await tap(b, "language", "es"); await tap(b, "person");
    const chat = (await b.get("/api/staff/inbox")).body.chats[0].id;
    await b.post("/api/staff/take", { chat });
    w.replies = ["Hola uno.", "Hola dos.", "Hola tres."];
    for (const t of ["Hello one.", "Hello two.", "Hello three."]) expect((await b.post("/api/staff/reply", { chat, text: t })).body.sent).toBe(true);
    expect(w.asked).toHaveLength(2);
    expect(JSON.stringify((await b.get("/api/chat")).body)).toContain("not_translated");
  });
  it("is not reset by changing the browser's name", async () => {
    w = world({ VISITOR_TYPED: "2" });
    const b = await opened(w);
    w.replies = Array(20).fill(step({ step: "other" }));
    for (let i = 0; i < 10; i++) await b.post("/api/chat", { text: `hello number ${i}` }, { "user-agent": `agent-${i}` });
    expect(w.asked).toHaveLength(6); // two a browser, and three browsers' worth an address
  });
  it("nor is the number of desks", async () => {
    w = world({ VISITOR_SESSIONS: "1" });
    const ip = "198.51.100.77", seen: number[] = [];
    for (let i = 0; i < 4; i++) seen.push((await browser(w, ip).post("/api/open", {}, { "user-agent": `a${i}` })).status);
    expect(seen).toEqual([200, 200, 200, 429]);
  });
  it("stops answering one WhatsApp sender, and then everyone, at the day's cap", async () => {
    w = world({ WA_SENDER_DAILY: "3", WA_DAILY: "5" });
    const a = sender(), counts: boolean[] = [], answered = async (from: string) => { const sent = await say(from, press("mine")); return sent.length > 0 && !all(sent).includes("tomorrow"); };
    for (let i = 0; i < 6; i++) counts.push(await answered(a));
    expect(counts).toEqual([true, true, true, false, false, false]);
    const others: boolean[] = [];
    for (let i = 0; i < 4; i++) others.push(await answered(sender()));
    expect(others).toEqual([true, true, false, false]);
  });
});

describe("the connected number's chats", () => {
  it("are cleared a day after their last message, keeping only who has an appointment coming", async () => {
    const quiet = sender(), coming = sender();
    await say(quiet, press("mine"));
    const c = await cardFor(coming); await say(coming, press(c.confirm));
    w.app.now += 25 * HOUR;
    await opened(w); // any new visit clears old data
    expect((await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE desk = 'business'").first<Any>()).n).toBe(0);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM wa_sent WHERE desk = 'business'").first<Any>()).n).toBe(0);
    expect((await db.prepare("SELECT id FROM customers WHERE desk = 'business'").all<Any>()).results).toEqual([{ id: `wa:${coming}` }]);
  });
});

describe("outside the 24 hours", () => {
  it("names what happened in the template it sends", async () => {
    const from = sender(), c = await cardFor(from);
    await say(from, press(c.confirm));
    const ref = (await db.prepare("SELECT rec FROM records WHERE desk = 'business' AND field = 'customer' AND value = ?").bind(`wa:${from}`).first<Any>()).rec;
    w.app.now += 30 * HOUR;
    const before = w.sent.length;
    expect((await staffChange(deps(w.app), { desk: "business", tool: "staff_cancel", args: { ref } }, w.app.now)).ok).toBe(true);
    await flush(w.app, "business");
    expect(w.sent.slice(before).map((s) => s.body.template.name)).toEqual(["appointment_cancelled"]);
  });
});

describe("proof by phone number", () => {
  const phone = (b: Browser, t: string) => b.post("/api/phone", { text: t });
  async function asked(): Promise<Browser> {
    const b = await opened(w);
    await tap(b, "book", "haircut");
    const times = last(await tap(b, "day", "2027-01-19"), "days");
    const card = last(await tap(b, "time", `${times.slots[0].staff}|${times.slots[0].start}`), "card");
    await tap(b, "confirm", card.changeId);
    w.replies = [step({ step: "cancel", reference: card.items[0].ref })];
    await phone(b, `cancel ${card.items[0].ref}`);
    return b;
  }
  const said = async (key: string) => (await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE body LIKE ?").bind(`%"key":"${key}"%`).first<Any>()).n;
  it("compares at most five guesses, however many arrive at once", async () => {
    const b = await asked();
    await Promise.all(Array.from({ length: 10 }, (_, i) => phone(b, `+1 999 555 01${String(i).padStart(2, "0")}`)));
    expect(await said("no_match")).toBeLessThanOrEqual(5);
  });
  it("reads a number out of a sentence, and never gives it to the model", async () => {
    const b = await asked(), calls = w.asked.length;
    const r = await phone(b, "it is +1 312 555 0148 thanks");
    expect(w.asked).toHaveLength(calls); expect(JSON.stringify(r.body)).toContain("Found it.");
  });
});

describe("smaller things", () => {
  it("gives each contact their own name", async () => {
    const from = "15550100222";
    await post({ contacts: [{ wa_id: "15550100111", profile: { name: "Ana" } }, { wa_id: from, profile: { name: "Bob" } }], messages: [{ from, id: "wamid.two", timestamp: String(w.app.now), ...press("mine") }] }); await w.flush();
    expect((await db.prepare("SELECT name FROM customers WHERE desk = 'business'").first<Any>()).name).toBe("Bob");
  });
  it("prunes old counters on any new visit", async () => {
    await db.prepare("INSERT INTO counters (period, who, what, amount) VALUES ('2026-01-01', 'old', 'typed', 1)").run();
    await opened(w);
    expect(await db.prepare("SELECT 1 FROM counters WHERE who = 'old'").first()).toBeNull();
  });
  it("counts the steps chosen, and a booking only when the customer made one", async () => {
    await db.prepare("DELETE FROM stats").run();
    w = world({}, Math.floor(Date.now() / 1000) - 30 * HOUR);
    const b = await opened(w);
    await tap(b, "book", "haircut");
    const date = last(await tap(b, "more"), "days").date;
    const ready = (await b.get(`/api/staff/diary?date=${date}`)).body.staff.flatMap((s: Any) => s.bookings)[0];
    expect((await b.post("/api/staff/change", { tool: "staff_cancel", args: { ref: ready.ref } })).body.ok).toBe(true);
    await sweep(db, Math.floor(Date.now() / 1000), 100);
    const what = (await db.prepare("SELECT what FROM stats").all<Any>()).results.map((r: Any) => r.what);
    expect(what).toContain("step_find_times"); expect(what).not.toContain("booked");
  });
});

describe("what the recheck found", () => {
  it("handles a message again when Meta resends one whose work failed", async () => {
    const real = w.app.db;
    let broken = true;
    w.app.db = { prepare: (sql: string) => { if (broken && sql.includes("INSERT INTO customers")) { broken = false; throw new Error("the database is down"); } return real.prepare(sql); }, batch: (l: D1PreparedStatement[]) => real.batch(l) } as unknown as D1Database;
    const value = { messages: [message(sender(), press("book|haircut"))] };
    await post(value); await w.flush();
    expect(w.sent).toHaveLength(0);
    await post(value); await w.flush();
    expect(w.sent.length).toBeGreaterThan(0);
  });
  it("counts the day's rows by address too", async () => {
    w = world({ VISITOR_ROWS_WRITTEN: "100", DAILY_ROWS_WRITTEN: "100000" });
    const b = await opened(w), seen: number[] = [];
    for (let i = 0; i < 60; i++) { seen.push((await b.post("/api/chat", { action: "ask", value: "" }, { "user-agent": `agent-${i}` })).status); await w.flush(); }
    expect(seen).toContain(429);
    expect((await (await opened(w)).post("/api/chat", { action: "ask", value: "" })).status).toBe(200);
  });
  it("gives one address at most half the day's model budget", async () => {
    w = world({ DEMO_DAILY_NEURONS: "240", CHECK_RESERVE_NEURONS: "200" }); // 40 a day, 20 an address, about 11 a call
    w.replies = Array(10).fill(step({ step: "other" }));
    const b = await opened(w);
    await b.post("/api/chat", { text: "first thing" });
    await b.post("/api/chat", { text: "second thing" }, { "user-agent": "another" });
    expect(w.asked).toHaveLength(1);
    await (await opened(w)).post("/api/chat", { text: "from elsewhere" });
    expect(w.asked).toHaveLength(2);
  });
  it("over the cap keeps the message, calls staff and says so once", async () => {
    w = world({ WA_SENDER_DAILY: "2" });
    const from = sender();
    await say(from, press("mine")); await say(from, press("mine"));
    const first = await say(from, text("are you there")), second = await say(from, text("hello again"));
    expect(all(first)).toContain("tomorrow"); expect(second).toHaveLength(0);
    expect((await db.prepare("SELECT status FROM chats WHERE desk = 'business'").first<Any>()).status).toBe("waiting");
    expect((await db.prepare("SELECT COUNT(*) AS n FROM messages WHERE desk = 'business' AND body LIKE '%hello again%'").first<Any>()).n).toBe(1);
  });
  it("forgets a customer once their appointment has passed", async () => {
    const from = sender(), c = await cardFor(from);
    await say(from, press(c.confirm));
    w.app.now += 25 * HOUR; await opened(w);
    w.app.now += 20 * 24 * HOUR; await opened(w);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM customers WHERE desk = 'business'").first<Any>()).n).toBe(0);
  });
  it("does not clear the chat of someone who has just written", async () => {
    const from = sender();
    await say(from, press("mine"));
    w.app.now += 26 * HOUR;
    const model = w.app.model;
    w.app.model = { id: model.id, chat: async (req) => { await opened(w); return model.chat(req); } }; // someone opens the demo meanwhile
    w.replies = [step({ step: "find_times", service: "haircut" })];
    expect((await say(from, text("a haircut please"))).length).toBeGreaterThan(0);
  });
  async function proving(): Promise<Browser> {
    const b = await opened(w);
    await tap(b, "book", "haircut");
    const times = last(await tap(b, "day", "2027-01-19"), "days");
    const card = last(await tap(b, "time", `${times.slots[0].staff}|${times.slots[0].start}`), "card");
    await tap(b, "confirm", card.changeId);
    w.replies = [step({ step: "cancel", reference: card.items[0].ref })];
    await b.post("/api/phone", { text: `cancel ${card.items[0].ref}` });
    return b;
  }
  it("does not take a date for a phone number", async () => {
    const b = await proving(), calls = w.asked.length;
    w.replies = [step({ step: "other" })];
    const r = await b.post("/api/phone", { text: "actually move it to 2027-01-20" });
    expect(w.asked).toHaveLength(calls + 1); expect(JSON.stringify(r.body)).not.toContain("Found it.");
    expect(await db.prepare("SELECT 1 FROM counters WHERE what LIKE 'miss%' AND amount > 0").first()).toBeNull();
  });
  it("finds the number when other digits follow it", async () => {
    const b = await proving();
    expect(JSON.stringify((await b.post("/api/phone", { text: "312 555 0148 2 people" })).body)).toContain("Found it.");
  });
  it("remembers a failure report that came before the send was recorded", async () => {
    const from = sender();
    await say(from, press("book|haircut"));
    const time = idFor(await say(from, press("day|2027-01-19")), "time|"), ok = w.outside;
    await post({ statuses: [{ id: "wamid.early", status: "failed" }] }); await w.flush();
    w.outside = () => Response.json({ messages: [{ id: "wamid.early" }] });
    await say(from, press(time));
    w.outside = ok;
    await say(from, text("ok"));
    expect(await booked(from)).toBe(0);
  });
});

it("counts a home line's IPv6 addresses as one", async () => {
  const w = world({ VISITOR_SESSIONS: "1" }), open = async (ip: string) => (await browser(w, ip).post("/api/open")).status;
  await db.prepare("DELETE FROM counters").run();
  expect(await open("2001:db8:aa:1::1")).toBe(200); expect(await open("2001:db8:aa:1:9999:8888:7777:1")).toBe(429);
  expect(await open("2001:db8:aa:2::1")).toBe(200);
});

describe("invisible characters in what a person types", () => {
  const HIDDEN = "\u202e\u200b\u2066\u00ad\u{e0041}";
  const texts = async () => (await db.prepare("SELECT body FROM messages ORDER BY seq").all<{ body: string }>()).results.map((r) => r.body).join("\n");
  it("never reach the model, staff or the customer from the website", async () => {
    const b = await opened(w); w.replies = [step({ step: "other" })];
    await b.post("/api/chat", { text: `can I ${HIDDEN}come early` });
    expect(JSON.stringify(w.asked)).toContain("can I come early"); expect(await texts()).toContain("can I come early");
  });
  it("nor from WhatsApp, in a message or a name", async () => {
    const from = sender(); w.replies = [step({ step: "other" })]; w.app.now += 5;
    await post({ contacts: [{ user_id: from, profile: { name: `Le${HIDDEN}o` } }], messages: [message(from, text(`hel${HIDDEN}lo there`))] }); await w.flush();
    expect(await texts()).toContain("hello there");
    expect((await db.prepare("SELECT name FROM customers WHERE id = ?").bind(`wa:${from}`).first<{ name: string }>())!.name).toBe("Leo");
  });
  it("a yes with a direction mark in it, as Arabic keyboards add, still books", async () => {
    const from = sender(); await cardFor(from);
    await say(from, text("\u200fنعم\u200f")); expect(await booked(from)).toBe(1);
  });
  it("a message of nothing else is nothing: no bubble, no model call", async () => {
    const b = await opened(w), before = await texts();
    expect((await b.post("/api/chat", { text: HIDDEN })).status).toBe(200);
    expect(await texts()).toBe(before); expect(w.asked).toHaveLength(0);
  });
  it("the joiners that Hindi, Tamil and emoji need stay", async () => {
    const b = await opened(w), kept = "क्\u200dष 👩\u200d🦰 க்\u200cஷ"; w.replies = [step({ step: "other" })];
    await b.post("/api/chat", { text: kept }); expect(await texts()).toContain(kept);
  });
});
