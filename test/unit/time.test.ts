import { describe, expect, it } from "vitest";
import { addDays, addMonths, realDate, toLocal, toUtc } from "../../src/booking/time.ts";

const CHI = "America/Chicago", IND = "Asia/Kolkata", utc = (s: string) => Date.parse(s) / 1000;

describe("days", () => {
  it("knows which days exist", () => {
    for (const d of ["2027-01-15", "2028-02-29", "2027-12-31"]) expect(realDate(d), d).toBe(true);
    for (const d of ["2027-01-32", "2027-02-29", "2027-13-01", "2027-00-10", "2027-1-5", "Friday", ""]) expect(realDate(d), d).toBe(false);
  });
  it("counts days and months over month, year and clock changes", () => {
    expect([addDays("2027-01-31", 1), addDays("2027-12-31", 1), addDays("2027-03-13", 2), addDays("2027-03-01", -1)]).toEqual(["2027-02-01", "2028-01-01", "2027-03-15", "2027-02-28"]);
    expect([addMonths("2027-01-15", 6), addMonths("2027-08-31", 6), addMonths("2027-08-31", 1), addMonths("2027-09-15", 6)]).toEqual(["2027-07-15", "2028-02-29", "2027-09-30", "2028-03-15"]);
  });
});
describe("the business's clock", () => {
  it("turns local time into UTC in winter, in summer and in a zone half an hour off", () => {
    expect(toUtc(CHI, "2027-01-15", "15:30")).toBe(utc("2027-01-15T21:30:00Z"));
    expect(toUtc(CHI, "2027-07-15", "15:30")).toBe(utc("2027-07-15T20:30:00Z"));
    expect(toUtc(IND, "2027-01-15", "09:00")).toBe(utc("2027-01-15T03:30:00Z"));
  });
  it("skips the hour that doesn't exist on 14 March 2027, and only that hour", () => {
    expect(["02:00", "02:45"].map((t) => toUtc(CHI, "2027-03-14", t))).toEqual([null, null]);
    expect(toUtc(CHI, "2027-03-14", "01:45")).toBe(utc("2027-03-14T07:45:00Z"));
    expect(toUtc(CHI, "2027-03-14", "03:00")).toBe(utc("2027-03-14T08:00:00Z"));
  });
  it("takes the first of the two when an hour comes twice on 7 November 2027", () => {
    expect(toUtc(CHI, "2027-11-07", "01:30")).toBe(utc("2027-11-07T06:30:00Z"));
    expect(toUtc(CHI, "2027-11-07", "02:00")).toBe(utc("2027-11-07T08:00:00Z"));
  });
  it("says what day it is at the business, not in UTC", () => {
    expect(toLocal(CHI, utc("2027-01-15T03:00:00Z"))).toEqual({ date: "2027-01-14", time: "21:00", weekday: 4 });
    expect(toLocal(IND, utc("2027-01-14T20:00:00Z"))).toEqual({ date: "2027-01-15", time: "01:30", weekday: 5 });
    expect(toLocal(CHI, utc("2027-01-15T06:00:00Z"))).toEqual({ date: "2027-01-15", time: "00:00", weekday: 5 });
  });
  it("comes back to the same time, every quarter hour of a year, except the hour that comes twice", () => {
    for (let t = utc("2027-01-01T00:00:00Z"); t < utc("2028-01-01T00:00:00Z"); t += 900) {
      const l = toLocal(CHI, t), again = toUtc(CHI, l.date, l.time);
      if (again !== t) { expect(l.date).toBe("2027-11-07"); expect(again).toBe(t - 3600); }
    }
  });
});
