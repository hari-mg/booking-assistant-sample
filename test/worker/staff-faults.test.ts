// What a review of the staff page's server found (SPEC 4.11), each held by a test: queries, names, replies that stop half way, and what the page is told.
import { describe, expect, it } from "vitest";
import { from, ids, press, salon, signed, staffMember, text, writes, type Salon, type StaffBrowser } from "./sign-in.ts";
import { HOUR } from "./app.ts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const queries = (r: { headers: Headers }) => Number(/(\d+) queries/.exec(r.headers.get("server-timing") ?? "")?.[1]);
const chats = async (b: StaffBrowser): Promise<Any[]> => (await b.get("inbox")).body.chats;
const waits = async (s: Salon, name = "Priya") => { const who = from(); await writes(s, who, text("person"), name); return who; };
async function books(s: Salon, name = "Priya", who = from()) {
  const time = ids(await writes(s, who, press("book|haircut"), name)).find((i) => i.startsWith("time|"))!;
  const card = await writes(s, who, press(time), name); await writes(s, who, press(ids(card).find((i) => i.startsWith("confirm|"))!), name);
  return { who, start: Number(time.split("|")[2]) };
}
const later = async (s: Salon, b: StaffBrowser, now: number) => { s.app.now = now; b.token = await signed(s.key, s.claims("dana@example.com")); };
const yours = async (b: StaffBrowser): Promise<Any[]> => (await Promise.all([14, 15, 16, 17].map((d) => b.get(`diary?date=2027-01-${d}`)))).flatMap((r) => r.body.staff.flatMap((p: Any) => p.bookings)).filter((x: Any) => x.yours);
const refuse = (s: Salon, answer: () => Response) => { const was = s.outside; s.outside = (url) => (url.includes("graph.facebook.com") ? answer() : was(url)); return () => { s.outside = was; }; };
/** Dana has Priya's chat, and nothing has been sent in it yet. */
const ready = async () => { const s = salon(), dana = await staffMember(s, "dana@example.com"), who = await waits(s), [{ id: chat }] = await chats(dana); await dana.post("take", { chat }); s.sent.length = 0; return { s, dana, who, chat, last: async () => (await dana.get(`chat?id=${chat}`)).body.messages.at(-1) }; };

/** The database answers only so many queries, then refuses, as the free plan does. Returns the way back. */
function limited(s: Salon, most: number): () => void {
  const real = s.app.db; let n = 0; const one = <T>(f: () => T): T => { if (++n > most) throw new Error("Too many API requests by single Worker invocation."); return f(); };
  const wrap = (p: D1PreparedStatement): D1PreparedStatement => ({ raw_: p, bind: (...v: unknown[]) => wrap(p.bind(...v)), first: async (c?: string) => one(() => (c === undefined ? p.first() : p.first(c))), run: async () => one(() => p.run()), all: async () => one(() => p.all()) }) as Any;
  s.app.db = { prepare: (q: string) => wrap(real.prepare(q)), batch: async (l: Any[]) => one(() => real.batch(l.map((x) => x.raw_))) } as Any;
  return () => { s.app.db = real; };
}

