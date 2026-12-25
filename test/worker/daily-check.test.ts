// The daily check's own door (SPEC 9): its key stands in for the bot check and nothing else, and its visits take nothing from visitors.
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../shared/helpers.ts";
import { passagesOf } from "../../src/chat/answer.ts";
import { meaningFinder, pack } from "../../src/chat/find.ts";
import { book, browser, HOUR, last, outs, step, tap, world, type Browser, type World } from "./app.ts";

const KEY = "k".repeat(43), GUARD = { BOT_CHECK: "turnstile", TURNSTILE_SITEKEY: "site", TURNSTILE_SECRET: "secret", CHECK_KEY: KEY };
let w: World;
beforeEach(async () => { await db.batch(["counters", "stats"].map((t) => db.prepare(`DELETE FROM ${t}`))); w = world(GUARD); w.outside = () => Response.json({ success: false }); });
/** A browser that sends the key with everything, as scripts/daily-check.mjs does. */
const checker = (on: World, key = KEY): Browser => { const b = browser(on), post = b.post; return { ...b, get token() { return b.token; }, set token(t) { b.token = t; }, post: (path, body, headers) => post(path, body, { "x-check-key": key, ...headers }) }; };
const amount = async (who: string, what: string) => (await db.prepare("SELECT SUM(amount) AS n FROM counters WHERE who = ? AND what = ?").bind(who, what).first<{ n: number | null }>())!.n ?? 0;

describe("the key", () => {
  it("opens a desk without the bot check; without it, or with a wrong one, nobody passes", async () => {
    expect((await checker(w).post("/api/open")).status).toBe(200); expect(w.sent).toEqual([]);
    expect((await browser(w).post("/api/open")).status).toBe(403);
    expect((await checker(w, "wrong").post("/api/open")).body.error).toBe("Refused.");
  });
  it("is no key at all where none is set", async () => {
    const none = world({ ...GUARD, CHECK_KEY: "" });
    for (const key of ["", "undefined", KEY]) expect((await checker(none, key).post("/api/check")).status).toBe(403);
  });
  it("gives no way into another visitor's desk", async () => {
    const c = checker(w); expect((await c.post("/api/chat", { action: "mine" })).status).toBe(401);
  });
});

describe("what it spends", () => {
  it("comes from its own part of the day, also when visitors have used all of theirs", async () => {
    await db.batch(["neurons", "rows"].map((what) => db.prepare("INSERT INTO counters (period, who, what, amount) VALUES ('2027-01-14', 'all', ?, 1000000)").bind(what)));
    const c = checker(w); await c.post("/api/open");
    w.replies.push(step({ step: "answer", english: "Do I need a patch test?" }), JSON.stringify({ status: "answered", parts: [{ text: "Yes.", citations: [{ chunk_id: "C1", quote: "A full color needs a clear patch test" }] }] }));
    expect(last(await c.post("/api/chat", { text: "Do I need a patch test?" }), "answer").parts[0].text).toBe("Yes.");
    expect(await amount("all", "check_neurons")).toBeGreaterThan(20); expect(await amount("all", "neurons")).toBe(1000000);
  });
  it("stops at its reserve", async () => {
    await db.prepare("INSERT INTO counters (period, who, what, amount) VALUES ('2027-01-14', 'all', 'check_neurons', 195)").run();
    const c = checker(w); await c.post("/api/open");
    expect(outs(await c.post("/api/chat", { text: "Do I need a patch test?" })).map((o) => o.key)).toEqual(["paused"]); expect(w.asked).toEqual([]);
  });
});

