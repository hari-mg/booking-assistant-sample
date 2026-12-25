// Booking, moving and cancelling through the approval steps (SPEC 4.2 to 4.4), in Cloudflare's local database. A card writes nothing; a press writes exactly it.
import { beforeEach, describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { diaryOf } from "../../src/booking/diary.ts";
import { request, type Ask } from "../../src/booking/request.ts";
import { bookingTools } from "../../src/booking/tools.ts";
import { chooseAnother, confirm } from "../../src/channels/customer.ts";
import { answer, byHand } from "../../src/channels/staff.ts";
import { changesOf } from "../../src/shared/approvals.ts";
import { callTool } from "../../src/shared/tools.ts";
import { gateFor } from "../../src/booking/request.ts";
import { metered } from "../../src/shared/limits.ts";
import { openTask, tasksOf } from "../../src/shared/tasks.ts";
import { db, logOf, newId, raw, recordsOf } from "../shared/helpers.ts";

const chi = (day: number, time: string) => Date.parse(`2027-01-${String(day).padStart(2, "0")}T${time}:00-06:00`) / 1000;
const NOW = chi(14, "14:00"), MIN = 60, HOUR = 3600, B = osterlea, FRI3 = { staff: "dana", start: chi(15, "15:30") };

let d = "";
beforeEach(async () => { d = newId("desk"); await db.prepare("INSERT INTO desks (id, session_hash, created_at, last_used, expires_at) VALUES (?, ?, ?, ?, ?)").bind(d, d, NOW, NOW, NOW + 30 * 24 * HOUR).run(); }); // a desk lives 24 hours from its last use; these tests jump days ahead
const ask = (tool: Ask["tool"], args: unknown, customer = "nina", now = NOW) => request(db, B, { desk: d, customer, tool, args }, now);
const card = async (tool: Ask["tool"], args: unknown, customer = "nina", now = NOW) => { const r = await ask(tool, args, customer, now); if (!r.ok) throw new Error(`no card: ${r.why}`); return r.changeId; };
const why = async (p: Promise<Awaited<ReturnType<typeof ask>>>) => { const r = await p; return r.ok ? "asked" : r.why; };
const yes = (changeId: string, customer = "nina", now = NOW) => confirm(db, B, { desk: d, changeId, customer }, now);
const book = async (ref: string, slot = FRI3, service = "haircut", customer = "nina") => { const r = await yes(await card("book", { ref, service, ...slot }, customer), customer); expect(r, r.why).toMatchObject({ ok: true }); };
const find = async (ref: string) => (await diaryOf(db, B, d, NOW)).find((x) => x.ref === ref);
const state = async (changeId: string) => (await changesOf(db, d)).find((c) => c.id === changeId)?.state;
const COLOR = { ref: "COLOR1", service: "full_color", staff: "dana", start: chi(19, "16:00"), test: { ref: "TEST1", staff: "dana", start: chi(15, "15:30") } };

describe("booking", () => {
  it("asking writes nothing; Confirm writes exactly that booking and holds its time", async () => {
    const id = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    expect(await recordsOf(d)).toEqual([]); expect(await find("B1")).toBeUndefined();
    expect(await yes(id)).toMatchObject({ ok: true, state: "done" });
    expect(await find("B1")).toMatchObject({ service: "haircut", staff: "dana", start: FRI3.start, status: "booked", customer: "nina", version: 1 });
    expect((await recordsOf(d)).filter((r) => r.kind === "block")).toHaveLength(3);
    expect((await tasksOf(db, d)).map((t) => t.state)).toEqual(["finished"]);
    expect((await logOf(d)).some((l) => l.what === "change_done")).toBe(true);
  });
  it("a second press does it once", async () => {
    const id = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    const both = await Promise.all([yes(id), yes(id)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1); expect((await yes(id)).ok).toBe(false);
    expect((await logOf(d)).filter((l) => l.what === "change_done")).toHaveLength(1);
  });
  it("only the customer who asked can press Confirm", async () => {
    const id = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    expect((await yes(id, "leo")).ok).toBe(false); expect(await recordsOf(d)).toEqual([]); expect(await state(id)).toBe("waiting");
  });
  it("says why a time can't be asked for: closed, too soon, taken, and a ready-made appointment's time", async () => {
    expect(await why(ask("book", { ref: "B1", service: "haircut", staff: "dana", start: chi(18, "15:30") }))).toBe("closed");
    expect(await why(ask("book", { ref: "B2", service: "haircut", staff: "dana", start: chi(14, "15:30") }))).toBe("too_soon");
    expect(await why(ask("book", { ref: "B3", service: "haircut", staff: "dana", start: chi(15, "10:00") }))).toBe("taken"); // Tess's color
    await book("B4");
    expect(await why(ask("book", { ref: "B5", service: "haircut", ...FRI3 }, "leo"))).toBe("taken");
  });
  it("a time taken between the card and Confirm is not written, and another card can follow", async () => {
    const id = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    await book("B2", FRI3, "haircut", "leo");
    expect(await yes(id)).toMatchObject({ ok: false, state: "out_of_date", why: "taken" });
    expect(await find("B1")).toBeUndefined();
    await book("B1", { staff: "dana", start: chi(15, "12:00") });
  });
  it("a card runs out after 15 minutes", async () => {
    const id = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    expect(await yes(id, "nina", NOW + 16 * MIN)).toMatchObject({ ok: false, state: "expired" }); expect(await recordsOf(d)).toEqual([]);
  });
  it("after the fifth card turned down, a person is offered", async () => {
    let task = "";
    for (let i = 0; i < 5; i++) {
      const r = await ask("book", { ref: "B1", service: "haircut", ...FRI3 });
      expect(r.ok, String(i)).toBe(true); if (!r.ok) return;
      task = r.taskId; expect((await chooseAnother(db, B, { desk: d, changeId: r.changeId, customer: "nina" }, NOW)).ok).toBe(true);
    }
    expect((await tasksOf(db, d)).find((t) => t.id === task)?.state).toBe("left"); expect(await recordsOf(d)).toEqual([]);
  });
  it("asking again for the same booking drops the card before", async () => {
    const first = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    const second = await card("book", { ref: "B1", service: "haircut", staff: "dana", start: chi(15, "12:00") });
    expect(await state(first)).toBe("out_of_date"); // replaced, and the log says the app did it, not the customer
    expect((await logOf(d)).filter((l) => l.what === "change_rejected")).toEqual([]); expect((await yes(first)).ok).toBe(false); expect((await yes(second)).ok).toBe(true);
    expect((await find("B1"))?.start).toBe(chi(15, "12:00"));
  });
});

describe("nobody else's booking", () => {
  beforeEach(() => book("MINE"));
  const gate = () => gateFor(db, B, NOW, 0.25);
  async function as(customer: string, tool: string, args: unknown) {
    const task = (await openTask(db, { desk: d, about: newId("about"), scope: customer, startedBy: "page", source: "live" }, NOW))!;
    return callTool(gate(), { desk: d, taskId: task.id, tool, args, caller: { kind: "agent", id: "assistant", label: "Assistant" } }, NOW);
  }
  it("can't be seen, moved, cancelled or re-asked by another customer, by any route", async () => {
    const before = await recordsOf(d);
    const tries: [string, unknown][] = [["get_booking", { ref: "MINE" }], ["move", { moves: [{ ref: "MINE", staff: "mei", start: chi(16, "12:00") }] }], ["cancel", { ref: "MINE" }], ["late_move", { moves: [{ ref: "MINE", staff: "mei", start: chi(16, "12:00") }] }], ["late_cancel", { ref: "MINE" }], ["find_times", { service: "haircut", from: "2027-01-15", to: "2027-01-15", moving: "MINE" }]];
    for (const [tool, args] of tries) expect(await as("leo", tool, args), tool).toMatchObject({ ok: false });
    expect(await why(ask("cancel", { ref: "MINE" }, "leo"))).toBe("not_found"); expect(await why(ask("cancel", { ref: "NOPE" }, "leo"))).toBe("not_found");
    expect(await recordsOf(d)).toEqual(before);
    expect(await as("nina", "get_booking", { ref: "MINE" })).toMatchObject({ ok: true });
  });
  it("a refused request leaves nothing open that would block the owner", async () => {
    await ask("cancel", { ref: "MINE" }, "leo");
    expect((await yes(await card("cancel", { ref: "MINE" }))).ok).toBe(true);
  });
  it("the assistant has no tool that writes, approves, or works as staff", async () => {
    const before = await recordsOf(d);
    for (const tool of ["staff_move", "staff_cancel", "record_patch_test", "take_time", "approve", "write_record"]) expect(await as("nina", tool, { ref: "MINE" }), tool).toMatchObject({ ok: false, refused: "access" });
    expect(await recordsOf(d)).toEqual(before);
    expect(bookingTools.filter((t) => t.kind === "change").every((t) => t.approver === (t.name.startsWith("late_") || t.peopleOnly ? "staff" : "customer"))).toBe(true);
  });
});

describe("moving and cancelling", () => {
  const to = (ref: string, staff = "mei", start = chi(16, "12:00")) => ({ moves: [{ ref, staff, start }] });
  beforeEach(() => book("B1", { staff: "dana", start: chi(16, "16:00") })); // two days ahead
  it("free until 24 hours before: the new time is held and the old one freed in one step", async () => {
    const id = await card("move", to("B1"));
    expect((await find("B1"))?.staff).toBe("dana");
    expect((await yes(id)).ok).toBe(true);
    expect(await find("B1")).toMatchObject({ staff: "mei", start: chi(16, "12:00"), version: 2 });
    expect(await why(ask("book", { ref: "B2", service: "haircut", staff: "dana", start: chi(16, "16:00") }, "leo"))).toBe("asked");
  });
  it("moving 15 minutes over its own time works", async () => {
    expect((await yes(await card("move", to("B1", "dana", chi(16, "16:15"))))).ok).toBe(true);
    expect((await recordsOf(d)).filter((r) => r.kind === "block" && r.value === "B1")).toHaveLength(3);
  });
  it("a move onto a taken time is not asked, and one taken meanwhile keeps the old booking", async () => {
    await book("B2", { staff: "mei", start: chi(16, "12:00") }, "haircut", "leo");
    expect(await why(ask("move", to("B1")))).toBe("taken");
    const id = await card("move", to("B1", "arjun", chi(16, "16:00")));
    await book("B3", { staff: "arjun", start: chi(16, "16:00") }, "haircut", "leo");
    expect((await yes(id)).ok).toBe(false); expect(await find("B1")).toMatchObject({ staff: "dana", start: chi(16, "16:00"), version: 1 });
  });
  it("cancel keeps the row and frees the time; a cancelled booking can't be moved", async () => {
    expect((await yes(await card("cancel", { ref: "B1" }))).ok).toBe(true);
    expect((await find("B1"))?.status).toBe("cancelled");
    expect(await why(ask("move", to("B1")))).toBe("not_found");
    await book("B2", { staff: "dana", start: chi(16, "16:00") }, "haircut", "leo");
  });
  const LATE = chi(16, "16:00") - 2 * HOUR; // inside 24 hours
  it("less than 24 hours before, the customer alone can't: it goes to staff", async () => {
    expect(await why(ask("move", to("B1"), "nina", LATE))).toBe("late"); expect(await why(ask("cancel", { ref: "B1" }, "nina", LATE))).toBe("late");
    const id = await card("late_move", to("B1", "arjun", chi(16, "16:00")), "nina", LATE);
    expect((await yes(id, "nina", LATE)).ok).toBe(false); expect((await find("B1"))?.staff).toBe("dana");
    expect(await why(ask("late_cancel", { ref: "B1" }, "nina", LATE))).toBe("already_waiting");
    expect((await answer(db, B, { desk: d, changeId: id, agree: true }, LATE)).ok).toBe(true); expect((await find("B1"))?.staff).toBe("arjun");
  });
  it("staff can decline: the booking stands", async () => {
    const id = await card("late_cancel", { ref: "B1" }, "nina", LATE);
    expect((await answer(db, B, { desk: d, changeId: id, agree: false }, LATE)).ok).toBe(true);
    expect([(await find("B1"))?.status, await state(id)]).toEqual(["booked", "rejected"]);
  });
  it("a late request nobody answers runs out when the appointment starts", async () => {
    const id = await card("late_cancel", { ref: "B1" }, "nina", LATE);
    expect((await answer(db, B, { desk: d, changeId: id, agree: true }, chi(16, "16:01"))).ok).toBe(false);
    expect([(await find("B1"))?.status, await state(id)]).toEqual(["booked", "expired"]);
  });
  it("a card made before the cut-off and confirmed after it is not written", async () => {
    const at = chi(16, "16:00") - 24 * HOUR - 5 * MIN, id = await card("cancel", { ref: "B1" }, "nina", at);
    expect(await yes(id, "nina", at + 10 * MIN)).toMatchObject({ ok: false, why: "late" }); expect((await find("B1"))?.status).toBe("booked");
  });
});

describe("patch test and color", () => {
  it("a color with no test on record needs one; one Confirm books both", async () => {
    expect(await why(ask("book", { ...COLOR, test: undefined }))).toBe("needs_test");
    const id = await card("book", COLOR);
    expect((await yes(id)).ok).toBe(true);
    expect(await find("COLOR1")).toMatchObject({ service: "full_color", needsResult: true });
    expect(await find("TEST1")).toMatchObject({ service: "patch_test", testFor: "COLOR1", result: null });
  });
  it("or neither: when the test's time goes, the color isn't booked", async () => {
    const id = await card("book", COLOR);
    await book("X1", { staff: COLOR.test.staff, start: COLOR.test.start }, "haircut", "leo"); // not COLOR.test itself: it carries the test's own reference
    expect((await yes(id)).ok).toBe(false); expect([await find("COLOR1"), await find("TEST1")]).toEqual([undefined, undefined]);
  });
  it("a test less than 48 hours before the color is refused", async () => expect(await why(ask("book", { ...COLOR, start: chi(17, "15:15") }))).toBe("test_apart"));
  it("cancelling the test cancels its color too, on one card", async () => {
    await yes(await card("book", COLOR));
    const id = await card("cancel", { ref: "TEST1" }, "nina", NOW);
    expect((await yes(id)).ok).toBe(true);
    expect([(await find("TEST1"))?.status, (await find("COLOR1"))?.status]).toEqual(["cancelled", "cancelled"]);
  });
  it("cancelling the color leaves the test", async () => {
    await yes(await card("book", COLOR)); await yes(await card("cancel", { ref: "COLOR1" }));
    expect([(await find("TEST1"))?.status, (await find("COLOR1"))?.status]).toEqual(["booked", "cancelled"]);
  });
  it("moving the test or the color keeps 48 hours between them; both can move on one card", async () => {
    await yes(await card("book", COLOR));
    expect(await why(ask("move", { moves: [{ ref: "TEST1", staff: "dana", start: chi(17, "16:30") }] }))).toBe("test_apart");
    expect(await why(ask("move", { moves: [{ ref: "COLOR1", staff: "dana", start: chi(16, "16:00") }] }))).toBe("test_apart");
    const both = { moves: [{ ref: "TEST1", staff: "mei", start: chi(17, "16:00") }, { ref: "COLOR1", staff: "mei", start: chi(20, "16:00") }] };
    expect((await yes(await card("move", both))).ok).toBe(true);
    expect([(await find("TEST1"))?.start, (await find("COLOR1"))?.start]).toEqual([chi(17, "16:00"), chi(20, "16:00")]);
  });
  it("staff record the result: clear lifts the mark, a reaction flags the color and no more colors are booked", async () => {
    await yes(await card("book", COLOR));
    expect((await byHand(db, B, { desk: d, tool: "record_patch_test", args: { ref: "TEST1", result: "clear" } }, NOW)).ok).toBe(true);
    expect(await find("COLOR1")).toMatchObject({ needsResult: false });
    expect((await byHand(db, B, { desk: d, tool: "record_patch_test", args: { ref: "TEST1", result: "reaction" } }, NOW)).ok).toBe(true);
    expect(await find("COLOR1")).toMatchObject({ status: "booked", flagged: true });
    expect(await why(ask("book", { ref: "COLOR2", service: "full_color", staff: "arjun", start: chi(22, "15:15") }))).toBe("reaction");
  });
});

describe("what staff do by hand", () => {
  beforeEach(() => book("B1", { staff: "dana", start: chi(16, "16:00") }));
  const hand = (tool: string, args: unknown, now = NOW) => byHand(db, B, { desk: d, tool, args }, now);
  it("move and cancel any booking, a ready-made one too, even late, each logged as staff", async () => {
    expect((await hand("staff_move", { moves: [{ ref: "B1", staff: "mei", start: chi(16, "14:45") }] }, chi(16, "14:00"))).ok).toBe(true);
    const ready = (await diaryOf(db, B, d, NOW)).find((x) => x.customer !== "nina" && x.status === "booked")!;
    expect((await hand("staff_cancel", { ref: ready.ref })).ok).toBe(true);
    expect((await find(ready.ref))?.status).toBe("cancelled");
    expect((await logOf(d)).filter((l) => l.who === "staff" && l.what === "change_done")).toHaveLength(2);
  });
  it("can't move onto a held time, and then says so", async () => {
    const ready = (await diaryOf(db, B, d, NOW)).find((x) => x.staff === "dana" && x.start === chi(15, "13:00"))!;
    expect(await hand("staff_move", { moves: [{ ref: ready.ref, staff: "dana", start: chi(16, "16:00") }] })).toMatchObject({ ok: false, why: "taken" });
  });
  it("letting another customer take a time puts the card that wanted it out of date", async () => {
    const id = await card("book", { ref: "B2", service: "haircut", ...FRI3 });
    expect((await hand("take_time", { ref: "W1", service: "haircut", ...FRI3 })).ok).toBe(true);
    expect(await state(id)).toBe("out_of_date"); expect((await yes(id)).ok).toBe(false);
  });
  it("can't be done by a customer or written straight to the database", async () => {
    expect((await confirm(db, B, { desk: d, changeId: "made-up", customer: "nina" }, NOW)).ok).toBe(false);
    expect(await raw("UPDATE records SET value = 'cancelled' WHERE desk = ? AND kind = 'booking' AND field = 'status'", d)).toBe(false);
  });
});

// What the fresh review of 2026-12-23 reproduced, one test each.
describe("one patch test, two colors", () => {
  const SECOND = { ref: "COLOR2", service: "full_color", staff: "dana", start: chi(22, "16:00") };
  const hand = (result: string) => byHand(db, B, { desk: d, tool: "record_patch_test", args: { ref: "TEST1", result } }, NOW);
  beforeEach(async () => { await yes(await card("book", COLOR)); await yes(await card("book", SECOND)); });
  const marks = async () => [await find("COLOR1"), await find("COLOR2")].map((x) => [x?.status, x?.needsResult, x?.flagged]);
  it("both wait for its result; clear lifts both, a reaction flags both, and a correction unflags", async () => {
    expect(await marks()).toEqual([["booked", true, false], ["booked", true, false]]);
    await hand("clear"); expect(await marks()).toEqual([["booked", false, false], ["booked", false, false]]);
    await hand("reaction"); expect(await marks()).toEqual([["booked", false, true], ["booked", false, true]]);
    await hand("clear"); expect(await marks()).toEqual([["booked", false, false], ["booked", false, false]]);
  });
  it("cancelling it cancels both, and it can't move past either", async () => {
    expect(await why(ask("move", { moves: [{ ref: "TEST1", staff: "mei", start: chi(19, "16:00") }] }))).toBe("test_apart"); // onto the first color's day
    expect((await yes(await card("cancel", { ref: "TEST1" }))).ok).toBe(true);
    expect((await marks()).map((m) => m[0])).toEqual(["cancelled", "cancelled"]);
  });
  it("a cancel card for the test made before a second color relied on it is not written", async () => {
    await yes(await card("cancel", { ref: "COLOR2" }));
    const id = await card("cancel", { ref: "TEST1" });
    await yes(await card("book", { ...SECOND, ref: "COLOR3" }));
    expect((await yes(id)).ok).toBe(false); expect((await find("TEST1"))?.status).toBe("booked");
  });
});

describe("after the review", () => {
  it("a card turned down and left for a while doesn't lock the booking", async () => {
    await book("B1");
    const id = await card("move", { moves: [{ ref: "B1", staff: "mei", start: chi(16, "12:00") }] });
    await chooseAnother(db, B, { desk: d, changeId: id, customer: "nina" }, NOW);
    expect((await yes(await card("cancel", { ref: "B1" }, "nina", NOW + 11 * MIN), "nina", NOW + 11 * MIN)).ok).toBe(true);
  });
  it("at the tool limit the chat is left for a person, and a new one can start", async () => {
    const first = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    await chooseAnother(db, B, { desk: d, changeId: first, customer: "nina" }, NOW);
    const answers = new Set<string>();
    for (let i = 0; i < 13; i++) answers.add(await why(ask("book", { ref: "B1", service: "haircut", staff: "dana", start: chi(18, "15:30") })));
    expect(answers).toContain("limit"); expect((await tasksOf(db, d)).some((t) => t.state === "left")).toBe(true);
    await book("B1");
  });
  it("the card for a color names the patch test it also books", async () => {
    const id = await card("book", COLOR), say = (await changesOf(db, d)).find((c) => c.id === id)!.shown.say;
    expect(say).toContain("Patch test"); expect(say).toContain("Full color");
  });
  it("nonsense values are refused, never thrown", async () => {
    expect(await why(ask("book", { ref: "B1", service: "haircut", staff: "dana", start: 9e15 }))).not.toBe("asked");
    const task = (await openTask(db, { desk: d, about: "look", scope: "nina", startedBy: "page", source: "live" }, NOW))!;
    const find = (from: string, to: string) => callTool(gateFor(db, B, NOW, 0.25), { desk: d, taskId: task.id, tool: "find_times", args: { service: "haircut", from, to }, caller: { kind: "agent", id: "assistant", label: "Assistant" } }, NOW);
    expect((await find("friday", "saturday")).ok).toBe(false); expect((await find("2027-01-32", "2027-02-01")).ok).toBe(false);
    const years = await find("2027-01-01", "2029-01-01"); expect(years.ok).toBe(true); expect(years.text.length).toBeLessThan(20_000);
  });
  it("another customer's cancellation doesn't put a waiting color card out of date", async () => {
    await book("L1", { staff: "arjun", start: chi(16, "16:00") }, "haircut", "leo");
    const id = await card("book", COLOR);
    await yes(await card("cancel", { ref: "L1" }, "leo"), "leo");
    expect((await yes(id)).ok).toBe(true);
  });
  it("a press costs the same number of database queries however much has happened", async () => {
    const cost = async (ref: string, start: number) => {
      const id = await card("book", { ref, service: "haircut", staff: "dana", start }), m = metered(db);
      expect((await confirm(m.db, B, { desk: d, changeId: id, customer: "nina" }, NOW)).ok).toBe(true);
      return m.queries();
    };
    await cost("B0", chi(19, "16:00"));
    const second = await cost("B1", chi(22, "16:00"));
    for (let i = 2; i < 10; i++) await cost(`B${i}`, chi(19 + (i % 2) * 3, "16:00") + Math.floor(i / 2) * 7 * 24 * HOUR);
    const eleventh = await cost("LAST", FRI3.start);
    expect(eleventh).toBe(second); expect(eleventh).toBeLessThan(30);
  });
  it("a late move staff agree to is written even when the new time is by then under 2 hours away", async () => {
    await book("B1", { staff: "dana", start: chi(16, "16:00") });
    const late = chi(16, "14:00"), id = await card("late_move", { moves: [{ ref: "B1", staff: "arjun", start: chi(16, "16:00") }] }, "nina", late);
    expect(await answer(db, B, { desk: d, changeId: id, agree: true }, late + 15 * MIN)).toMatchObject({ ok: true });
  });
  it("a new wish that is refused leaves the card before it standing", async () => {
    const id = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    expect(await why(ask("book", { ref: "B1", service: "haircut", staff: "dana", start: chi(18, "15:30") }))).toBe("closed");
    expect((await yes(id)).ok).toBe(true);
  });
  it("another customer can be given a time that is under 2 hours away", async () => expect((await byHand(db, B, { desk: d, tool: "take_time", args: { ref: "W1", service: "haircut", staff: "dana", start: chi(14, "15:30") } }, NOW)).ok).toBe(true));
  it("a result can't be recorded before the test, unless the business says so", async () => {
    await yes(await card("book", COLOR));
    const strict = { ...B, rules: { ...B.rules, patchTest: { ...B.rules.patchTest!, recordEarly: false } } };
    const press = (now: number) => byHand(db, strict, { desk: d, tool: "record_patch_test", args: { ref: "TEST1", result: "clear" } }, now);
    expect(await press(NOW)).toMatchObject({ ok: false, why: "not_yet" }); expect((await press(chi(15, "15:45"))).ok).toBe(true);
  });
});

// What the reviewer's second pass reproduced.
describe("after the re-check", () => {
  const hand = (tool: string, args: unknown, now = NOW) => byHand(db, B, { desk: d, tool, args }, now);
  const cutOff = () => db.prepare("UPDATE tasks SET state = 'working' WHERE desk = ? AND state = 'waiting'").bind(d).run(); // as if the request died after making its card
  it("cancelling a test that already came back clear leaves its color", async () => {
    await yes(await card("book", COLOR)); await hand("record_patch_test", { ref: "TEST1", result: "clear" });
    expect((await hand("staff_cancel", { ref: "TEST1" })).ok).toBe(true);
    expect((await find("COLOR1"))?.status).toBe("booked");
  });
  it("two walk-ins are two people", async () => {
    expect((await hand("take_time", { ref: "W1", service: "patch_test", staff: "dana", start: chi(15, "15:30") })).ok).toBe(true);
    expect((await hand("take_time", { ref: "W2", service: "full_color", staff: "dana", start: chi(19, "16:00") })).ok).toBe(true);
    await hand("record_patch_test", { ref: "W1", result: "reaction" });
    expect((await find("W2"))?.flagged).toBe(false);
    await hand("staff_cancel", { ref: "W1" });
    expect((await find("W2"))?.status).toBe("booked");
  });
  it("a color whose time has passed can't be moved past a reaction", async () => {
    await yes(await card("book", COLOR));
    const later = chi(19, "16:30");
    await hand("record_patch_test", { ref: "TEST1", result: "reaction" }, later);
    expect(await hand("staff_move", { moves: [{ ref: "COLOR1", staff: "dana", start: chi(22, "16:00") }] }, later)).toMatchObject({ ok: false, why: "reaction" });
  });
  it("a sixth wish is refused and the fifth card can still be confirmed", async () => {
    let last = "";
    for (let i = 0; i < 5; i++) last = await card("book", { ref: "B1", service: "haircut", staff: "dana", start: chi(15, "15:45") - i * 15 * MIN });  // five free times in a row
    expect(await why(ask("book", { ref: "B1", service: "haircut", staff: "dana", start: chi(15, "12:00") }))).toBe("limit");
    expect((await yes(last)).ok).toBe(true);
  });
  it("a request that died half way leaves a card that still works, and doesn't lock the reference", async () => {
    const first = await card("book", { ref: "B1", service: "haircut", ...FRI3 });
    await cutOff();
    expect((await yes(first)).ok).toBe(true);
    await card("book", { ref: "B2", service: "haircut", staff: "dana", start: chi(15, "12:00") });
    await cutOff();
    expect((await yes(await card("book", { ref: "B2", service: "haircut", staff: "mei", start: chi(16, "12:00") }))).ok).toBe(true);
  });
});