describe("the free plan's 50 database queries", () => {
  it("hold for reminders, however many went already, and nobody is left out", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), starts: number[] = [];
    for (let i = 0; i < 12; i++) starts.push((await books(s, `Priya ${i}`)).start);
    await later(s, dana, Math.max(...starts) - 23 * HOUR); s.sent.length = 0;
    const due = starts.filter((t) => t > s.app.now).length, seen: [number, number][] = [];
    for (let i = 0; i < 5; i++) { const r = await dana.post("reminders"); expect(r.status).toBe(200); seen.push([r.body.sent, queries(r)]); }
    expect(seen.reduce((a, [n]) => a + n, 0)).toBe(due); expect(s.sent.filter((x) => x.url.includes("graph.facebook.com")).length).toBe(due); expect(due).toBeGreaterThan(5);
    expect(Math.max(...seen.map(([, q]) => q)), JSON.stringify(seen)).toBeLessThanOrEqual(44);
  });
  it("hold for a move of an appointment its customer has asked to change, and the customer hears it", async () => {
    for (const ask of ["cancel", "move"]) {
      const s = salon(), dana = await staffMember(s, "dana@example.com"), { who, start } = await books(s); await later(s, dana, start - 5 * HOUR);
      const [mine] = await yours(dana), step = await writes(s, who, press(`${ask}|${mine.ref}`));
      if (ask === "move") { const t = ids(step).find((i) => i.startsWith("time|")); await writes(s, who, press(t!)); }
      await writes(s, who, press("send")); expect((await dana.get("inbox")).body.requests.length, ask).toBe(1);
      const [to] = (await dana.get(`times?ref=${mine.ref}`)).body.slots; s.sent.length = 0;
      const r = await dana.post("change", { tool: "staff_move", args: { moves: [{ ref: mine.ref, staff: to.staff, start: to.start }] } });
      expect(r.body.ok).toBe(true); expect(JSON.stringify(s.sent.map((x) => x.body))).toMatch(/moved/i); expect([ask, queries(r)]).toEqual([ask, Math.min(queries(r), 47)]);
    }
  });
  it("run out only after the change is saved: the press still says so, and the next request tells the customer", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), { who, start } = await books(s); await later(s, dana, start - 5 * HOUR);
    const [mine] = await yours(dana); await writes(s, who, press(`cancel|${mine.ref}`)); await writes(s, who, press("send")); const [to] = (await dana.get(`times?ref=${mine.ref}`)).body.slots;
    s.sent.length = 0; const back = limited(s, 36), r = await dana.post("change", { tool: "staff_move", args: { moves: [{ ref: mine.ref, staff: to.staff, start: to.start }] } });
    expect(r).toMatchObject({ status: 200, body: { ok: true, more: true } });
    back(); expect((await dana.post("deliver")).body).toEqual({ ok: true });
    expect(JSON.stringify(s.sent.map((x) => x.body)).match(/moved/gi)?.length).toBeGreaterThan(0); const n = s.sent.length; await dana.post("deliver"); expect(s.sent.length).toBe(n); // each once
  });
  it("wherever they run out after the change is saved, its customer hears of their own request once", async () => {
    const heard: [number, number][] = [];
    for (let most = 30; most <= 48; most++) {
      const s = salon(), dana = await staffMember(s, "dana@example.com"), { who, start } = await books(s); await later(s, dana, start - 5 * HOUR);
      const [mine] = await yours(dana); await writes(s, who, press(`cancel|${mine.ref}`)); await writes(s, who, press("send")); const [to] = (await dana.get(`times?ref=${mine.ref}`)).body.slots;
      const back = limited(s, most), r = await dana.post("change", { tool: "staff_move", args: { moves: [{ ref: mine.ref, staff: to.staff, start: to.start }] } }); back();
      if (r.status !== 200) continue; // stopped earlier: the page says to look again
      await dana.post("deliver"); await dana.post("deliver");
      heard.push([most, (await s.app.db.prepare("SELECT COUNT(*) AS n FROM messages WHERE desk = ? AND who = 'assistant' AND body LIKE '%\"changed\"%'").bind(s.desk).first<{ n: number }>())!.n]);
    }
    expect(heard.length).toBeGreaterThan(10); expect(heard.filter(([, n]) => n !== 1)).toEqual([]);
  });
  it("hold for an inbox full of late requests", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), all: Any[] = [];
    for (let i = 0; i < 4; i++) all.push(await books(s, `Priya ${i}`));
    await later(s, dana, Math.min(...all.map((x) => x.start)) - 5 * HOUR); const cost = [queries(await dana.get("inbox"))];
    for (const [i, x] of all.entries()) { const mine = (await yours(dana)).find((b) => b.name === `Priya ${i}`); await writes(s, x.who, press(`cancel|${mine.ref}`), `Priya ${i}`); await writes(s, x.who, press("send"), `Priya ${i}`); cost.push(queries(await dana.get("inbox"))); }
    const { requests } = (await dana.get("inbox")).body; expect(requests.map((r: Any) => r.name).sort()).toEqual(["Priya 0", "Priya 1", "Priya 2", "Priya 3"]); for (const r of requests) expect(r).toMatchObject({ kind: "cancel", chat: expect.any(String), items: [{ service: "haircut" }] });
    expect(cost[4], cost.join()).toBe(cost[1]); // one more request costs nothing more
  });
});

describe("a name", () => {
  it("once used stays that person's, also after they changed it", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), mei = await staffMember(s, "mei@example.com", "Mei");
    await dana.post("name", { name: "Dana K" }); expect(await mei.post("name", { name: "dana" })).toMatchObject({ status: 409 });
    expect((await dana.post("name", { name: "Dana" })).status).toBe(200); expect((await mei.post("name", { name: "Dana K" })).status).toBe(409);
  });
  it("can't pass for another by its spaces or its letters", async () => {
    const s = salon(); await staffMember(s, "dana@example.com", "Dana K"); const mei = await staffMember(s, "mei@example.com", null);
    expect((await mei.post("name", { name: "Dana   K" })).status).toBe(409);
    for (const name of ["D\u0430na", "Assist\u0430nt", "D\u03b1na"]) expect((await mei.post("name", { name })).status, name).toBe(400);
    for (const name of ["Zoë", "Анна", "மீனா", "O'Neil-Smith"]) expect((await mei.post("name", { name })).status, name).toBe(200);
  });
});

