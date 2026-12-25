// First build day, check 1 (SPEC 14): bookings written through the shared approval steps stay single in Cloudflare's own database.
// The scratch proof research/shared-approval-booking-check.py ran the same cases in plain SQLite.
import { beforeEach, describe, expect, it } from "vitest";
import { ask, decide, type Person, type Prepared, type Write } from "../../src/shared/approvals.ts";
import type { Check } from "../../src/ports/records.ts";
import { db, newId, now, raw, valueOf } from "../shared/helpers.ts";

type Slot = [staff: string, minute: number, length: number];
const blocks = ([s, m, len]: Slot) => Array.from({ length: len / 15 }, (_, i) => `${s}:${m + i * 15}`);
const w = (kind: string, rec: string, field: string, after: string, before: string | null = null): Write => ({ kind, rec, field, before, after });
const is = (kind: string, rec: string, field: string, expected: string | null, shipped: string | null = null): Check => ({ kind, rec, field, shipped, expected });
const free = (b: string, shipped = "free") => is("block", b, "holder", "free", shipped);
const customer = (id: string): Person => ({ role: "customer", id, label: "Nina" }), staff: Person = { role: "staff", id: null, label: "You" };
const change = (writes: Write[], checks: Check[]): Prepared => ({ writes, checks, shown: { say: "Book a haircut", record: writes[0]!.rec, fieldName: "", before: "", after: "", why: "", quote: "", evidence: [], notices: [] } });

const book = (ref: string, slot: Slot, o: { checked?: boolean; shipped?: Record<string, string> } = {}) =>
  change([w("booking", ref, "status", "booked"), w("booking", ref, "at", slot.join(":")), w("booking", ref, "version", "1"), ...blocks(slot).map((b) => w("block", b, "holder", ref))], o.checked === false ? [] : blocks(slot).map((b) => free(b, o.shipped?.[b])));
const standing = (ref: string, v: number) => [is("booking", ref, "version", String(v)), is("booking", ref, "status", "booked")];
function move(ref: string, from: Slot, to: Slot, v: number): Prepared {
  const a = new Set(blocks(from)), b = new Set(blocks(to)), gained = [...b.difference(a)];
  return change([w("booking", ref, "at", to.join(":")), w("booking", ref, "version", String(v + 1)), ...[...a.difference(b)].map((x) => w("block", x, "holder", "free")), ...gained.map((x) => w("block", x, "holder", ref))], [...gained.map((x) => free(x)), ...standing(ref, v)]);
}
const cancel = (ref: string, at: Slot, v: number) => change([w("booking", ref, "status", "cancelled"), w("booking", ref, "version", String(v + 1)), ...blocks(at).map((b) => w("block", b, "holder", "free"))], standing(ref, v));

/** One salon, as in a real deployment: many customers on one desk, each card a task of its own. */
let d = "";
beforeEach(async () => { d = newId("salon"); await db.prepare("INSERT INTO desks (id, session_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?)").bind(d, d, now(), now(), now() + 3600).run(); });
async function card(p: Prepared, who: Person): Promise<() => Promise<boolean>> {
  const task = newId("task");
  await db.prepare("INSERT INTO tasks (id, desk, about, scope, started_by, source, state, created_at, last_step) VALUES (?, ?, ?, ?, 'page', 'live', 'waiting', ?, ?)").bind(task, d, task, who.id ?? "", now(), now()).run();
  const id = await ask(db, { desk: d, task, round: 1, tool: "book", args: {}, prepared: p, approver: who.role, approverId: who.id, who: "agent", hours: 0.25 }, now());
  // The code check says yes every time, so only the database stands between two customers and one time.
  return async () => (await decide(db, { desk: d, changeId: id, decision: "approve", person: who, recheck: async () => ({ ok: true, writes: p.writes }) }, now())).ok;
}
const confirm = async (p: Prepared, who: Person) => (await card(p, who))();
const holder = (b: string) => valueOf(d, b, "holder");
/** Every live booking holds each of its own blocks. */
async function whole(): Promise<boolean> {
  const { results } = await db.prepare("SELECT s.rec AS ref, a.value AS at FROM records s JOIN records a ON a.desk = s.desk AND a.rec = s.rec AND a.field = 'at' WHERE s.desk = ? AND s.kind = 'booking' AND s.field = 'status' AND s.value = 'booked'").bind(d).all<{ ref: string; at: string }>();
  for (const { ref, at } of results) { const [s, m, len] = at.split(":"); for (const b of blocks([s!, Number(m), Number(len)])) if ((await holder(b)) !== ref) return false; }
  return true;
}
async function thirtyAtOnce(checked: boolean): Promise<number> {
  const cards = await Promise.all(Array.from({ length: 30 }, (_, i) => card(book(`R${i}`, ["mei", 600 + 15 * (i % 3), 45], { checked }), customer(`p${i}`))));
  return (await Promise.all(cards.map((press) => press()))).filter(Boolean).length;
}

