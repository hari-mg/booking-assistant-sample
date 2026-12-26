// The WhatsApp side that needs no database: the signature, what comes in, and what goes out inside Meta's limits (SPEC 4.6).
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { names } from "../../business/osterlea/words.ts";
import { parseWebhook, signatureOk } from "../../src/wa/incoming.ts";
import { render, type Payload, type Voice } from "../../src/wa/render.ts";
import { phrasesFor, SETS, type SetName } from "../../src/words/phrases.ts";
import type { Out } from "../../src/chat/types.ts";

const SECRET = "local-app-secret";
const sign = (body: string, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

describe("the signature", () => {
  const body = '{"object":"whatsapp_business_account","entry":[]}';
  const bytes = new TextEncoder().encode(body);
  it("passes Meta's HMAC over the raw bytes", async () => expect(await signatureOk(SECRET, bytes, sign(body))).toBe(true));
  it.each([["another secret", sign(body, "other")], ["no header", null], ["no prefix", sign(body).slice(7)], ["cut short", sign(body).slice(0, -2)], ["not hex", "sha256=zz"]])("refuses %s", async (_n, h) => expect(await signatureOk(SECRET, bytes, h)).toBe(false));
  it("refuses a changed body", async () => expect(await signatureOk(SECRET, new TextEncoder().encode(body + " "), sign(body))).toBe(false));
  it("refuses everything when no secret is set", async () => expect(await signatureOk("", bytes, sign(body, ""))).toBe(false));
});

const envelope = (value: object) => ({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "P1" }, ...value } }] }] });
const msg = (more: object) => ({ from: "15550100123", from_user_id: "US.abc123", id: "wamid.1", timestamp: "1749416383", ...more });

describe("what comes in", () => {
  const one = (more: object) => parseWebhook(envelope({ contacts: [{ profile: { name: "Nina" }, user_id: "US.abc123" }], messages: [msg(more)] }), "P1");
  it("reads a text", () => expect(one({ type: "text", text: { body: "hi" } }).messages).toEqual([{ id: "wamid.1", from: "US.abc123", phone: "15550100123", address: "15550100123", name: "Nina", at: 1749416383, input: { kind: "text", text: "hi" } }]));
  it("reads a reply button and a list row as taps", () => {
    expect(one({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "time|dana|1800000000", title: "3:00 pm" } } }).messages[0]!.input).toEqual({ kind: "tap", action: "time", value: "dana|1800000000" });
    expect(one({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: "book|haircut", title: "Haircut" } } }).messages[0]!.input).toEqual({ kind: "tap", action: "book", value: "haircut" });
    expect(one({ type: "button", button: { payload: "mine", text: "My appointments" } }).messages[0]!.input).toEqual({ kind: "tap", action: "mine", value: "" });
  });
  it("treats a photo, a voice note or a sticker as media", () => {
    for (const type of ["image", "audio", "video", "document", "sticker", "location", "contacts"]) expect(one({ type, [type]: {} }).messages[0]!.input, type).toEqual({ kind: "media" });
  });
  it("ignores a reaction and a button id it never sent", () => {
    expect(one({ type: "reaction", reaction: {} }).messages).toEqual([]);
    expect(one({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "drop_table|1", title: "x" } } }).messages[0]!.input).toEqual({ kind: "media" });
  });
  it("uses the phone number only when there is no business-scoped ID", () => {
    expect(parseWebhook(envelope({ messages: [{ from: "15550100123", id: "w2", timestamp: "1", type: "text", text: { body: "x" } }] }), "P1").messages[0]!.from).toBe("15550100123");
    expect(parseWebhook(envelope({ messages: [{ from_user_id: "US.zz", id: "w3", timestamp: "1", type: "text", text: { body: "x" } }] }), "P1").messages[0]).toMatchObject({ from: "US.zz", phone: "", address: "US.zz" });
  });
  it("reads statuses", () => expect(parseWebhook(envelope({ statuses: [{ id: "wamid.9", status: "delivered", timestamp: "5" }] }), "P1").statuses).toEqual([{ id: "wamid.9", status: "delivered" }]));
  it("ignores another business number, another object and junk", () => {
    expect(parseWebhook(envelope({ messages: [msg({ type: "text", text: { body: "x" } })] }), "P2")).toEqual({ messages: [], statuses: [] });
    for (const junk of [null, 1, "x", {}, { object: "page" }, { object: "whatsapp_business_account", entry: "no" }]) expect(parseWebhook(junk, "P1")).toEqual({ messages: [], statuses: [] });
  });
});

