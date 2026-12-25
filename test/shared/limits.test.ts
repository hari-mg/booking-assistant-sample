import { describe, expect, it } from "vitest";
import { dayUtc, fingerprint, give, metered, resetText, take, used, visitorKey } from "../../src/shared/limits.ts";
import { db, newId } from "./helpers.ts";

describe("counters", () => {
  it("never go over the limit, even when taken at the same moment", async () => {
    const c = { period: "2026-12-22", who: newId(), what: "live", amount: 1, max: 2 };
    expect((await Promise.all(Array.from({ length: 6 }, () => take(db, c)))).filter(Boolean)).toHaveLength(2);
    expect(await used(db, c.period, c.who, c.what)).toBe(2);
  });
  it("refuse a first amount that is already too much, and start afresh the next day", async () => {
    const c = { period: "2026-12-22", who: newId(), what: "neurons", amount: 300, max: 250 };
    expect(await take(db, c)).toBe(false);
    expect(await used(db, c.period, c.who, c.what)).toBe(0);
    expect(await take(db, { ...c, amount: 250 })).toBe(true);
    expect(await take(db, { ...c, amount: 250, period: "2026-12-23" })).toBe(true);
  });
  it("correct a reserved amount to what was really used", async () => {
    const c = { period: "d", who: newId(), what: "neurons" };
    await take(db, { ...c, amount: 40, max: 250 });
    await give(db, { ...c, amount: 28.5 });
    expect(await used(db, c.period, c.who, c.what)).toBeCloseTo(11.5);
  });
});
describe("small parts", () => {
  it("say when limits reset, in time left and UTC", () => {
    expect(resetText(Date.parse("2026-12-22T19:10:00Z") / 1000)).toBe("5 h (00:00 UTC)");
    expect(resetText(Date.parse("2026-12-22T23:30:00Z") / 1000)).toBe("30 min (00:00 UTC)");
    expect(dayUtc(Date.parse("2026-12-22T23:59:59Z") / 1000)).toBe("2026-12-22");
  });
  it("count visitors by a fingerprint that changes daily and never holds the address", async () => {
    const a = await visitorKey("203.0.113.9", "Safari", "2026-12-22", "s");
    expect(a).toBe(await visitorKey("203.0.113.9", "Safari", "2026-12-22", "s"));
    expect(a).not.toBe(await visitorKey("203.0.113.9", "Safari", "2026-12-23", "s"));
    expect(a).not.toContain("203");
    expect(await fingerprint("abc")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("count the rows a request writes", async () => {
    const m = metered(db), who = newId();
    await m.db.prepare("INSERT INTO counters (period, who, what, amount) VALUES ('d', ?, 'x', 1)").bind(who).run();
    await m.db.batch([m.db.prepare("UPDATE counters SET amount = 2 WHERE who = ?").bind(who)]);
    expect((await m.db.prepare("SELECT amount FROM counters WHERE who = ?").bind(who).first<{ amount: number }>())?.amount).toBe(2);
    expect(m.rows()).toBeGreaterThanOrEqual(2);
  });
});
