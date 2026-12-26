// The booking tools (SPEC 4.3). A change tool only says what would be written; a person's press writes it, and the rules run again then.
// Every value a card relied on is read through `tracked`, so the database refuses the card if any of them moved.
import * as z from "zod";
import { tracked, type Records } from "../ports/records.ts";
import type { Approver, Prepared, Write } from "../shared/approvals.ts";
import type { Tool } from "../shared/tools.ts";
import { bookingFrom, type Booking, type Ctx } from "./diary.ts";
import { blocksOf, freeTimes, keepsApart, patchTestNeed, whoDecides, whyNot, type PatchTest } from "./rules.ts";
import { realDate, toLocal } from "./time.ts";

/** One card being made: what it reads, it checks; what it writes, it remembers. */
function card(c: Ctx) {
  const t = tracked(c.records), writes: Write[] = [];
  return {
    t,
    write(kind: string, rec: string, field: string, after: string) {
      const before = t.value(kind, rec, field);
      if (before !== after) writes.push({ kind, rec, field, before, after });
    },
    done(record: string, say: string): { ok: true } & Prepared {
      return { ok: true, writes, checks: t.checks(), shown: { say, record, fieldName: "", before: "", after: "", why: "", quote: "", evidence: [], notices: [] } };
    },
  };
}
type Card = ReturnType<typeof card>;
const no = (reason: string) => ({ ok: false as const, reason });

/** Null when the person is free then, or only this booking holds the time. */
function slot(c: Ctx, k: Card, service: string, staff: string, start: number, own?: string, byStaff = false): string | null {
  const why = whyNot(c.business, { service, staff, start }, c.now, byStaff);
  if (why) return why;
  return blocksOf(c.business, { service, staff, start }).every((b) => ["free", own].includes(k.t.value("block", b, "holder") ?? "free")) ? null : "taken";
}
const when = (c: Ctx, b: { service: string; staff: string; start: number }) => {
  const l = toLocal(c.business.zone, b.start), s = c.business.services.find((x) => x.id === b.service), p = c.business.staff.find((x) => x.id === b.staff);
  return `${s?.name ?? b.service} with ${p?.name ?? b.staff}, ${l.date} ${l.time}`;
};
const testService = (c: Ctx) => c.business.rules.patchTest?.service;
const isColor = (c: Ctx, service: string) => !!c.business.services.find((s) => s.id === service)?.needsPatchTest;
/** This customer's bookings of one kind. Picked with the plain reader and only then read through the card's: another customer's change must not undo a card. */
const theirs = (c: Ctx, reader: Records, customer: string, wanted: (service: string) => boolean): Booking[] =>
  c.refs.filter((r) => c.records.value("booking", r, "customer") === customer && wanted(c.records.value("booking", r, "service") ?? "")).map((r) => bookingFrom(reader, r)!);
/** Patch tests, the cancelled ones with a result too: a reaction stays on record. */
const testsOf = (c: Ctx, reader: Records, customer: string) => theirs(c, reader, customer, (s) => s === testService(c)).filter((b) => b.status === "booked" || b.result !== null);
const colorsOf = (c: Ctx, reader: Records, customer: string) => theirs(c, reader, customer, (s) => isColor(c, s)).filter((b) => b.status === "booked" && b.start > c.now);
const asTests = (tests: Booking[]): PatchTest[] => tests.map((t) => ({ start: t.start, result: t.result }));
/** Sets or lifts a color's two marks from all of the customer's tests. */
function mark(c: Ctx, k: Card, color: { ref: string; start: number }, tests: Booking[]) {
  const need = patchTestNeed(c.business, asTests(tests), color.start);
  for (const [field, wanted] of [["needsResult", need === "result" || need === "test"], ["flagged", need === "person"]] as const)
    if ((k.t.value("booking", color.ref, field) === "yes") !== wanted) k.write("booking", color.ref, field, wanted ? "yes" : "no");
}
/** Every change to a customer's tests or colors counts up one number, so of two such cards the database writes only the first. */
function touch(k: Card, customer: string) {
  k.write("customer", customer, "patch", String(Number(k.t.value("customer", customer, "patch") ?? 0) + 1));
}
const mine = (c: Ctx, ref: string) => (c.records.value("booking", ref, "customer") === c.customer ? null : "not_found");

