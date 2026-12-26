// What the page /staff needs from the server (SPEC 4.11): the page itself, who waits longest, replies that go once, and what WhatsApp refused.
import { describe, expect, it } from "vitest";
import { handle } from "../../src/app.ts";
import { configOf } from "../../src/config.ts";
import { HOUR, opened, SITE, tap, VARS, world } from "./app.ts";
import { from, ids, press, salon, signed, staffMember, text, writes, type Salon, type StaffBrowser } from "./sign-in.ts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const get = (s: Pick<Salon, "app">, path: string) => handle(new Request(SITE + path), s.app);
const waits = async (s: Salon, name: string) => { const who = from(); await writes(s, who, text("person"), name); return who; };
const chats = async (b: StaffBrowser): Promise<Any[]> => (await b.get("inbox")).body.chats;
/** A customer books the first time offered. */
async function books(s: Salon, who = from(), name = "Priya") {
  await writes(s, who, press("book|haircut"), name); const time = ids(s.sent.map((x) => x.body)).findLast((i) => i.startsWith("time|"))!;
  const card = await writes(s, who, press(time), name); await writes(s, who, press(ids(card).find((i) => i.startsWith("confirm|"))!), name);
  return { who, start: Number(time.split("|")[2]) };
}
const onDay = async (b: StaffBrowser, d: number): Promise<Any[]> => (await b.get(`diary?date=2027-01-${d}`)).body.staff.flatMap((p: Any) => p.bookings);
const find = async (b: StaffBrowser, fits: (x: Any) => boolean): Promise<Any> => (await Promise.all([15, 16, 17, 19].map((d) => onDay(b, d)))).flat().find(fits);

describe("the page", () => {
  it("is there once a sign-in is set, runs only our own files, and holds nothing about anyone", async () => {
    const s = salon();
    for (const path of ["/staff", "/staff/"]) {
      const r = await get(s, path), html = await r.text(); expect([path, r.status]).toEqual([path, 200]);
      expect(r.headers.get("content-security-policy")).toMatch(/script-src 'self'; style-src 'self'.*frame-ancestors 'none'/); expect(r.headers.get("cache-control")).toContain("no-transform"); expect(html).not.toMatch(/style=|<script>|@/);
      for (const [, file] of html.matchAll(/(?:src|href)="([^"]+)"/g)) expect([file, (await get(s, file!)).status]).toEqual([file, 200]);
    }
  });
  it("names every script it needs in the page itself, so they load together", async () => {
    const s = salon(), read = async (path: string) => (await get(s, path)).text(), needed = new Set<string>();
    const look = async (name: string): Promise<void> => { for (const [, d] of (await read(`/js/${name}.js`)).matchAll(/from "\.\/([\w-]+)\.js"/g)) if (!needed.has(d!)) { needed.add(d!); await look(d!); } };
    await look("team");
    expect([...(await read("/staff")).matchAll(/rel="modulepreload" href="\/js\/([\w-]+)\.js"/g)].map((m) => m[1]).sort()).toEqual([...needed].sort());
  });
  it("is not there without one", async () => { const w = world(); for (const path of ["/staff", "/staff/", "/staff/api/me"]) expect([path, (await get(w, path)).status]).toEqual([path, 404]); });
});

describe("who waits", () => {
  it("lists the longest wait first, and writing again doesn't lose anyone their place", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), t0 = s.app.now;
    const omar = await waits(s, "Omar"); s.app.now += 300; await waits(s, "Priya"); s.app.now += 300; await waits(s, "Ada"); s.app.now += 60;
    s.replies = ["FAIL"]; await writes(s, omar, text("Are you there?"), "Omar");
    const list = await chats(dana); expect(list.map((c) => [c.name, c.status, c.since - t0])).toEqual([["Omar", "waiting", 0], ["Priya", "waiting", 300], ["Ada", "waiting", 600]]);
  });
  it("counts the wait from when they were last handed over", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), omar = await waits(s, "Omar"), [{ id: chat }] = await chats(dana);
    await dana.post("return", { chat }); s.app.now += 900; await waits(s, "Priya"); s.app.now += 60; await writes(s, omar, text("person"), "Omar");
    expect((await chats(dana)).map((c) => c.name)).toEqual(["Priya", "Omar"]);
  });
  it("puts a late request among those who wait, from when it was asked", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), { who, start } = await books(s); s.app.now = start - 5 * HOUR;
    dana.token = await signed(s.key, s.claims("dana@example.com")); await waits(s, "Omar"); s.app.now += 60;
    await writes(s, who, press(`cancel|${(await find(dana, (x) => x.yours)).ref}`)); const asked = s.app.now; await writes(s, who, press("send")); s.app.now += 60; await waits(s, "Ada");
    const { chats: list, requests } = (await dana.get("inbox")).body; expect(list.map((c: Any) => c.name)).toEqual(["Omar", "Priya", "Ada"]);
    expect(requests[0]).toMatchObject({ name: "Priya", chat: list[1].id }); expect(list[1].since).toBe(asked);
  });
  it("leaves the demo's inbox in its own order", async () => {
    const s = salon(), b = await opened(s); await tap(b, "person"); const list = (await b.get("/api/staff/inbox")).body.chats; expect(list[0]).toMatchObject({ status: "waiting" });
    expect(list.map((c: Any) => c.lastAt).slice(0, 1)).toEqual([Math.max(...list.filter((c: Any) => c.status === "waiting").map((c: Any) => c.lastAt))]);
  });
});

