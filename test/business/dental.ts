// A second, made-up business of another kind (SPEC 4.1): another zone with no clock changes, a lunch break, clean-up time, its own notice rules, no patch test.
import type { Business, Span, Weekday } from "../../src/booking/business.ts";
const week = <T>(v: T) => Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, v])) as Partial<Record<Weekday, T>>;
const day: Span = ["09:00", "17:00"];
export const dental: Business = {
  id: "dental", name: "Test dental practice", zone: "Asia/Kolkata", currency: "INR", hours: week(day),
  staff: [
    { id: "rao", name: "Dr Rao", hours: week(day), breaks: week([["13:00", "14:00"]] as const), daysOff: ["2027-01-26"] },
    { id: "iyer", name: "Dr Iyer", hours: week(["09:00", "13:00"] as const) },
  ],
  services: [
    { id: "check_up", name: "Check-up", minutes: 30, cleanUp: 10, price: 800, staff: ["rao", "iyer"] },
    { id: "filling", name: "Filling", minutes: 60, cleanUp: 0, price: 2500, staff: ["rao"] },
  ],
  rules: { gridMinutes: 15, noticeHours: 24, aheadDays: 30, freeChangeHours: 48 },
};