/** Writes a booking's fields and takes its time. */
function add(c: Ctx, k: Card, b: { ref: string; service: string; staff: string; start: number; customer: string }) {
  for (const [field, value] of [["status", "booked"], ["service", b.service], ["staff", b.staff], ["start", String(b.start)], ["customer", b.customer], ["version", "1"]] as const) k.write("booking", b.ref, field, value);
  for (const x of blocksOf(c.business, b)) k.write("block", x, "holder", b.ref);
}

const at = { staff: z.string().min(1).max(40), start: z.number().int().min(0).max(4_102_444_800) }; // up to the year 2100: a wilder number would throw, not be refused
const ref = z.string().regex(/^[A-Z0-9-]{2,16}$/);
const BOOK = z.object({ ref, service: z.string().max(40), ...at, test: z.object({ ref, ...at }).optional() });
const MOVE = z.object({ moves: z.array(z.object({ ref, ...at })).min(1).max(2) });
const CANCEL = z.object({ ref });

function book(c: Ctx, a: z.infer<typeof BOOK>) {
  const k = card(c), service = c.business.services.find((s) => s.id === a.service);
  if (k.t.value("booking", a.ref, "status") !== null || a.test?.ref === a.ref) return no("ref_used");
  const why = slot(c, k, a.service, a.staff, a.start);
  if (why) return no(why);
  const wanted = { ref: a.ref, service: a.service, staff: a.staff, start: a.start, customer: c.customer };
  let waits = false, test: { ref: string; service: string; staff: string; start: number } | null = null;
  if (service!.needsPatchTest) {
    const tests = testsOf(c, k.t, c.customer), need = patchTestNeed(c.business, asTests(tests), a.start);
    if (need === "person") return no("reaction");
    if (need === "test") {
      if (!a.test) return no("needs_test");
      const rule = testService(c)!;
      if (k.t.value("booking", a.test.ref, "status") !== null) return no("ref_used");
      const testWhy = slot(c, k, rule, a.test.staff, a.test.start);
      if (testWhy) return no(testWhy);
      if (!keepsApart(c.business, a.test.start, a.start)) return no("test_apart");
      test = { ...a.test, service: rule };
      add(c, k, { ...test, customer: c.customer });
      k.write("booking", a.test.ref, "testFor", a.ref);
    } else if (a.test) return no("no_test_needed");
    touch(k, c.customer);
    waits = need !== "nothing";
  } else if (a.test) return no("no_test_needed");
  add(c, k, wanted);
  if (waits) k.write("booking", a.ref, "needsResult", "yes");
  return k.done(a.ref, `Book ${(test ? [test, wanted] : [wanted]).map((b) => when(c, b)).join(" and ")}`); // the card names everything it books
}

type Way = "customer" | "late" | "staff";
/** Who may act on these: the customer alone until 24 hours before, staff on request after that, and staff's own hand at any time. */
function allowed(c: Ctx, way: Way, starts: number[]): string | null {
  if (way === "staff") return null;
  const who = whoDecides(c.business, starts, c.now);
  if (who === "staff_only") return "started";
  if (way === "customer") return who === "staff" ? "late" : null;
  return who === "customer" ? "not_late" : null;
}