describe("a reply", () => {
  it("from a page that shows someone else is not sent under this person's name", async () => {
    const { s, dana, chat } = await ready();
    expect(await dana.post("reply", { chat, text: "Hello." }, { "x-staff": "mei%40example.com" })).toMatchObject({ status: 409, body: { error: "Someone else has signed in here. Reload the page." } }); expect(s.sent.length).toBe(0);
    expect((await dana.post("reply", { chat, text: "Hello." }, { "x-staff": "dana%40example.com" })).body).toEqual({ sent: true });
  });
  it("that stopped before it was kept can be sent again after two minutes, once", async () => {
    const { s, dana, chat } = await ready(), body = { chat, text: "Hello.", id: "try-1" };
    const stored = `${s.desk}:${chat}`, mark = async (id: string) => s.app.db.prepare("INSERT INTO wa_seen (desk, id, at) VALUES (?, ?, ?)").bind(s.desk, `reply:${id}:try-1`, s.app.now).run();
    for (const id of [chat, stored, (await s.app.db.prepare("SELECT id FROM chats WHERE desk = ?").bind(s.desk).first<{ id: string }>())!.id]) await mark(id).catch(() => {});
    expect((await dana.post("reply", body)).status).toBe(409); s.app.now += 121;
    expect((await dana.post("reply", body)).body).toEqual({ sent: true }); expect(s.sent.length).toBe(1);
    s.app.now += 500; expect((await dana.post("reply", body)).body).toEqual({ sent: true }); expect(s.sent.length).toBe(1);
  });
  it("whose sending stopped half way says it may not have arrived", async () => {
    const { s, dana, chat, last } = await ready(); await dana.post("reply", { chat, text: "Hello.", id: "try-1" }); expect((await last()).undelivered).toBeUndefined();
    await s.app.db.prepare("DELETE FROM wa_sent WHERE desk = ? AND seq = (SELECT MAX(seq) FROM messages WHERE desk = ?1)").bind(s.desk).run();
    expect((await last()).undelivered).toBeUndefined(); s.app.now += 61; expect(await last()).toMatchObject({ text: "Hello.", undelivered: "unknown" });
  });
  it("that got no answer from WhatsApp says so, and never that it was refused", async () => {
    const { s, dana, chat, last } = await ready(), back = refuse(s, () => { throw new TypeError("network"); });
    await dana.post("reply", { chat, text: "One" }); expect(await last()).toMatchObject({ text: "One", undelivered: "unknown" }); back();
    refuse(s, () => new Response("no", { status: 400 })); await dana.post("reply", { chat, text: "Two" }); expect(await last()).toMatchObject({ text: "Two", undelivered: "failed" });
    expect(s.sent.at(-1)!.init.signal).toBeInstanceOf(AbortSignal); // never waited for without end
  });
});

describe("what the page looks at", () => {
  it("moves when a message could not be sent at once", async () => {
    const { s, dana, chat } = await ready(), mark = async () => (await dana.get("inbox")).body.mark; refuse(s, () => new Response("no", { status: 400 }));
    await dana.post("reply", { chat, text: "One" }); const before = await mark();
    await s.app.db.prepare("INSERT INTO wa_sent (wamid, desk, chat, seq, at, body, status) VALUES (?, ?, 'x', 1, 1, '{}', 'failed')").bind(`failed-${crypto.randomUUID()}`, s.desk).run(); expect(await mark()).not.toBe(before);
  });
  it("does not read everything ever received to say so", async () => {
    const { s, dana } = await ready(); await s.app.db.batch(Array.from({ length: 400 }, (_, i) => s.app.db.prepare("INSERT INTO wa_seen (desk, id, at) VALUES (?, ?, 1)").bind(s.desk, `wamid.in-${i}-${s.desk}`)));
    let read = 0; const db = s.app.db, spy = (p: D1PreparedStatement): D1PreparedStatement => new Proxy(p, { get: (t, k) => k === "bind" ? (...a: unknown[]) => spy(t.bind(...a)) : k === "all" || k === "run" ? async () => { const r = await (t as Any)[k](); read += r.meta?.rows_read ?? 0; return r; } : k === "first" ? async (c?: string) => { const r = await t.all(); read += r.meta?.rows_read ?? 0; const x = r.results[0] as Any; return x === undefined ? null : c ? x[c] : x; } : (t as Any)[k] });
    s.app.db = new Proxy(db, { get: (t, k) => k === "prepare" ? (q: string) => spy(t.prepare(q)) : typeof (t as Any)[k] === "function" ? (t as Any)[k].bind(t) : (t as Any)[k] });
    await dana.get("inbox"); s.app.db = db; expect(read).toBeGreaterThan(0); expect(read).toBeLessThan(200);
  });
  it("says of each appointment whether its own customer will be told, not a namesake", async () => {
    const s = salon(), dana = await staffMember(s, "dana@example.com"), a = await books(s), b = await books(s);
    const one = (await chats(dana)).at(-1); await dana.post("close", { chat: one.id }); // one of the two Priyas
    expect((await yours(dana)).map((x) => x.told).sort()).toEqual(["later", "now"]); expect(a.who).not.toBe(b.who);
    const ready = (await dana.get("diary?date=2027-01-15")).body.staff.flatMap((p: Any) => p.bookings).find((x: Any) => !x.yours); expect(ready.told).toBe("");
  });
});
