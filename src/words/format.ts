// Dates, times and prices in the assistant's own messages are written by code, never by the model (SPEC 4.10).
import type { SetName } from "./phrases.ts";
import { phrasesFor } from "./phrases.ts";
import { toLocal } from "../booking/time.ts";

/** A business's own words in one set, keyed by service id, with four of its own lines. */
export type BusinessWords = Record<string, string> & { zone: string; replyHours: string; quickBook: string; quickService: string };

const LOCALE: Record<SetName, string> = { en: "en-US", es: "es", ar: "ar-u-nu-latn", hi: "hi-u-nu-latn", ta: "ta-u-nu-latn", "hi-latin": "en-GB", "ta-latin": "en-GB" };
const noon = (date: string) => new Date(`${date}T12:00:00Z`);

export const longDay = (set: SetName, date: string): string => new Intl.DateTimeFormat(LOCALE[set], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(noon(date));
export const shortDay = (set: SetName, date: string): string => new Intl.DateTimeFormat(LOCALE[set], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(noon(date));
export function clock(set: SetName, zone: string, utc: number): string {
  const [h = "0", m = "00"] = toLocal(zone, utc).time.split(":"), hour = Number(h), w = phrasesFor(set);
  return `${hour % 12 || 12}:${m} ${hour < 12 ? w.am : w.pm}`;
}
export const money = (set: SetName, currency: string, amount: number): string => (amount ? new Intl.NumberFormat(LOCALE[set], { style: "currency", currency, maximumFractionDigits: 0 }).format(amount) : phrasesFor(set).free);
