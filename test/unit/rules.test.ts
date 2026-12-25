import { describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { blocksOf, freeTimes, keepsApart, patchTestNeed, whoDecides, whyNot, type Search, type Why } from "../../src/booking/rules.ts";
import type { Business } from "../../src/booking/business.ts";
import { addDays, toLocal, toUtc } from "../../src/booking/time.ts";
import { dental } from "../business/dental.ts";

const HOUR = 3600, DAY = 86_400;
const utc = (s: string) => Date.parse(s) / 1000;
/** Chicago in January is six hours behind UTC; India is five and a half ahead. Written out, so these tests don't lean on the code under test. */
const chi = (day: number, time: string) => utc(`2027-01-${String(day).padStart(2, "0")}T${time}:00-06:00`), ind = (day: number, time: string) => utc(`2027-01-${String(day).padStart(2, "0")}T${time}:00+05:30`);
const NOW = chi(14, "14:00"); // Thursday 14 January 2027, 2 pm in Chicago, as on the agreed screens
const nobody = () => "free", times = (b: Business, s: Search, holder: (x: string) => string = nobody, now = NOW) => freeTimes(b, s, holder, now).map((x) => `${toLocal(b.zone, x.start).time} ${x.staff}`);
const heldBy = (b: Business, ref: string, service: string, staff: string, start: number) => { const mine = new Set(blocksOf(b, { service, staff, start })); return (x: string) => (mine.has(x) ? ref : "free"); };

describe("the time a booking holds", () => {
  it("is one block for each 15 minutes, for that person", () => {
    const h = blocksOf(osterlea, { service: "haircut", staff: "mei", start: chi(15, "15:30") });
    expect(h).toHaveLength(3); expect(new Set(h).size).toBe(3);
    expect(blocksOf(osterlea, { service: "full_color", staff: "mei", start: chi(15, "10:00") })).toHaveLength(8);
    expect(blocksOf(osterlea, { service: "haircut", staff: "dana", start: chi(15, "15:30") }).filter((x) => h.includes(x))).toEqual([]);
  });
  it("shares a block with another booking exactly when the two overlap", () => {
    const at = (t: string) => blocksOf(osterlea, { service: "haircut", staff: "mei", start: chi(15, t) }), meet = (a: string, b: string) => at(a).some((x) => at(b).includes(x));
    expect([meet("15:30", "16:15"), meet("15:30", "16:00"), meet("15:30", "14:45"), meet("15:30", "15:00")]).toEqual([false, true, false, true]);
  });
  it("includes clean-up time, rounded up to a whole block", () => expect(blocksOf(dental, { service: "check_up", staff: "rao", start: ind(18, "09:00") })).toHaveLength(3)); // 30 + 10 minutes
});

describe("why a time can't be booked", () => {
  const no = (name: string, want: Why | null, service: string, staff: string, start: number, b: Business = osterlea, now = NOW) => it(`${name}: ${want ?? "allowed"}`, () => expect(whyNot(b, { service, staff, start }, now)).toBe(want));
  no("a free afternoon time", null, "haircut", "dana", chi(15, "15:30"));
  no("a service we don't have", "unknown_service", "wedding_hair", "dana", chi(15, "15:30"));
  no("a person we don't have", "unknown_staff", "haircut", "zoe", chi(15, "15:30"));
  no("a person who doesn't do it", "not_by_them", "manicure", "dana", chi(15, "15:30"));
  no("five past", "off_grid", "haircut", "dana", chi(15, "15:35"));
  no("a Monday", "closed", "haircut", "dana", chi(18, "15:30"));
  no("someone's weekday off", "day_off", "manicure", "sofia", chi(15, "15:30"));
  no("someone's holiday", "day_off", "filling", "rao", ind(26, "10:00"), dental);
  no("opening time", null, "haircut", "dana", chi(15, "10:00"));
  no("before opening", "outside_hours", "haircut", "dana", chi(15, "09:45"));
  no("ending at closing time", null, "haircut", "dana", chi(15, "18:15"));
  no("ending after closing time", "outside_hours", "haircut", "dana", chi(15, "18:30"));
  no("open, but after this person goes home", "outside_hours", "check_up", "iyer", ind(18, "14:00"), dental);
  no("clean-up running past the day's end", "outside_hours", "check_up", "rao", ind(18, "16:30"), dental);
  no("ending when lunch starts", null, "filling", "rao", ind(18, "12:00"), dental);
  no("running into lunch", "on_break", "filling", "rao", ind(18, "12:15"), dental);
  no("clean-up running into lunch", "on_break", "check_up", "rao", ind(18, "12:30"), dental);
  no("starting when lunch ends", null, "filling", "rao", ind(18, "14:00"), dental);
  no("exactly 2 hours from now", null, "haircut", "dana", NOW + 2 * HOUR);
  no("a quarter hour less than that", "too_soon", "haircut", "dana", NOW + 2 * HOUR - 900);
  no("yesterday", "too_soon", "haircut", "dana", chi(13, "15:30"));
  no("this business's own notice, a day", "too_soon", "filling", "rao", ind(19, "10:00"), dental, ind(18, "10:15"));
  // 60 days from Thursday 14 January is Monday 15 March, a closed day, so these count from Friday the 15th: the last day is Tuesday 16 March, all of it.
  no("the last hour of the 60th day", null, "haircut", "dana", utc("2027-03-16T18:15:00-05:00"), osterlea, chi(15, "10:00"));
  no("the day after it", "too_far", "haircut", "dana", utc("2027-03-17T10:00:00-05:00"), osterlea, chi(15, "18:00"));
});

describe("free times", () => {
  const day = (d: string, more: Partial<Search> = {}): Search => ({ service: "haircut", from: d, to: d, ...more });
  it("come in order of time, then of the staff list, on an empty day", () => {
    const t = times(osterlea, day("2027-01-15"));
    expect(t.slice(0, 4)).toEqual(["10:00 dana", "10:00 mei", "10:00 arjun", "10:15 dana"]); expect(t.at(-1)).toBe("18:15 arjun"); expect(t).toHaveLength(34 * 3);
  });
  it("keep to one person, and to the hours asked for, both ends included", () => expect(times(osterlea, day("2027-01-15", { staff: "mei", earliest: "16:00", latest: "16:30" }))).toEqual(["16:00 mei", "16:15 mei", "16:30 mei"]));
  it("leave out what is held, and offer the time right before and right after", () => {
    const t = times(osterlea, day("2027-01-15", { staff: "mei", earliest: "14:30", latest: "16:30" }), heldBy(osterlea, "OTHER", "haircut", "mei", chi(15, "15:30")));
    expect(t).toEqual(["14:30 mei", "14:45 mei", "16:15 mei", "16:30 mei"]);
  });
  it("count a booking's own time as free when it is being moved, and nobody else's", () => {
    const s = day("2027-01-15", { staff: "mei", earliest: "15:15", latest: "15:45" }), held = heldBy(osterlea, "MINE", "haircut", "mei", chi(15, "15:30"));
    expect(times(osterlea, { ...s, own: "MINE" }, held)).toEqual(["15:15 mei", "15:30 mei", "15:45 mei"]); expect(times(osterlea, { ...s, own: "ELSE" }, held)).toEqual([]);
  });
  it("start 2 hours from now today, and skip a closed Monday", () => {
    expect(times(osterlea, day("2027-01-14", { staff: "dana" }))[0]).toBe("16:00 dana"); expect(times(osterlea, day("2027-01-18"))).toEqual([]);
    expect(new Set(freeTimes(osterlea, { service: "haircut", from: "2027-01-15", to: "2027-01-19" }, nobody, NOW).map((x) => toLocal(osterlea.zone, x.start).date))).toEqual(new Set(["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-19"]));
  });
  it("meet one more condition when given one", () => expect(freeTimes(osterlea, { ...day("2027-01-15"), ok: (s) => s >= chi(15, "18:15") }, nobody, NOW)).toHaveLength(3));
  it("are none for a service or person we don't have, or days the wrong way round", () => { for (const s of [day("2027-01-15", { service: "x" }), day("2027-01-15", { staff: "x" }), { ...day("2027-01-16"), to: "2027-01-15" }]) expect(freeTimes(osterlea, s, nobody, NOW)).toEqual([]); });
  it("are exactly the times the rules allow and nobody holds: every service, person and quarter hour of 9 days, at both businesses", () => {
    for (const b of [osterlea, dental]) {
      // Every third block of the week is held by someone, so gaps of every kind come up.
      const all = b.staff.flatMap((s) => Array.from({ length: 9 * 96 }, (_, i) => ({ staff: s.id, start: NOW - (NOW % DAY) + i * 900 }))), busy = new Set(all.filter((x) => (x.start / 900) % 17 === x.staff.length).flatMap((x) => blocksOf(b, { service: b.services[0]!.id, ...x }).slice(0, 1)));
      const holder = (x: string) => (busy.has(x) ? "OTHER" : "free"), from = toLocal(b.zone, all[0]!.start).date;
      let n = 0;
      for (const { id: service } of b.services) {
        const got = new Set(freeTimes(b, { service, from, to: addDays(from, 9) }, holder, NOW).map((x) => `${x.staff}/${x.start}`));
        for (const x of all) { const w = { service, ...x }, allowed = whyNot(b, w, NOW) === null && blocksOf(b, w).every((k) => holder(k) === "free"); n += +allowed; expect(got.has(`${x.staff}/${x.start}`), `${b.id} ${service} ${x.staff} ${new Date(x.start * 1000).toISOString()}`).toBe(allowed); }
      }
      expect(n).toBeGreaterThan(100);
    }
  });
  it("skip the hour the clock jumps over, for a business open at night", () => {
    const night: Business = { ...osterlea, hours: { 0: ["00:00", "06:00"] }, staff: [{ id: "dana", name: "Dana", hours: { 0: ["00:00", "06:00"] } }], services: [{ id: "trim", name: "Trim", minutes: 15, cleanUp: 0, price: 1, staff: ["dana"] }] };
    const on = (d: string, now: string) => times(night, { service: "trim", from: d, to: d }, nobody, utc(now)).map((x) => x.slice(0, 5));
    const spring = on("2027-03-14", "2027-03-12T12:00:00Z"), fall = on("2027-11-07", "2027-11-05T12:00:00Z");
    expect(spring).toHaveLength(20); expect(spring.filter((t) => t.startsWith("02"))).toEqual([]); expect(spring).toContain("03:00");
    expect(fall).toHaveLength(24); expect(new Set(fall).size).toBe(24);
  });
  it("keep 10 am at 10 am when the clocks change", () => { for (const [d, now, want] of [["2027-03-13", "2027-03-10T12:00:00Z", "16:00"], ["2027-03-14", "2027-03-10T12:00:00Z", "15:00"], ["2027-11-06", "2027-11-03T12:00:00Z", "15:00"], ["2027-11-07", "2027-11-03T12:00:00Z", "16:00"]] as const) expect(freeTimes(osterlea, day(d), nobody, utc(now))[0]!.start).toBe(utc(`${d}T${want}:00Z`)); });
});

describe("who decides a move or a cancel", () => {
  const at = (...s: number[]) => whoDecides(osterlea, s, NOW);
  it("the customer, until exactly 24 hours before", () => expect([at(NOW + 3 * DAY), at(NOW + DAY)]).toEqual(["customer", "customer"]));
  it("staff, from then on", () => expect([at(NOW + DAY - 60), at(NOW + 60)]).toEqual(["staff", "staff"]));
  it("only staff, once it has started", () => expect([at(NOW), at(NOW - HOUR)]).toEqual(["staff_only", "staff_only"]));
  it("the nearer of two decides for both, a patch test and its color", () => expect([at(NOW + 5 * DAY, NOW + HOUR), at(NOW + 5 * DAY, NOW + 2 * DAY), at(NOW + 5 * DAY, NOW - HOUR)]).toEqual(["staff", "customer", "staff_only"]));
  it("each business has its own cut-off", () => expect([whoDecides(dental, [NOW + 47 * HOUR], NOW), whoDecides(dental, [NOW + 48 * HOUR], NOW)]).toEqual(["staff", "customer"]));
});

describe("patch test and color", () => {
  const test = chi(15, "15:30"), TEST_ENDS = chi(15, "15:45");
  it("keep 48 hours between the end of one and the start of the other", () => expect([keepsApart(osterlea, test, TEST_ENDS + 48 * HOUR), keepsApart(osterlea, test, TEST_ENDS + 48 * HOUR - 900), keepsApart(osterlea, test, test - DAY)]).toEqual([true, false, false]));
  const color = chi(19, "11:00"), need = (tests: Parameters<typeof patchTestNeed>[1], start = color, b: Business = osterlea) => patchTestNeed(b, tests, start);
  it("a clear test in time: nothing more", () => expect(need([{ start: test, result: "clear" }])).toBe("nothing"));
  it("no test, or one too close to the color: a test", () => { expect(need([])).toBe("test"); expect(need([{ start: color - DAY, result: "clear" }])).toBe("test"); expect(need([{ start: color - DAY, result: null }])).toBe("test"); });
  it("a test booked in time with no result yet: its result, not a second test", () => expect(need([{ start: test, result: null }])).toBe("result"));
  it("a clear test lasts 6 months, by the calendar", () => {
    const t = [{ start: chi(15, "15:30"), result: "clear" as const }];
    expect(need(t, utc("2027-07-15T17:00:00-05:00"))).toBe("nothing"); expect(need(t, utc("2027-07-16T10:00:00-05:00"))).toBe("test");
  });
  it("a reaction means a person, whatever else is on record", () => { expect(need([{ start: test, result: "reaction" }])).toBe("person"); expect(need([{ start: test, result: "clear" }, { start: test - 300 * DAY, result: "reaction" }])).toBe("person"); });
  it("a business with no such rule never asks", () => { expect(need([], color, dental)).toBe("nothing"); expect(keepsApart(dental, test, test)).toBe(true); });
});