describe("a chat someone has", () => {
  it("stays theirs under a new name", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"); await waits(s, "Priya"); const [{ id: chat }] = await chats(dana);
    await dana.post("take", { chat }); await dana.post("name", { name: "Dana K" }); expect((await chats(dana))[0].takenBy).toBe("Dana K"); expect((await dana.get(`chat?id=${chat}`)).body.takenBy).toBe("Dana K");
  });
});

describe("a reply", () => {
  const ready = async () => { const s = salon(), dana = await staffMember(s, "dana@example.com"); await waits(s, "Priya"); const [{ id: chat }] = await chats(dana); await dana.post("take", { chat }); s.sent.length = 0; return { s, dana, chat }; };
  it("sent again under the same name goes once, and the answer is the same", async () => {
    const { s, dana, chat } = await ready(), body = { chat, text: "Hello, this is Dana.", id: "try-1" };
    expect((await dana.post("reply", body)).body).toEqual({ sent: true }); expect((await dana.post("reply", body)).body).toEqual({ sent: true }); expect(s.sent.length).toBe(1);
    expect((await dana.get(`chat?id=${chat}`)).body.messages.at(-1)).toMatchObject({ who: "staff", by: "Dana", id: "try-1" });
    expect((await dana.post("reply", { ...body, id: "try-2" })).body).toEqual({ sent: true }); expect(s.sent.length).toBe(2); // the same words on purpose
  });
  it("pressed twice at the same moment goes once", async () => {
    const { s, dana, chat } = await ready(), body = { chat, text: "Hello.", id: "try-1" }, all = await Promise.all([dana.post("reply", body), dana.post("reply", body)]);
    expect(s.sent.length).toBe(1); expect(all.map((r) => r.status).sort()[0]).toBe(200); for (const r of all) expect([200, 409]).toContain(r.status);
  });
  it("held back for its numbers can still go under the same name", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), who = from();
    s.replies = [JSON.stringify({ step: "other", service: "", staff: "", date: "", earliest: "", latest: "", reference: "", language: "es", english: "A person please, I have a question" })];
    await writes(s, who, text("Quiero hacer una pregunta a una persona")); await writes(s, who, press("person")); const [{ id: chat }] = await chats(dana); await dana.post("take", { chat });
    s.replies = ["A las 5"]; expect((await dana.post("reply", { chat, text: "At 4", id: "n" })).body).toMatchObject({ sent: false, warning: "numbers", translated: "A las 5" });
    expect((await dana.post("reply", { chat, text: "At 4", id: "n", anyway: "A las 5" })).body).toEqual({ sent: true });
  });
  it("that WhatsApp refused says so, at once or when Meta reports it later", async () => {
    const { s, dana, chat } = await ready(), meta = s.outside, last = async () => (await dana.get(`chat?id=${chat}`)).body.messages.at(-1);
    s.outside = (url) => (url.includes("graph.facebook.com") ? new Response("no", { status: 401 }) : meta(url)); await dana.post("reply", { chat, text: "One" }); expect(await last()).toMatchObject({ text: "One", undelivered: "failed" });
    s.outside = (url) => (url.includes("graph.facebook.com") ? Response.json({ messages: [{ id: "wamid.two" }] }) : meta(url)); await dana.post("reply", { chat, text: "Two" }); expect((await last()).undelivered).toBeUndefined();
    await writes(s, "", null, "", { statuses: [{ id: "wamid.two", status: "failed" }] }); expect(await last()).toMatchObject({ text: "Two", undelivered: "failed" });
  });
});