describe("thirty customers confirm overlapping times at once", () => {
  it("one is booked, and it holds all of its time", async () => { expect(await thirtyAtOnce(true)).toBe(1); expect(await whole()).toBe(true); });
  it("the database rule alone is enough, if code forgets the check", async () => { expect(await thirtyAtOnce(false)).toBe(1); expect(await whole()).toBe(true); });
  it("the check alone is enough; with both guards out they double book, so this test can fail", async () => {
    const rule = (await db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'block_held'").first<{ sql: string }>())!.sql;
    await db.prepare("DROP TRIGGER block_held").run();
    try {
      expect(await thirtyAtOnce(true)).toBe(1);
      d = newId("salon"); await db.prepare("INSERT INTO desks (id, session_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?)").bind(d, d, now(), now(), now() + 3600).run();
      expect(await thirtyAtOnce(false)).toBe(30); expect(await whole()).toBe(false);
    } finally { await db.prepare(rule).run(); }
  });
});

describe("one booking after another", () => {
  const nina = customer("nina"), leo = customer("leo"), AT: Slot = ["arjun", 645, 45];
  it("two presses on the same Confirm book once", async () => {
    const press = await card(book("B1", AT), nina);
    expect((await Promise.all([press(), press()])).filter(Boolean)).toHaveLength(1); expect(await press()).toBe(false); expect(await whole()).toBe(true);
  });
  it("back to back is allowed; moving onto a taken time is refused and the old time stays", async () => {
    expect([await confirm(book("B1", AT), nina), await confirm(book("B2", ["arjun", 690, 45]), leo)]).toEqual([true, true]);
    expect(await confirm(move("B1", AT, ["arjun", 675, 45], 1), nina)).toBe(false);
    expect(await valueOf(d, "B1", "at")).toBe("arjun:645:45"); expect(await whole()).toBe(true);
  });
  it("a move over its own time works and frees the end; one made for an older version is refused", async () => {
    await confirm(book("B1", AT), nina); const old = await card(move("B1", AT, ["mei", 900, 45], 1), nina);
    expect(await confirm(move("B1", AT, ["arjun", 630, 45], 1), nina)).toBe(true); expect(await holder("arjun:675")).toBe("free"); expect(await whole()).toBe(true);
    expect(await old()).toBe(false); expect(await holder("mei:900")).toBeNull();
  });
  it("a cancelled booking frees its time without a delete, can't be moved, and the time can be booked again", async () => {
    await confirm(book("B1", AT), nina);
    expect(await confirm(cancel("B1", AT, 1), nina)).toBe(true); expect(await holder("arjun:645")).toBe("free");
    expect(await confirm(move("B1", AT, ["mei", 900, 45], 2), nina)).toBe(false);
    expect(await confirm(book("B3", AT), leo)).toBe(true); expect(await whole()).toBe(true);
  });
  it("a time held by a ready-made appointment is refused, though it isn't in the database", async () => expect(await confirm(book("B4", ["dana", 600, 45], { shipped: { "dana:615": "READY1" } }), nina)).toBe(false));
  it("a patch test and its color are booked by one Confirm, or neither", async () => {
    const both = (a: string, b: string, t: Slot, c: Slot) => { const x = book(a, t), y = book(b, c); return change([...x.writes, ...y.writes], [...x.checks, ...y.checks]); };
    expect(await confirm(both("PT", "CO", ["lee", 600, 15], ["lee", 3600, 120]), nina)).toBe(true); expect([await holder("lee:600"), await holder("lee:3705")]).toEqual(["PT", "CO"]);
    expect(await confirm(both("PT2", "CO2", ["lee", 660, 15], ["lee", 3690, 120]), leo)).toBe(false); expect([await holder("lee:660"), await valueOf(d, "PT2", "status")]).toEqual([null, null]);
  });
  it("another customer can't confirm a card, and a customer can't approve a late move; staff can", async () => {
    await confirm(book("B1", AT), nina);
    const late = move("B1", AT, ["arjun", 900, 45], 1), task = newId("task");
    await db.prepare("INSERT INTO tasks (id, desk, about, scope, started_by, source, state, created_at, last_step) VALUES (?, ?, ?, 'nina', 'page', 'live', 'waiting', ?, ?)").bind(task, d, task, now(), now()).run();
    const id = await ask(db, { desk: d, task, round: 1, tool: "late_move", args: {}, prepared: late, approver: "staff", who: "customer", hours: 1 }, now());
    const press = async (person: Person) => (await decide(db, { desk: d, changeId: id, decision: "approve", person, recheck: async () => ({ ok: true, writes: late.writes }) }, now())).ok;
    expect([await press(nina), await press(leo), await press(staff)]).toEqual([false, false, true]); expect(await whole()).toBe(true);
  });
  it("nobody with the database in hand can pass a held time to someone else", async () => {
    await confirm(book("B1", AT), nina);
    expect(await raw("UPDATE records SET value = 'B9' WHERE desk = ? AND rec = 'arjun:645'", d)).toBe(false); expect(await holder("arjun:645")).toBe("B1");
  });
});
