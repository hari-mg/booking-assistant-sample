// The booking rules (SPEC 4.2). Plain functions on plain values: no database, no model, no clock of their own.
import type { Business, Service, Staff, Weekday } from "./business.ts";
import { addDays, addMonths, toLocal, toUtc } from "./time.ts";

export interface Slot { staff: string; start: number } // UTC seconds
export interface Wish extends Slot { service: string }
/** Why a time can't be booked. The words the customer sees are in the language files. */
export type Why = "unknown_service" | "unknown_staff" | "not_by_them" | "off_grid" | "closed" | "day_off" | "outside_hours" | "on_break" | "too_soon" | "too_far";

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const held = (b: Business, s: Service) => Math.ceil((s.minutes + s.cleanUp) / b.rules.gridMinutes); // blocks

/** The 15-minute blocks a booking holds, clean-up time included. */
export function blocksOf(b: Business, w: Wish): string[] {
  const s = b.services.find((x) => x.id === w.service);
  if (!s) return [];
  return Array.from({ length: held(b, s) }, (_, i) => `${w.staff}:${w.start + i * b.rules.gridMinutes * 60}`);
}

/** Null when the rules allow it. Says nothing about whether someone else holds it. */
export function whyNot(b: Business, w: Wish, now: number, byStaff = false): Why | null {
  const service = b.services.find((x) => x.id === w.service), staff: Staff | undefined = b.staff.find((x) => x.id === w.staff);
  if (!service) return "unknown_service";
  if (!staff) return "unknown_staff";
  if (!service.staff.includes(staff.id)) return "not_by_them";
  const local = toLocal(b.zone, w.start), from = minutes(local.time), to = from + service.minutes + service.cleanUp;
  // The second of a time that comes twice is never offered, so it is off the grid too.
  if (from % b.rules.gridMinutes !== 0 || toUtc(b.zone, local.date, local.time) !== w.start) return "off_grid";
  const open = b.hours[local.weekday as Weekday];
  if (!open) return "closed";
  const shift = staff.hours[local.weekday as Weekday];
  if (!shift || staff.daysOff?.includes(local.date)) return "day_off";
  if (from < Math.max(minutes(open[0]), minutes(shift[0])) || to > Math.min(minutes(open[1]), minutes(shift[1]))) return "outside_hours";
  if (staff.breaks?.[local.weekday as Weekday]?.some(([a, z]) => from < minutes(z) && to > minutes(a))) return "on_break";
  if (byStaff) return null; // staff moving by hand are not held to the notice rules, only to hours and who is free
  if (w.start < now + b.rules.noticeHours * 3600) return "too_soon";
  if (local.date > addDays(toLocal(b.zone, now).date, b.rules.aheadDays)) return "too_far";
  return null;
}

export interface Search {
  service: string; staff?: string;
  from: string; to: string;             // days, both included
  earliest?: string; latest?: string;   // the start time, both included
  own?: string;                         // when moving a booking, its reference: its own blocks count as free
  ok?: (start: number) => boolean;      // one more condition, such as 48 hours after a patch test
}
/** Every free time, in order of time and then of the business's staff list. `holder` says who has a block: "free", or a booking's reference. */
export const freeTimes = (b: Business, s: Search, holder: (block: string) => string, now: number): Slot[] => [...eachFreeTime(b, s, holder, now)];
/** The same, one at a time, so that whoever only needs the first doesn't pay for the rest: the free plan allows a request 10 ms of computing. */
export function* eachFreeTime(b: Business, s: Search, holder: (block: string) => string, now: number): Generator<Slot> {
  const service = b.services.find((x) => x.id === s.service);
  if (!service) return;
  const people = b.staff.filter((p) => service.staff.includes(p.id) && (!s.staff || p.id === s.staff));
  const today = toLocal(b.zone, now).date, last = addDays(today, b.rules.aheadDays); // nothing outside these can be booked, however wide the ask
  for (let date = s.from > today ? s.from : today; date <= s.to && date <= last; date = addDays(date, 1)) {
    const open = b.hours[new Date(`${date}T00:00:00Z`).getUTCDay() as Weekday];
    if (!open) continue;
    for (let m = minutes(open[0]); m < minutes(open[1]); m += b.rules.gridMinutes) {
      const time = clock(m);
      if ((s.earliest && time < s.earliest) || (s.latest && time > s.latest)) continue;
      const start = toUtc(b.zone, date, time);
      if (start === null || (s.ok && !s.ok(start))) continue;
      for (const p of people) {
        const wish = { service: s.service, staff: p.id, start };
        if (whyNot(b, wish, now) === null && blocksOf(b, wish).every((k) => [ "free", s.own ].includes(holder(k)))) yield { staff: p.id, start };
      }
    }
  }
}

/** Who may agree to move or cancel these appointments together: the customer alone, staff on request, or staff only once one has started. */
export function whoDecides(b: Business, starts: number[], now: number): "customer" | "staff" | "staff_only" {
  if (starts.some((s) => s <= now)) return "staff_only";
  return starts.some((s) => s - now < b.rules.freeChangeHours * 3600) ? "staff" : "customer";
}

export interface PatchTest { start: number; result: "clear" | "reaction" | null }
/** True when the color starts at least 48 hours after the test ends. */
export function keepsApart(b: Business, testStart: number, colorStart: number): boolean {
  const rule = b.rules.patchTest;
  if (!rule) return true;
  const minutesOfTest = b.services.find((s) => s.id === rule.service)!.minutes;
  return colorStart - (testStart + minutesOfTest * 60) >= rule.hoursBefore * 3600;
}
/** What a color at this time still needs: nothing, the result of a test already booked, a test, or a person (a reaction is on record). */
export function patchTestNeed(b: Business, tests: PatchTest[], colorStart: number): "nothing" | "result" | "test" | "person" {
  const rule = b.rules.patchTest;
  if (!rule) return "nothing";
  if (tests.some((t) => t.result === "reaction")) return "person";
  const day = toLocal(b.zone, colorStart).date;
  const inTime = tests.filter((t) => keepsApart(b, t.start, colorStart) && day <= addMonths(toLocal(b.zone, t.start).date, rule.monthsValid));
  if (inTime.some((t) => t.result === "clear")) return "nothing";
  return inTime.some((t) => t.result === null) ? "result" : "test";
}