const T = 1800000000; // a fixed moment in January 2027
const slot = (staff: string, i = 0) => ({ staff, start: T + i * 3600 });
const item = (ref: string, service = "haircut", i = 0) => ({ ref, service, staff: "dana", start: T + i * 90000 });
const services = osterlea.services.map((s) => s.id);
const EVERY: Out[] = [
  { kind: "hello" }, { kind: "services" }, { kind: "ask" }, { kind: "notice" }, { kind: "leave", code: `${T}.hi-latin.${"a".repeat(32)}`, items: [] }, { kind: "leave", code: `${T}.hi-latin.${"a".repeat(32)}`, items: Array.from({ length: 5 }, (_, i) => item(`REFX000${i}`, "full_color", i)) },
  { kind: "times", service: "haircut", slots: [slot("dana"), slot("mei", 1)] },
  { kind: "times", service: "conditioning", slots: [slot("dana"), slot("mei", 30)], note: "nearest" },
  { kind: "times", service: "full_color", slots: [slot("dana")], note: "taken", moving: "ABCD2345" },
  { kind: "days", service: "child_haircut", date: "2027-01-15", slots: Array.from({ length: 10 }, (_, i) => slot("arjun", i)), free: ["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-19", "2027-01-20"] },
  { kind: "card", changeId: "c1", late: false, items: [item("AAAA2222", "patch_test"), item("BBBB3333", "full_color", 2)] },
  { kind: "card", changeId: null, late: true, items: [item("AAAA2222")] },
  { kind: "move_card", changeId: "c2", late: false, from: [item("AAAA2222")], to: [item("AAAA2222", "haircut", 1)] },
  { kind: "move_card", changeId: null, late: true, from: [item("AAAA2222")], to: [item("AAAA2222", "haircut", 1)] },
  { kind: "cancel_card", changeId: "c3", late: false, items: [item("AAAA2222", "eyebrow_shape")] },
  { kind: "cancel_card", changeId: null, late: true, items: [item("AAAA2222")] },
  ...(["booked", "moved", "cancelled", "moved_by_staff", "cancelled_by_staff"] as const).map((what): Out => ({ kind: "done", what, items: [item("AAAA2222", "manicure")] })),
  { kind: "mine", items: [] },
  { kind: "mine", items: [item("AAAA2222")] },
  { kind: "mine", items: Array.from({ length: 7 }, (_, i) => item(`REFX000${i}`, "pedicure", i)) },
  { kind: "answer", saved: "patch_test", parts: [{ text: "Yes.", quote: "A full color needs a clear patch test", title: "Color policy" }] },
  { kind: "answer", parts: [{ text: "x".repeat(3000), quote: "q".repeat(2000), title: "t" }] },
  { kind: "reminder", items: [item("AAAA2222")] },
  ...(["too_long", "typed_limit", "paused", "not_understood", "offer_person", "languages", "other", "cant_read", "closed_day", "impossible_date", "past_date", "too_far", "no_times", "not_found", "no_appointments", "kept", "expired", "started", "sent", "declined", "time_gone", "changed", "already_waiting", "limit", "not_in_documents", "document_limit", "wait", "back", "closed", "not_translated", "ask_proof", "no_match", "proved", "data_kept"] as const).map((key): Out => ({ kind: "say", key, hours: 4 })),
];

const size = (s: string) => [...s].length;
function check(p: Payload, where: string) {
  if (p.type === "text") { expect(size(p.text.body), where).toBeLessThanOrEqual(4096); expect(size(p.text.body), where).toBeGreaterThan(0); return; }
  const i = p.interactive;
  expect(size(i.body.text), where).toBeGreaterThan(0);
  if (i.type === "button") {
    expect(size(i.body.text), where).toBeLessThanOrEqual(1024);
    expect(i.action.buttons.length, where).toBeGreaterThanOrEqual(1); expect(i.action.buttons.length, where).toBeLessThanOrEqual(3);
    expect(new Set(i.action.buttons.map((b) => b.reply.title)).size, where).toBe(i.action.buttons.length);
    for (const b of i.action.buttons) { expect(size(b.reply.title), `${where}: ${b.reply.title}`).toBeLessThanOrEqual(20); expect(size(b.reply.title)).toBeGreaterThan(0); expect(size(b.reply.id)).toBeLessThanOrEqual(256); }
  } else {
    expect(size(i.body.text), where).toBeLessThanOrEqual(4096);
    expect(size(i.action.button), `${where}: ${i.action.button}`).toBeLessThanOrEqual(20);
    const rows = i.action.sections.flatMap((s) => s.rows);
    expect(rows.length, where).toBeGreaterThanOrEqual(1); expect(rows.length, where).toBeLessThanOrEqual(10);
    expect(new Set(rows.map((r) => r.id)).size, where).toBe(rows.length);
    expect(rows.some((r) => r.id === "person"), `${where}: every list has a person row`).toBe(true);
    for (const s of i.action.sections) expect(size(s.title), `${where}: ${s.title}`).toBeLessThanOrEqual(24);
    for (const r of rows) { expect(size(r.title), `${where}: ${r.title}`).toBeLessThanOrEqual(24); expect(size(r.title)).toBeGreaterThan(0); expect(size(r.description ?? "")).toBeLessThanOrEqual(72); expect(size(r.id)).toBeLessThanOrEqual(200); }
  }
}
const voice = (set: SetName): Voice => ({ set, words: phrasesFor(set), business: osterlea, names, now: T - 86400, site: "https://booking.test" });
const ids = (p: Payload) => (p.type === "text" ? [] : p.interactive.type === "button" ? p.interactive.action.buttons.map((b) => b.reply.id) : p.interactive.action.sections.flatMap((s) => s.rows.map((r) => r.id)));