function move(c: Ctx, a: z.infer<typeof MOVE>, way: Way) {
  const k = card(c);
  if (new Set(a.moves.map((m) => m.ref)).size !== a.moves.length) return no("ref_used");
  const now = a.moves.map((m) => bookingFrom(k.t, m.ref));
  if (now.some((b) => b?.status !== "booked")) return no("not_found");
  const old = now as Booking[];
  if (old.some((b) => b.customer !== old[0]!.customer)) return no("not_found"); // a change belongs to one customer, and goes with them when they leave
  const late = allowed(c, way, old.map((b) => b.start));
  if (late) return no(late);
  const next = old.map((b, i) => ({ ...b, staff: a.moves[i]!.staff, start: a.moves[i]!.start }));
  // Staff moving by hand, or agreeing to a late request, are not held to the notice rule: the customer asked in time for staff to decide.
  const byStaff = way === "staff" || (way === "late" && !!c.deciding);
  for (const b of next) {
    if (way === "late" && b.start <= c.now) return no("too_soon");
    const why = slot(c, k, b.service, b.staff, b.start, b.ref, byStaff);
    if (why) return no(why);
  }
  const taken = next.map((b) => blocksOf(c.business, b));
  if (taken.length === 2 && taken[0]!.some((x) => taken[1]!.includes(x))) return no("taken");

  // A color and its test stay at least 48 hours apart, whichever of the two moved.
  const after = (r: string) => next.find((b) => b.ref === r) ?? bookingFrom(k.t, r)!;
  for (const customer of new Set(next.filter((b) => b.service === testService(c) || isColor(c, b.service)).map((b) => b.customer))) {
    const tests = testsOf(c, k.t, customer).map((t) => after(t.ref));
    if (!tests.length) continue; // a ready-made color, tested before the demo's diary starts
    const testMoved = next.some((b) => b.customer === customer && b.service === testService(c));
    // A moved color is judged by its new time, even when its old one has passed.
    const colors = new Set([...colorsOf(c, k.t, customer), ...next.filter((b) => b.customer === customer && isColor(c, b.service))].map((b) => b.ref));
    for (const color of [...colors].map(after)) {
      if (!testMoved && !next.some((b) => b.ref === color.ref)) continue;
      const need = patchTestNeed(c.business, asTests(tests), color.start);
      if (need === "person") return no("reaction");
      if (need === "test") return no("test_apart");
      mark(c, k, color, tests);
    }
    touch(k, customer);
  }

  // Where each block ends up, worked out first: freeing and taking the same block again must leave it taken.
  const holder = new Map<string, string>();
  for (const b of old) for (const x of blocksOf(c.business, b)) holder.set(x, "free");
  next.forEach((b, i) => taken[i]!.forEach((x) => holder.set(x, b.ref)));
  for (const [x, v] of holder) k.write("block", x, "holder", v);
  for (const b of next) {
    k.write("booking", b.ref, "staff", b.staff);
    k.write("booking", b.ref, "start", String(b.start));
    k.write("booking", b.ref, "version", String(b.version + 1));
  }
  return k.done(next[0]!.ref, `Move to ${next.map((b) => when(c, b)).join(" and ")}`);
}

function cancel(c: Ctx, a: z.infer<typeof CANCEL>, way: Way) {
  const k = card(c), first = bookingFrom(k.t, a.ref);
  if (first?.status !== "booked") return no("not_found");
  const group = [first];
  // Cancelling a patch test cancels every color it was covering that no other test covers.
  if (first.service === testService(c)) {
    const tests = testsOf(c, k.t, first.customer), others = asTests(tests.filter((t) => t.ref !== first.ref || t.result !== null)); // a result on record counts, cancelled or not
    for (const color of colorsOf(c, k.t, first.customer))
      if (patchTestNeed(c.business, others, color.start) === "test" && patchTestNeed(c.business, asTests(tests), color.start) !== "test") group.push(color);
  }
  const late = allowed(c, way, group.map((b) => b.start));
  if (late) return no(late);
  for (const b of group) {
    k.write("booking", b.ref, "status", "cancelled");
    k.write("booking", b.ref, "version", String(b.version + 1));
    for (const x of blocksOf(c.business, b)) k.write("block", x, "holder", "free");
  }
  if (first.service === testService(c)) touch(k, first.customer);
  return k.done(a.ref, `Cancel ${group.map((b) => when(c, b)).join(" and ")}`);
}

const RESULT = z.object({ ref, result: z.enum(["clear", "reaction"]) });
function record(c: Ctx, a: z.infer<typeof RESULT>) {
  const k = card(c), test = bookingFrom(k.t, a.ref);
  if (test?.status !== "booked" || test.service !== testService(c)) return no("not_found");
  const rule = c.business.rules.patchTest!, minutes = c.business.services.find((s) => s.id === rule.service)!.minutes;
  if (!rule.recordEarly && c.now < test.start + minutes * 60) return no("not_yet");
  k.write("booking", a.ref, "result", a.result);
  // Every color of this customer is worked out again, so a corrected result also lifts what the wrong one set.
  const tests = testsOf(c, k.t, test.customer).map((t) => (t.ref === a.ref ? { ...t, result: a.result } : t));
  for (const color of colorsOf(c, k.t, test.customer)) mark(c, k, color, tests);
  touch(k, test.customer);
  return k.done(a.ref, `Record patch test: ${a.result}`);
}