describe("closing a chat", () => {
  it("is told to the customer within 24 hours of their last message, and the page knows when it won't be", async () => {
    for (const [hours, told] of [[23, 1], [25, 0]] as const) {
      const s = salon(), dana = await staffMember(s, "dana@example.com"), t0 = s.app.now; await waits(s, "Priya"); const [{ id: chat }] = await chats(dana); await dana.post("take", { chat });
      s.app.now += hours * HOUR; dana.token = await signed(s.key, s.claims("dana@example.com")); s.sent.length = 0;
      const before = (await dana.get(`chat?id=${chat}`)).body; expect(before.heard).toBe(t0); expect(s.app.now - before.heard < 86_400).toBe(told === 1);
      expect((await dana.post("close", { chat })).body).toEqual({ ok: true }); expect([hours, s.sent.filter((x) => x.url.includes("graph.facebook.com")).length]).toEqual([hours, told]);
      expect((await dana.get(`chat?id=${chat}`)).body.messages.at(-1).undelivered).toBe(told ? undefined : "outside_window");
    }
  });
});

describe("the diary", () => {
  it("calls a booking new for a day, and never a ready-made one", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), { start } = await books(s), mine = (x: Any) => x.name === "Priya" && x.start === start;
    expect((await find(dana, mine)).fresh).toBe(true); expect(await find(dana, (x) => x.fresh && !mine(x))).toBeUndefined();
    s.app.now += 25 * HOUR; dana.token = await signed(s.key, s.claims("dana@example.com")); expect((await find(dana, mine)).fresh).toBe(false);
  });
  it("lets staff move and cancel any appointment that is still to come", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), x = await find(dana, (b) => !b.yours && b.service === "haircut"); expect(x, "a ready-made haircut").toBeDefined();
    const [to] = (await dana.get(`times?ref=${x.ref}`)).body.slots; expect((await dana.post("change", { tool: "staff_move", args: { moves: [{ ref: x.ref, staff: to.staff, start: to.start }] } })).body.ok).toBe(true);
    expect((await dana.post("change", { tool: "staff_cancel", args: { ref: x.ref } })).body.ok).toBe(true); expect(await find(dana, (b) => b.ref === x.ref)).toBeUndefined();
  });
  it("and the chat stay under the free plan's 50 database queries", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"); await books(s); const [{ id }] = await chats(dana);
    for (const path of ["inbox", `chat?id=${id}`, "diary?date=2027-01-15"]) { const q = Number(/(\d+) queries/.exec((await dana.get(path)).headers.get("server-timing") ?? "")?.[1]); expect(q).toBeGreaterThan(0); expect([path, q <= 50]).toEqual([path, true]); }
  });
});

describe("a customer", () => {
  it("of the demo never receives who on the staff wrote, or a reply's own name", async () => {
    const s = salon(), b = await opened(s); await tap(b, "person"); const { chat } = (await b.get("/api/chat")).body; await b.post("/api/staff/take", { chat }); await b.post("/api/staff/reply", { chat, text: "Hello.", id: "x" });
    const said = (await b.get("/api/chat")).body.messages.findLast((m: Any) => m.who === "staff"); expect(said).toMatchObject({ text: "Hello." }); for (const k of ["by", "id", "english"]) expect(said).not.toHaveProperty(k);
  });
});

describe("a stand-in for Meta", () => {
  const from = (vars: object) => configOf({ ...VARS, ...vars }).wa.graph;
  it("counts only on this computer, for an app on this computer", () => {
    expect(from({})).toBe("https://graph.facebook.com"); expect(from({ SITE: "http://127.0.0.1:8800", WA_GRAPH: "http://127.0.0.1:8800" })).toBe("http://127.0.0.1:8800");
    for (const vars of [{ WA_GRAPH: "http://127.0.0.1:8800" }, { WA_GRAPH: "https://graph.example.com" }, { SITE: "http://127.0.0.1:8800", WA_GRAPH: "http://10.0.0.4:80" }]) expect(() => from(vars), JSON.stringify(vars)).toThrow(/WA_GRAPH/);
  });
});