describe("what goes out", () => {
  it.each(SETS)("every kind of message stays inside Meta's limits in %s", (set) => {
    for (const out of EVERY) {
      const list = render(out, voice(set));
      expect(list.length, JSON.stringify(out)).toBeGreaterThan(0);
      for (const p of list) check(p, `${set} ${out.kind} ${"key" in out ? out.key : ""}`);
    }
  });
  it("has all seven sets complete, with no English left in another language", () => {
    const en = phrasesFor("en"), flat = (o: object): string[] => Object.values(o).flatMap((v) => (typeof v === "object" ? flat(v) : [String(v)]));
    for (const set of SETS) {
      const w = phrasesFor(set);
      expect(Object.keys(w).sort(), set).toEqual(Object.keys(en).sort());
      expect(Object.keys(w.say).sort(), set).toEqual(Object.keys(en.say).sort());
      for (const v of flat(w)) expect(v.length, set).toBeGreaterThan(0);
      if (set !== "en") expect([w.say.cant_read, w.hello, w.confirm], set).not.toEqual([en.say.cant_read, en.hello, en.confirm]);
    }
    for (const set of SETS) for (const id of services) expect(names[set][id], `${set} ${id}`).toBeTruthy();
  });
  it("offers two times and More times, the button holding only the time", () => {
    const [p] = render({ kind: "times", service: "haircut", slots: [slot("dana"), slot("mei", 1)] }, voice("en"));
    expect(ids(p!)).toEqual([`time|dana|${T}`, `time|mei|${T + 3600}`, "more"]);
  });
  it("uses a list when the times are on different days", () => {
    const [p] = render({ kind: "times", service: "haircut", slots: [slot("dana"), slot("mei", 30)] }, voice("en"));
    expect(p!.type === "interactive" && p!.interactive.type).toBe("list");
  });
  it("sends the appointment with a time from a notice, and its Move button as More times", () => {
    const [p] = render({ kind: "times", service: "haircut", slots: [slot("dana")], note: "taken", moving: "ABCD2345" }, voice("en"));
    expect(ids(p!)).toEqual([`time|dana|${T}|ABCD2345`, "move|ABCD2345"]);
  });
  it("gives a card Confirm with its own change, and a late one Send request", () => {
    expect(ids(render({ kind: "card", changeId: "c1", late: false, items: [item("A")] }, voice("en"))[0]!)).toEqual(["confirm|c1", "other"]);
    expect(ids(render({ kind: "card", changeId: null, late: true, items: [item("A")] }, voice("en"))[0]!)).toEqual(["send", "keep"]);
  });
  it("carries Talk to a person on the first message and the paused message", () => {
    expect(ids(render({ kind: "hello" }, voice("en"))[0]!)).toContain("person");
    expect(ids(render({ kind: "say", key: "paused", hours: 4 }, voice("en"))[0]!)).toContain("person");
  });
  it("splits an answer too long for one message and keeps the quote", () => {
    const list = render({ kind: "answer", parts: [{ text: "x".repeat(5000), quote: "A full color needs a clear test", title: "Policy" }] }, voice("en"));
    const all = list.map((p) => (p.type === "text" ? p.text.body : p.interactive.body.text)).join("");
    expect(list.length).toBeGreaterThan(1); expect(all).toContain("A full color needs a clear test");
  });
});