const TAKE = z.object({ ref, service: z.string().max(40), ...at });
function take(c: Ctx, a: z.infer<typeof TAKE>) {
  const k = card(c);
  if (k.t.value("booking", a.ref, "status") !== null) return no("ref_used");
  if (a.start <= c.now) return no("too_soon");
  const why = slot(c, k, a.service, a.staff, a.start, undefined, true); // staff may give away a time that is less than the notice away
  if (why) return no(why);
  add(c, k, { ...a, customer: `walk-in-${a.ref}` }); // each one a different person
  return k.done(a.ref, `Another customer takes ${when(c, a)}`);
}

const day = z.string().refine(realDate, "not a date");
const FIND = z.object({ service: z.string().max(40), staff: z.string().max(40).optional(), from: day, to: day, earliest: z.string().optional(), latest: z.string().optional(), moving: ref.optional() });
const change = <A extends z.ZodObject>(name: string, title: string, approver: Approver, input: A, prepare: (c: Ctx, a: z.infer<A>) => ReturnType<typeof book>, more: Partial<Tool<Ctx>> = {}): Tool<Ctx> =>
  ({ name, title, kind: "change", approver, description: title, input, prepare: prepare as Tool<Ctx>["prepare"], ...more });
const own = (refsOf: (a: never) => string[]) => ({ inScope: (c: Ctx, a: never) => refsOf(a).map((r) => mine(c, r)).find((x) => x) ?? null });
const movedRefs = (a: z.infer<typeof MOVE>) => a.moves.map((m) => m.ref);
const theRef = (a: z.infer<typeof CANCEL>) => [a.ref];

export const bookingTools: Tool<Ctx>[] = [
  {
    name: "find_times", title: "Find free times", kind: "read", description: "Free times for a service on some days.", input: FIND,
    inScope: (c, a: z.infer<typeof FIND>) => (a.moving ? mine(c, a.moving) : null),
    read: (c, a: z.infer<typeof FIND>) => ({ did: `Looked for free times for ${a.service}`, data: freeTimes(c.business, { ...a, own: a.moving }, (x) => c.records.value("block", x, "holder") ?? "free", c.now).slice(0, 200) }), // the earliest 200
  },
  { name: "get_booking", title: "Read one booking", kind: "read", description: "One booking of this customer.", input: CANCEL, ...own(theRef), read: (c, a: z.infer<typeof CANCEL>) => ({ did: "Read a booking", record: a.ref, data: bookingFrom(c.records, a.ref) }) },
  { name: "call_person", title: "Call a person", kind: "call_person", description: "Asks for staff to join. Changes nothing.", input: z.object({ reason: z.string().max(200) }), read: (_c, a: { reason: string }) => ({ did: `Asked for a person: ${a.reason}`, data: { called: true } }) },
  change("book", "Book an appointment", "customer", BOOK, book),
  change("move", "Move an appointment", "customer", MOVE, (c, a) => move(c, a, "customer"), own(movedRefs)),
  change("cancel", "Cancel an appointment", "customer", CANCEL, (c, a) => cancel(c, a, "customer"), own(theRef)),
  change("late_move", "Ask staff to move a late appointment", "staff", MOVE, (c, a) => move(c, a, "late"), own(movedRefs)),
  change("late_cancel", "Ask staff to cancel a late appointment", "staff", CANCEL, (c, a) => cancel(c, a, "late"), own(theRef)),
  change("staff_move", "Move by hand", "staff", MOVE, (c, a) => move(c, a, "staff"), { peopleOnly: true }),
  change("staff_cancel", "Cancel by hand", "staff", CANCEL, (c, a) => cancel(c, a, "staff"), { peopleOnly: true }),
  change("record_patch_test", "Record a patch test result", "staff", RESULT, record, { peopleOnly: true }),
  change("take_time", "Let another customer take this time", "staff", TAKE, take, { peopleOnly: true }),
];
