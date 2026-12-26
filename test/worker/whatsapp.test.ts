// The WhatsApp adapter end to end (SPEC 4.6): Meta's webhook in, Meta's send endpoint out, both faked; and the demo's phone view on the same path.
import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { handle } from "../../src/app.ts";
import { chatOf } from "../../src/chat/store.ts";
import { metered } from "../../src/shared/limits.ts";
import { db } from "../shared/helpers.ts";
import { book, chi, HOUR, NOW, opened, SITE, step, world, type Browser, type World } from "./app.ts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let w: World, n = 0;
beforeEach(async () => { w = world(); await db.prepare("DELETE FROM counters WHERE who = 'all'").run(); await db.prepare("DELETE FROM messages").run(); await db.prepare("DELETE FROM chats").run(); await db.prepare("DELETE FROM wa_sent").run(); await db.prepare("DELETE FROM customers").run(); });

const post = (value: object, secret = "test-app-secret", to = w) => {
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "P1" }, ...value } }] }] });
  return handle(new Request(`${SITE}/webhook/whatsapp`, { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` } }), to.app);
};
const sender = () => `US.test${++n}${crypto.randomUUID().slice(0, 6)}`.replaceAll("-", "");
const message = (from: string, more: object, at = w.app.now) => ({ from_user_id: from, id: `wamid.in-${++n}-${crypto.randomUUID()}`, timestamp: String(at), ...more });
/** Sends one message and returns what went back to Meta because of it. */
async function say(from: string, more: object): Promise<Any[]> {
  const before = w.sent.length;
  expect((await post({ messages: [message(from, more)] })).status).toBe(200);
  await w.flush();
  return w.sent.slice(before).map((s) => s.body);
}
const text = (body: string) => ({ type: "text", text: { body } });
const press = (id: string) => ({ type: "interactive", interactive: { type: id.startsWith("book|") || id.startsWith("day|") ? "list_reply" : "button_reply", [id.startsWith("book|") || id.startsWith("day|") ? "list_reply" : "button_reply"]: { id, title: "x" } } });
const idsOf = (p: Any): string[] => p.interactive?.action.buttons?.map((b: Any) => b.reply.id) ?? p.interactive?.action.sections.flatMap((s: Any) => s.rows.map((r: Any) => r.id)) ?? [];
const bodyOf = (p: Any): string => p.text?.body ?? p.interactive?.body.text ?? "";
const idFor = (sent: Any[], prefix: string) => { const id = sent.flatMap(idsOf).find((i) => i.startsWith(prefix)); expect(id, JSON.stringify(sent)).toBeDefined(); return id!; };

describe("the webhook", () => {
  const verify = (query: string) => handle(new Request(`${SITE}/webhook/whatsapp?${query}`), w.app);
  it("answers Meta's handshake only for our token", async () => {
    const ok = await verify("hub.mode=subscribe&hub.verify_token=test-verify&hub.challenge=123");
    expect([ok.status, await ok.text()]).toEqual([200, "123"]);
    expect((await verify("hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123")).status).toBe(403);
    expect((await handle(new Request(`${SITE}/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=&hub.challenge=1`), world({ WA_VERIFY_TOKEN: "" }).app)).status).toBe(403);
  });
  it("refuses a wrong signature and writes nothing", async () => {
    expect((await post({ messages: [message(sender(), text("hi"))] }, "other")).status).toBe(401);
    await w.flush(); expect(w.sent).toEqual([]);
  });
  it("is off without the app secret", async () => expect((await post({}, "", world({ WA_APP_SECRET: "" }))).status).toBe(404));
  it("handles a repeated delivery once", async () => {
    const from = sender(), m = message(from, text("person"));
    await post({ messages: [m] }); await w.flush(); const first = w.sent.length;
    await post({ messages: [m] }); await w.flush();
    expect(w.sent.length).toBe(first);
  });
});

describe("a chat on WhatsApp", () => {
  it("greets, offers two times and More times, and books on Confirm, replying to the business-scoped ID", async () => {
    const from = sender();
    w.replies = [step({ step: "other" })];
    let sent = await say(from, text("hi"));
    expect(sent.map((x) => x.type).slice(0, 2)).toEqual(["text", "interactive"]); expect(bodyOf(sent[0])).toContain("An AI answers here"); // who answers comes before the greeting (SPEC 4.12)
    expect(sent[0]).toMatchObject({ messaging_product: "whatsapp", recipient: from }); expect(sent[0].to).toBeUndefined();
    expect(w.sent[0]!.url).toBe("https://graph.facebook.com/v27.0/P1/messages");
    expect((w.sent[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer test-token");
    sent = await say(from, press("book|haircut"));
    expect(idsOf(sent[0]).filter((i) => i.startsWith("time|"))).toHaveLength(2); expect(idsOf(sent[0])).toContain("more");
    sent = await say(from, press(idFor(sent, "time|")));
    sent = await say(from, press(idFor(sent, "confirm|")));
    expect(bodyOf(sent[0])).toContain("Booked.");
  });
  it("answers in the customer's language", async () => {
    w.replies = [step({ step: "find_times", service: "haircut", date: "2027-01-16", language: "es" })];
    const sent = await say(sender(), text("corte el sábado por favor"));
    expect(sent.map(bodyOf).join(" ")).toContain("Corte de pelo");
  });
  it("asks for a language when the model has no budget and the language is unknown", async () => {
    const broke = world({ DEMO_DAILY_NEURONS: "200" });
    await post({ messages: [message(sender(), text("hola"))] }, "test-app-secret", broke); await broke.flush();
    expect(broke.sent.flatMap((s) => idsOf(s.body))).toContain("language|es");
  });
  it("says it can't read a voice note and offers a person", async () => {
    const sent = await say(sender(), { type: "audio", audio: {} });
    expect(sent.map(bodyOf).join(" ")).toContain("voice notes"); expect(sent.flatMap(idsOf)).toContain("person");
  });
  it("uses the phone number as 'to' when there is no business-scoped ID", async () => {
    const before = w.sent.length;
    await post({ messages: [{ from: "15550100999", id: `wamid.p-${crypto.randomUUID()}`, timestamp: String(NOW), ...text("person") }] }); await w.flush();
    expect(w.sent[before]!.body).toMatchObject({ to: "15550100999" });
  });
  // What Meta really sends (seen 2026-12-26): both the phone number and the business-scoped ID. A test number's list of allowed phones holds
  // numbers only, so an answer to the ID is refused with 131030 even for a phone on the list.
  it("answers the phone number when Meta sends both, and still knows the customer by the ID", async () => {
    const from = sender(), both = (more: object) => ({ from: "15550100777", ...message(from, more) });
    const send = async (more: object) => { const before = w.sent.length; await post({ contacts: [{ profile: { name: "Nina" }, wa_id: "15550100777", user_id: from }], messages: [both(more)] }); await w.flush(); return w.sent.slice(before).map((s) => s.body); };
    const first = await send(text("person"));
    expect(first.length).toBeGreaterThan(0);
    for (const s of first) { expect(s.to).toBe("15550100777"); expect(s.recipient).toBeUndefined(); }
    expect((await db.prepare("SELECT id FROM customers").all()).results).toEqual([{ id: `wa:${from}` }]);
    // The last message of a deletion goes the same way.
    const asked = await send(text("Delete my data")), gone = await send(press(idFor(asked, "erase")));
    expect(gone.length).toBeGreaterThan(0);
    for (const s of [...asked, ...gone]) expect(s.to).toBe("15550100777");
  });
  it("goes back to the ID when a later message comes without the number", async () => {
    const from = sender();
    await post({ messages: [{ from: "15550100778", ...message(from, text("person")) }] }); await w.flush();
    for (const s of await say(from, press("book|haircut"))) { expect(s.recipient).toBe(from); expect(s.to).toBeUndefined(); }
  });
  it("answers a first hello with the greeting alone", async () => {
    const from = sender();
    w.replies = [step({ step: "other", language: "es", english: "Hello, good morning!" }), step({ step: "other", language: "es", english: "Hello" })];
    const first = await say(from, text("Hola, buenos días"));
    expect(first).toHaveLength(2); expect(bodyOf(first[1])).toContain("Hola, soy el asistente"); // in the customer's language
    expect((await say(from, text("hola"))).map(bodyOf).join(" ")).toContain("citas"); // later on it says what it can help with
  });
  it("a first message that asks for a language is greeted once, in it", async () => {
    const sent = await say(sender(), text("Español por favor"));
    expect(sent).toHaveLength(2); expect(bodyOf(sent[1])).toContain("Hola, soy el asistente");
  });
  it("still says what it can help with when a first message is something else", async () => {
    w.replies = [step({ step: "other", english: "Hi, do you repair cars?" })];
    expect((await say(sender(), text("Hi, do you repair cars?"))).map(bodyOf).join(" ")).toContain("I can help with appointments");
  });
  it("records statuses and never moves one backwards", async () => {
    w.outside = () => Response.json({ messages: [{ id: "wamid.known" }] }); // Meta's id is kept only as a code
    await say(sender(), text("person"));
    const id = "wamid.known", now = async () => (await db.prepare("SELECT status FROM wa_sent").first<{ status: string }>())!.status;
    expect(JSON.stringify((await db.prepare("SELECT * FROM wa_sent").all()).results)).not.toContain(id);
    for (const [s, want] of [["delivered", "delivered"], ["read", "read"], ["delivered", "read"], ["sent", "read"], ["failed", "read"]]) { await post({ statuses: [{ id, status: s }] }); await w.flush(); expect(await now(), s).toBe(want); }
  });
  it("marks a send Meta refuses as failed, and carries on", async () => {
    w.outside = () => Response.json({ error: { code: 131047 } }, { status: 400 });
    await say(sender(), text("person"));
    expect((await db.prepare("SELECT DISTINCT status FROM wa_sent").all()).results).toEqual([{ status: "failed" }]);
  });
  it("sends nothing typed after 24 hours, and only a template for a reminder", async () => {
    const from = sender();
    let sent = await say(from, press("book|haircut"));
    sent = await say(from, press("day|2027-01-19"));
    sent = await say(from, press(idFor(sent, "time|")));
    await say(from, press(idFor(sent, "confirm|")));
    w.app.now = NOW + 26 * HOUR;
    const before = w.sent.length, { remind } = await import("../../src/reminders.ts");
    expect(await remind(w.app, "business", { all: true })).toBe(1);
    expect(w.sent.slice(before).map((s) => s.body.type)).toEqual(["template"]);
    expect(w.sent.at(-1)!.body.template).toMatchObject({ name: "appointment_reminder", language: { code: "en" } });
  });
  it("reminds once at 24 hours and once at 2, and again for a moved booking", async () => {
    const from = sender(), { remind } = await import("../../src/reminders.ts");
    let sent = await say(from, press("book|haircut"));
    sent = await say(from, press("day|2027-01-19"));
    const time = idFor(sent, "time|"), start = Number(time.split("|")[2]);
    sent = await say(from, press(time));
    await say(from, press(idFor(sent, "confirm|")));
    const at = async (t: number) => { w.app.now = t; return remind(w.app, "business", {}); };
    expect(await at(start - 30 * HOUR)).toBe(0);
    expect(await at(start - 23 * HOUR)).toBe(1); expect(await at(start - 22 * HOUR)).toBe(0);
    expect(await at(start - 1 * HOUR)).toBe(1); expect(await at(start - 0.5 * HOUR)).toBe(0);
  });
});

// The free plan allows 50 database queries in one request; a web request writes two more after it answers, to count its rows.
describe("queries per request", () => {
  const counted = () => { const m = metered(w.app.db); w.app.db = m.db; return m; };
  async function cost(from: string, more: object): Promise<{ sent: Any[]; queries: number }> {
    const real = w.app.db, m = counted(), sent = await say(from, more); w.app.db = real;
    return { sent, queries: m.queries() };
  }
  it("stays under 50 for the dearest WhatsApp turns: a color with its test, a move, and a proof", async () => {
    const from = sender(), seen: number[] = [];
    let r = await cost(from, press("book|full_color")); seen.push(r.queries);
    r = await cost(from, press("day|2027-01-19")); seen.push(r.queries);
    r = await cost(from, press(idFor(r.sent, "time|"))); seen.push(r.queries);
    r = await cost(from, press(idFor(r.sent, "confirm|"))); seen.push(r.queries);
    r = await cost(from, press("mine")); seen.push(r.queries);
    console.log("queries", seen.join());
    expect(Math.max(...seen), seen.join()).toBeLessThanOrEqual(48);
    const b = await opened(w), mine = await book(b); w.replies = [step({ step: "cancel", reference: mine.ref })];
    const ask = await b.post("/api/phone", { text: `cancel ${mine.ref}` }), proof = await b.post("/api/phone", { text: "+1 312 555 0148" });
    const confirm = proof.body.messages.at(-1).sent.interactive.action.buttons[0].reply.id, done = await b.post("/api/phone", { reply: confirm });
    for (const x of [ask, proof, done]) { console.log("phone queries", x.headers.get("server-timing")); const q = Number(/(\d+) queries/.exec(x.headers.get("server-timing") ?? "")?.[1]); expect(q).toBeGreaterThan(0); expect(q).toBeLessThanOrEqual(48); }
  });
});

describe("queries for the staff's presses", () => {
  const q = (r: { headers: Headers }) => Number(/(\d+) queries/.exec(r.headers.get("server-timing") ?? "")?.[1]);
  it("stays under 50 when the customer is on the phone: agreeing a late request, a change by hand, many reminders", async () => {
    w = world({}, chi(16, "00:00") - 20 * HOUR); const b = await opened(w);
    const phone = async (body: object) => { const r = await b.post("/api/phone", body); return { r, ids: r.body.messages.flatMap((m: Any) => (m.sent ? idsOf(m.sent) : [])) as string[] }; };
    const booked = async (day: string) => {
      await phone({ reply: "book|haircut" });
      const t = await phone({ reply: `day|${day}` }), c = await phone({ reply: t.ids.filter((i) => i.startsWith(`time|`)).at(-1)! });
      const done = await phone({ reply: c.ids.filter((i) => i.startsWith("confirm|")).at(-1)! });
      return done.r.body.messages.at(-1).sent.text.body.match(/Reference: (\S+)/)[1] as string;
    };
    const refs: string[] = [];
    for (let i = 0; i < 8; i++) refs.push(await booked(i === 0 ? "2027-01-16" : `2027-01-${19 + i}`));
    const sent = await b.post("/api/staff/reminders");
    expect(sent.body.sent).toBe(5); expect(q(sent)).toBeLessThanOrEqual(48); // the soonest five
    const changed = await b.post("/api/staff/change", { tool: "staff_cancel", args: { ref: refs[1] } });
    expect(changed.body.ok).toBe(true); expect(q(changed)).toBeLessThanOrEqual(48);
    w.app.now = chi(15, "18:00");
    await phone({ reply: `cancel|${refs[0]}` }); await phone({ reply: "send" });
    const [req] = (await b.get("/api/staff/inbox")).body.requests;
    const answered = await b.post("/api/staff/answer", { change: req.change, agree: true });
    expect(answered.body.ok).toBe(true); expect(q(answered)).toBeLessThanOrEqual(48);
    console.log("staff queries", q(sent), q(changed), q(answered));
  });
});

describe("a connected number with no access token", () => {
  it("records its replies as failed, never as sent", async () => {
    const bare = world({ WA_TOKEN: "" });
    await post({ messages: [message(sender(), text("person"), bare.app.now)] }, "test-app-secret", bare); await bare.flush();
    expect(bare.sent).toEqual([]);
    expect((await db.prepare("SELECT DISTINCT status FROM wa_sent").all()).results).toEqual([{ status: "failed" }]);
  });
});

describe("the demo's phone view", () => {
  const phone = async (b: Browser, body: object) => { const r = await b.post("/api/phone", body); expect(r.status, JSON.stringify(r.body)).toBe(200); return r; };
  const shown = (a: Any): Any[] => a.body.messages.flatMap((m: Any) => (m.sent ? [m.sent] : []));
  it("goes through the real adapter to a stand-in, never to Meta", async () => {
    const b = await opened(w); w.replies = [step({ step: "find_times", service: "haircut", date: "2027-01-16" })];
    const r = await phone(b, { text: "haircut Saturday?" });
    expect(shown(r).at(-1).interactive.type).toBe("button"); expect(w.sent).toEqual([]);
    expect(r.body.messages.find((m: Any) => m.who === "customer").text).toBe("haircut Saturday?");
    const t = await phone(b, { reply: shown(r).at(-1).interactive.action.buttons[0].reply.id });
    expect(shown(t).at(-1).interactive.action.buttons[0].reply.id).toMatch(/^confirm\|/);
  });
  it("shows a staff reply on the phone", async () => {
    const b = await opened(w); await phone(b, { text: "person" });
    const chat = (await b.get("/api/staff/inbox")).body.chats.find((c: Any) => c.channel === "wa").id;
    await b.post("/api/staff/take", { chat }); await b.post("/api/staff/reply", { chat, text: "Hi from Dana" });
    expect(shown(await b.get("/api/phone")).at(-1)).toMatchObject({ type: "text", text: { body: "Hi from Dana" } });
  });
  it("warns staff before a reply that the 24-hour window would block", async () => {
    const b = await opened(w); await phone(b, { text: "person" });
    const chat = (await b.get("/api/staff/inbox")).body.chats.find((c: Any) => c.channel === "wa").id;
    await b.post("/api/staff/take", { chat }); w.app.now = NOW + 23 * HOUR; await b.get("/api/chat"); w.app.now = NOW + 25 * HOUR; // the desk stays open: it was used in between
    const r = await b.post("/api/staff/reply", { chat, text: "Still there?" });
    expect([r.status, r.body.warning]).toContain("outside_window");
  });

  describe("another customer's booking on another channel", () => {
    const keys = (r: Any) => shown(r).map(bodyOf);
    const typed = async (b: Browser, t: string, more: Record<string, string> = {}) => { w.replies = [step({ step: "cancel", ...more })]; return phone(b, { text: t }); };
    it("opens with the reference and the phone on it, and only that booking", async () => {
      const b = await opened(w), one = await book(b), two = await book(b, "blow_dry", "2027-01-17");
      let r = await typed(b, `cancel ${one.ref}`, { reference: one.ref });
      expect(keys(r).at(-1)).toContain("phone number or email");
      r = await phone(b, { text: "+1 (312) 555-0148" });
      expect(keys(r).join(" ")).toContain("Cancel this appointment?"); expect(keys(r).at(-1)).toContain(one.ref);
      const confirm = shown(r).at(-1).interactive.action.buttons[0].reply.id;
      r = await phone(b, { reply: confirm }); expect(keys(r).at(-1)).toContain("Canceled");
      r = await phone(b, { reply: `cancel|${two.ref}` }); expect(keys(r).at(-1)).toContain("couldn't find");
      expect(w.asked.map((q) => JSON.stringify(q.messages)).join(" ")).not.toContain("555-0148");
    });
    it("answers every miss the same way, and calls a person at the fifth", async () => {
      const b = await opened(w), mine = await book(b), seen: string[] = [];
      for (const [ref, proof] of [[mine.ref, "+1 312 555 0000"], ["ZZZZ2222", "+1 312 555 0148"], ["R1-0", "+1 312 555 0148"], [mine.ref, "nina@example.com"]]) {
        await typed(b, `cancel ${ref}`, { reference: ref! });
        seen.push(keys(await phone(b, { text: proof! })).at(-1)!);
      }
      expect(new Set(seen).size).toBe(1); expect(seen[0]).toContain("don't match");
      await typed(b, `cancel ${mine.ref}`, { reference: mine.ref });
      expect(keys(await phone(b, { text: "+1 312 555 0000" })).join(" ")).toContain("asked our staff");
      await typed(b, `cancel ${mine.ref}`, { reference: mine.ref });
      expect(keys(await phone(b, { text: "+1 312 555 0148" })).join(" ")).not.toContain("Cancel this appointment?");
    });
  });
});

describe("chats are the channel's own", () => {
  it("keeps web and phone chats apart on one desk", async () => {
    const b = await opened(w); await b.post("/api/phone", { text: "person" });
    const chats = (await b.get("/api/staff/inbox")).body.chats.filter((c: Any) => !["Kavya", "Leo"].includes(c.name));
    expect(chats.map((c: Any) => c.channel).sort()).toEqual(["wa", "web"]);
    const desk = (await db.prepare("SELECT desk FROM chats WHERE id = ?").bind(chats[0].id).first<{ desk: string }>())!.desk;
    expect((await chatOf(db, desk, chats[0].id))!.channel).toBe(chats[0].channel);
    expect(chi(14, "14:00")).toBe(NOW);
  });
});