/** Every desk closed this long ago by the real clock, which the database's own rules go by; the app's clock joins it. */
const closed = async (ago: number) => { w.app.now = Math.floor(Date.now() / 1000); await db.prepare("UPDATE desks SET expires_at = ?").bind(w.app.now - ago).run(); };
describe("the clean-up", () => {
  it("deletes closed desks a few at a time within the free plan's queries, says when more are left, and doesn't count itself as a visitor", async () => {
    const c = checker(w); await c.post("/api/open"); await book(c); await c.post("/api/reset");
    w.outside = () => Response.json({ success: true });
    for (let i = 0; i < 9; i++) { const b = browser(w); expect((await b.post("/api/open", { bot: "ok" })).status).toBe(200); if (!i) await tap(b, "book", "haircut"); }
    await closed(HOUR);
    const first = await c.post("/api/check"); expect(first.body).toMatchObject({ deleted: 8, more: true });
    expect(Number(/"(\d+) queries"/.exec(first.headers.get("server-timing")!)![1])).toBeLessThanOrEqual(45);
    expect((await c.post("/api/check")).body).toMatchObject({ more: false, closed_over_a_day_ago: 0 });
    const { results } = await db.prepare("SELECT what, SUM(n) AS n FROM stats GROUP BY what").all<{ what: string; n: number }>(), n = Object.fromEntries(results.map((r) => [r.what, r.n]));
    expect(n.chat_web).toBe(9); expect(n.booked).toBeUndefined();
  });
  it("tells of a desk that should have been gone a day ago", async () => {
    const c = checker(w); await c.post("/api/open");
    await closed(25 * HOUR);
    // Its rows can't be deleted, as when a rule in the database refuses: it stays, and is reported.
    await db.prepare("CREATE TRIGGER stuck BEFORE DELETE ON desks BEGIN SELECT RAISE(ABORT, 'stuck'); END").run();
    try { expect((await c.post("/api/check")).body.closed_over_a_day_ago).toBeGreaterThan(0); }
    finally { await db.prepare("DROP TRIGGER stuck").run(); }
  });
});

describe("what it hears", () => {
  const told = async (reply: () => Response) => { w.outside = reply; return (await checker(w).post("/api/check")).body.bot_secret; };
  it("whether Cloudflare knows the bot check's secret, without which no visitor could open a chat", async () => {
    const codes = (...c: string[]) => () => Response.json({ success: false, "error-codes": c });
    expect(await told(codes("invalid-input-response"))).toBe("ok");
    expect(w.sent.at(-1)!.body).toEqual({ secret: "secret", response: "daily-check" });
    expect(await told(codes("invalid-input-secret"))).toBe("invalid-input-secret");
    expect(await told(codes("invalid-input-secret", "invalid-input-response"))).toContain("secret");
    expect(await told(() => Response.json({ success: true }))).toBe("anyone passes");
    expect(await told(() => { throw new Error("down"); })).toBe("no answer");
    expect(await told(() => new Response("busy", { status: 503 }))).toBe("no answer");
  });
  it("how often search by meaning failed, its own questions apart", async () => {
    const pages = passagesOf([{ title: "Salon", text: "# Salon\n\n## Color\nA full color needs a clear patch test.\n\n## Parking\nThe street behind has free parking." }]);
    w.app.find = meaningFinder(pages, { model: "m", dimensions: 2, pages: "", vectors: pack(pages.map(() => [1, 0])) }, { id: "m", embed: async () => { throw new Error("deprecated"); } });
    const c = checker(w); await c.post("/api/open");
    w.replies.push(step({ step: "answer", english: "Do I need a patch test?" }), JSON.stringify({ status: "answered", parts: [{ text: "Yes.", citations: [{ chunk_id: "C1", quote: "A full color needs a clear patch test" }] }] }));
    expect(last(await c.post("/api/chat", { text: "Do I need a patch test?" }), "answer").parts[0].text).toBe("Yes.");
    await db.prepare("INSERT INTO counters (period, who, what, amount) VALUES ('2027-01-13', 'all', 'search_failed', 3)").run();
    expect((await c.post("/api/check")).body.search_failed).toEqual({ check: 1, visitors: 3 });
  });
});

describe("a key in the wrong hands", () => {
  it("can write no more than the check's own share, and takes no rows from visitors", async () => {
    const c = checker(w); await c.post("/api/open"); await tap(c, "book", "haircut"); await w.flush();
    expect(await amount("check", "rows")).toBeGreaterThan(20); expect(await amount("all", "rows")).toBe(0);
    await db.prepare("UPDATE counters SET amount = 4000 WHERE who = 'check' AND what = 'rows'").run();
    expect((await tap(c, "book", "haircut")).status).toBe(429);
    await closed(HOUR); await db.prepare("UPDATE counters SET period = strftime('%Y-%m-%d', 'now')").run();
    expect((await c.post("/api/check")).body.deleted).toBeGreaterThan(0); await w.flush();
    expect(await amount("check", "rows")).toBe(4000); expect(await amount("check", "cleanup_rows")).toBeGreaterThan(0);
  });
});
