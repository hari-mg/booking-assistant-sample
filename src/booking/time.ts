// Hours are kept as the business's local time and bookings as UTC seconds (SPEC 4.2). "Today" is always the business's today.
import type { Weekday } from "./business.ts";

export interface Local { date: string; time: string; weekday: Weekday } // "2027-01-15", "15:30"

const DAY = 86_400;
const pad = (n: number) => String(n).padStart(2, "0");
const parts = (date: string) => date.split("-").map(Number) as [number, number, number];
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** False for a day that isn't in the calendar, such as 2027-01-32 or 2027-02-29. */
export function realDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = parts(date);
  return iso(Date.UTC(y, m - 1, d)) === date;
}
export function addDays(date: string, days: number): string {
  const [y, m, d] = parts(date);
  return iso(Date.UTC(y, m - 1, d + days));
}
/** The same day of the month, or that month's last day. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, m - 1 + months, Math.min(d, last)));
}

const formats = new Map<string, Intl.DateTimeFormat>();
const offsets = new Map<string, number>(); // by zone and moment
/** Seconds the zone is ahead of UTC at that moment. A day that starts and ends with the same offset has it throughout, so the calendar is asked
 *  about a quarter hour only on the two days a year when the clock changes. */
function offsetAt(zone: string, utc: number): number {
  const day = Math.floor(utc / DAY) * DAY, start = askOffset(zone, day);
  return start === askOffset(zone, day + DAY) ? start : askOffset(zone, Math.floor(utc / 900) * 900); // no zone changes its clock between quarter hours
}
function askOffset(zone: string, at: number): number {
  const key = `${zone}:${at}`, seen = offsets.get(key);
  if (seen !== undefined) return seen;
  let f = formats.get(zone);
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })));
  const p = Object.fromEntries(f.formatToParts(at * 1000).map((x) => [x.type, Number(x.value)])) as Record<string, number>;
  const offset = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!) / 1000 - at;
  offsets.set(key, offset);
  return offset;
}
export function toLocal(zone: string, utc: number): Local {
  const d = new Date((utc + offsetAt(zone, utc)) * 1000);
  return { date: d.toISOString().slice(0, 10), time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`, weekday: d.getUTCDay() as Weekday };
}
/** Null when the clock skips that time on that day. When the clock goes back and a time comes twice, the first one. */
export function toUtc(zone: string, date: string, time: string): number | null {
  const [y, m, d] = parts(date), [h, min] = time.split(":").map(Number) as [number, number];
  const asUtc = Date.UTC(y, m - 1, d, h, min) / 1000;
  const found = [offsetAt(zone, asUtc - DAY), offsetAt(zone, asUtc + DAY)].map((o) => asUtc - o).filter((t) => {
    const l = toLocal(zone, t);
    return l.date === date && l.time === time;
  });
  return found.length ? Math.min(...found) : null;
}
