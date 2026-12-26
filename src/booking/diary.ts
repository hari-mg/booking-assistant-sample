// The diary as the tools see it: ready-made appointments that ship with the code, with this desk's approved changes on top (SPEC 4.3).
import { openRecords, recordsQuery } from "../adapters/d1-records.ts";
import type { ChangedRecord, Records } from "../ports/records.ts";
import { blocksOf } from "./rules.ts";
import { addDays, toLocal, toUtc } from "./time.ts";
import type { Business } from "./business.ts";

export interface Booking {
  ref: string; service: string; staff: string; start: number; status: "booked" | "cancelled"; customer: string; version: number;
  needsResult: boolean;   // a color waiting for its patch test
  flagged: boolean;       // a color after a reaction: for staff to cancel
  result: "clear" | "reaction" | null; // a patch test's result
  testFor: string | null; // a patch test's color
}
export interface Ctx { business: Business; records: Records; refs: string[]; customer: string; now: number; deciding?: boolean } // deciding: the rules are running again at a press

/** Ready-made appointments get their dates from the day the desk was first opened, so they can't slide onto a visitor's booking. */
export function readyMade(b: Business, openedAt: number): { shipped: Records["shipped"]; refs: string[] } {
  const fields = new Map<string, Record<string, string>>(), held = new Map<string, string>(), refs: string[] = [];
  const first = toLocal(b.zone, openedAt).date, people = b.staff.slice(0, 3).map((s) => s.id);
  for (let day = 1; day <= 14; day++) {
    const date = addDays(first, day);
    if (!b.hours[new Date(`${date}T00:00:00Z`).getUTCDay() as 0]) continue;
    (b.readyMade ?? []).forEach(([staff, at, service, name], i) => {
      const who = people[(people.indexOf(staff) + day - 1) % people.length] ?? staff;
      const start = toUtc(b.zone, date, at);
      if (start === null) return;
      const ref = `R${day}-${i}`;
      refs.push(ref);
      fields.set(ref, { status: "booked", service, staff: who, start: String(start), customer: `other-${name}`, version: "1" });
      for (const k of blocksOf(b, { service, staff: who, start })) held.set(k, ref);
    });
  }
  return { refs, shipped: (kind, rec, field) => (kind === "booking" ? fields.get(rec)?.[field] ?? null : kind === "block" && field === "holder" ? held.get(rec) ?? "free" : null) };
}

/** One booking, read through whichever reader is given: the plain one to look, the tracked one to rely on it. */
export function bookingFrom(records: Records, ref: string): Booking | null {
  const v = (field: string) => records.value("booking", ref, field);
  const status = v("status") as Booking["status"] | null;
  if (status === null) return null;
  return {
    ref, status, service: v("service")!, staff: v("staff")!, start: Number(v("start")), customer: v("customer")!, version: Number(v("version")),
    needsResult: v("needsResult") === "yes", flagged: v("flagged") === "yes", result: v("result") as Booking["result"], testFor: v("testFor"),
  };
}

export async function contextOf(db: D1Database, b: Business, desk: string, customer: string, now: number): Promise<Ctx> {
  // Together, because a press reads the diary several times and a batch counts as one query.
  const [desks, changed] = await db.batch([db.prepare("SELECT created_at FROM desks WHERE id = ?").bind(desk), recordsQuery(db, desk)]);
  const d = desks!.results[0] as { created_at: number } | undefined;
  if (!d) throw new Error("no such desk");
  const ready = readyMade(b, d.created_at), rows = changed!.results as ChangedRecord[], plain = openRecords(rows, ready.shipped);
  // A time its ready-made appointment has left is free, also once whoever took it since has had their data deleted and no row says so.
  const moved = new Set(rows.filter((r) => r.kind === "booking").map((r) => r.rec));
  const records = openRecords(rows, (kind, rec, field) => {
    const shipped = ready.shipped(kind, rec, field);
    if (kind !== "block" || shipped === null || !moved.has(shipped)) return shipped;
    const at = bookingFrom(plain, shipped)!;
    return at.status === "booked" && blocksOf(b, at).includes(rec) ? shipped : "free";
  });
  const refs = [...new Set([...ready.refs, ...records.changed().filter((r) => r.kind === "booking").map((r) => r.rec)])];
  return { business: b, records, refs, customer, now };
}
export async function diaryOf(db: D1Database, b: Business, desk: string, now: number): Promise<Booking[]> {
  const c = await contextOf(db, b, desk, "", now);
  return c.refs.map((r) => bookingFrom(c.records, r)).filter((x) => x !== null).sort((a, z) => a.start - z.start);
}
