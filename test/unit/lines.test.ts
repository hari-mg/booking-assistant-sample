import { expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { eachFreeTime, freeTimes } from "../../src/booking/rules.ts";
import { lineOf } from "../../src/shared/limits.ts";

it("names the line behind an address: IPv4 whole, IPv6 by its first half, however it is written", () => {
  for (const [ip, line] of [["203.0.113.9", "203.0.113.9"], ["::ffff:203.0.113.9", "203.0.113.9"], ["2001:db8:aa:1::1", "2001:db8:aa:1"], ["2001:0DB8:00aa:0001:9:8:7:6", "2001:db8:aa:1"], ["2001:db8::1", "2001:db8:0:0"], ["2001:db8::5:6:7:8", "2001:db8:0:0"], ["::1", "0:0:0:0"], ["", ""]]) expect([ip, lineOf(ip!)]).toEqual([ip, line]);
});
it("stops looking at the first free time when only one is wanted (the free plan allows a request 10 ms of computing)", () => {
  let asked = 0; const free = () => { asked++; return "free"; }, now = Date.parse("2027-01-14T20:00:00Z") / 1000, s = { service: "haircut", from: "2027-01-19", to: "2027-01-19" };
  const first = eachFreeTime(osterlea, s, free, now).next().value; const one = asked; asked = 0;
  expect(freeTimes(osterlea, s, free, now)[0]).toEqual(first); expect(one).toBeLessThan(asked / 20);
});
