// Osterlea Hair & Beauty: a made-up salon in Chicago (SPEC 4.1). Prices and times match documents/services-and-prices.md; a test compares them.
import type { Business, Span, Weekday } from "../../src/booking/business.ts";

const open: Span = ["10:00", "19:00"];
const on = (...days: Weekday[]) => Object.fromEntries(days.map((d) => [d, open])) as Partial<Record<Weekday, Span>>;
const hair = ["dana", "mei", "arjun"], beauty = ["sofia"];

export const osterlea: Business = {
  id: "osterlea", name: "Osterlea Hair & Beauty", zone: "America/Chicago", currency: "USD",
  hours: on(0, 2, 3, 4, 5, 6),
  staff: [
    { id: "dana", name: "Dana", hours: on(0, 2, 3, 4, 5, 6) },
    { id: "mei", name: "Mei", hours: on(0, 2, 3, 4, 5, 6) },
    { id: "arjun", name: "Arjun", hours: on(0, 2, 3, 4, 5, 6) },
    { id: "sofia", name: "Sofia", hours: on(3, 4) },
  ],
  services: [
    { id: "haircut", name: "Haircut", minutes: 45, cleanUp: 0, price: 45, staff: hair },
    { id: "child_haircut", name: "Child's haircut, under 12", minutes: 30, cleanUp: 0, price: 25, staff: hair },
    { id: "fringe_trim", name: "Fringe trim", minutes: 15, cleanUp: 0, price: 12, staff: hair },
    { id: "blow_dry", name: "Blow dry", minutes: 30, cleanUp: 0, price: 35, staff: hair },
    { id: "full_color", name: "Full color", minutes: 120, cleanUp: 0, price: 120, staff: hair, needsPatchTest: true },
    { id: "conditioning", name: "Conditioning treatment", minutes: 30, cleanUp: 0, price: 30, staff: hair },
    { id: "eyebrow_shape", name: "Eyebrow shape", minutes: 15, cleanUp: 0, price: 18, staff: beauty },
    { id: "manicure", name: "Manicure", minutes: 45, cleanUp: 0, price: 40, staff: beauty },
    { id: "pedicure", name: "Pedicure", minutes: 60, cleanUp: 0, price: 55, staff: beauty },
    { id: "patch_test", name: "Patch test", minutes: 15, cleanUp: 0, price: 0, staff: hair },
  ],
  // Appointments already in the diary of every demo, as on the agreed screens: a day's pattern that rotates through the three hair stylists.
  readyMade: [
    ["dana", "10:00", "full_color", "Tess"], ["dana", "13:00", "haircut", "Omar"], ["dana", "14:15", "blow_dry", "Lin"], ["dana", "16:30", "full_color", "Ada"],
    ["mei", "10:30", "haircut", "Jo"], ["mei", "12:00", "full_color", "Ines"], ["mei", "14:30", "haircut", "Sam"], ["mei", "17:15", "blow_dry", "Ruth"],
    ["arjun", "11:00", "haircut", "Ben"], ["arjun", "12:30", "haircut", "Leo"], ["arjun", "14:00", "full_color", "Maya"], ["arjun", "18:00", "blow_dry", "Kit"],
  ],
  // recordEarly: only because this is a demo, so a visitor playing staff can record a result without waiting for the test's day.
  rules: { gridMinutes: 15, noticeHours: 2, aheadDays: 60, freeChangeHours: 24, patchTest: { service: "patch_test", hoursBefore: 48, monthsValid: 6, recordEarly: true } },
};
