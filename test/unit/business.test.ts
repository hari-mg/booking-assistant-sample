// The settings folder agrees with itself and with the documents customers are quoted from.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { dental } from "../business/dental.ts";

const doc = (f: string) => readFileSync(`business/osterlea/documents/${f}.md`, "utf8");
describe("the settings", () => {
  for (const b of [osterlea, dental]) it(`${b.name}: every id is used once, every service has someone, every person works when it is open`, () => {
    for (const ids of [b.services.map((s) => s.id), b.staff.map((s) => s.id)]) expect(new Set(ids).size).toBe(ids.length);
    for (const s of b.services) { expect(s.staff.length, s.id).toBeGreaterThan(0); for (const p of s.staff) expect(b.staff.map((x) => x.id), s.id).toContain(p); }
    for (const p of b.staff) for (const [d, [from, to]] of Object.entries(p.hours)) { const open = b.hours[Number(d) as 0]; expect(open, `${p.id} ${d}`).toBeDefined(); expect(from >= open![0] && to <= open![1]).toBe(true); }
    if (b.rules.patchTest) expect(b.services.map((s) => s.id)).toContain(b.rules.patchTest.service);
  });
});
describe("the salon's documents", () => {
  it("list every service with the same time and price as the settings, and no others", () => {
    const rows = [...doc("services-and-prices").matchAll(/^\| (.+?) \| (.+?) \| \$(\d+) \|$/gm)].map((m) => [m[1], m[2], Number(m[3])]);
    const say = (m: number) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`), priced = osterlea.services.filter((s) => s.price > 0);
    expect(rows.sort()).toEqual(priced.map((s) => [s.name, say(s.minutes), s.price]).sort()); expect(doc("services-and-prices")).toContain("A patch test takes 15 minutes and is free.");
  });
  it("state the same rules as the settings", () => {
    const r = osterlea.rules;
    expect(doc("booking-and-cancellation")).toContain(`from ${r.noticeHours} hours ahead up to ${r.aheadDays} days ahead`); expect(doc("booking-and-cancellation")).toContain(`until ${r.freeChangeHours} hours before`);
    expect(doc("color-and-patch-test")).toContain(`A full color needs a clear patch test at least ${r.patchTest!.hoursBefore} hours before. A clear test lasts ${r.patchTest!.monthsValid} months.`); // the agreed screens quote the first sentence
    expect(doc("hours-and-location")).toContain("Tuesday to Sunday, 10 am to 7 pm");
  });
});
