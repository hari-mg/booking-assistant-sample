// The web page writes the engine's messages in the customer's language (SPEC 4.10). Written before the screens.
import { describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { names } from "../../business/osterlea/words.ts";
import type { Out } from "../../src/chat/types.ts";
import { clock, longDay, money, shortDay } from "../../src/words/format.ts";
import { isPerson } from "../../src/chat/words.ts";
import { phrasesFor, SETS } from "../../src/words/phrases.ts";
// @ts-expect-error plain script for the browser, no types
import * as screen from "../../src/screens/js/words.js";

const at = Date.parse("2027-01-15T15:30:00-06:00") / 1000;
const business = { name: osterlea.name, zone: osterlea.zone, currency: osterlea.currency, staff: osterlea.staff.map((s) => ({ id: s.id, name: s.name })), services: osterlea.services, patchTest: osterlea.rules.patchTest!.service };
const voice = (set: (typeof SETS)[number]) => ({ set, words: phrasesFor(set), names: names[set], business });
const item = { ref: "KX47Q2MD", service: "haircut", staff: osterlea.staff[0]!.id, start: at };
const slot = { staff: item.staff, start: at };
const OUTS: Out[] = [
  { kind: "notice" }, { kind: "leave", code: "c", items: [] }, { kind: "leave", code: "c", items: [item] }, { kind: "hello" }, { kind: "services" }, { kind: "ask" }, { kind: "pick_language" },
  { kind: "times", service: "haircut", slots: [slot] }, { kind: "times", service: "haircut", slots: [slot], note: "taken", moving: "KX47Q2MD" },
  { kind: "days", service: "haircut", date: "2027-01-15", slots: [slot], free: ["2027-01-15", "2027-01-16"] },
  { kind: "card", changeId: "c1", late: false, items: [item] }, { kind: "card", changeId: null, late: true, items: [item] },
  { kind: "move_card", changeId: "c1", late: false, from: [item], to: [{ ...item, start: at + 3600 }] },
  { kind: "cancel_card", changeId: "c1", late: false, items: [item] }, { kind: "cancel_card", changeId: null, late: true, items: [item] },
  ...(["booked", "moved", "cancelled", "moved_by_staff", "cancelled_by_staff"] as const).map((what): Out => ({ kind: "done", what, items: [item] })),
  { kind: "mine", items: [item] }, { kind: "mine", items: [] }, { kind: "reminder", items: [item] },
  { kind: "answer", parts: [{ text: "Yes.", quote: "A full color needs a clear patch test", title: "Color and patch test policy" }] },
  { kind: "answer", saved: "patch_test", parts: [{ text: "Yes.", quote: "q", title: "t" }] },
  ...Object.keys(phrasesFor("en").say).map((key): Out => ({ kind: "say", key: key as never, hours: 4 })),
];

describe("every message the engine can send", () => {
  for (const set of SETS) it(`is written in full in ${set}`, () => {
    for (const out of OUTS) {
      const v = screen.view(out, voice(set));
      const seen = JSON.stringify(v);
      expect([out.kind, /undefined|NaN|\[object|\{name\}|\{hours\}|\{replyHours\}/.exec(seen)?.[0]]).toEqual([out.kind, undefined]);
      expect([out.kind, v.text.length + v.cards.length + v.quotes.length + (v.swap ? 1 : 0) > 0]).toEqual([out.kind, true]);
      expect(v.buttons.every((b: { label: string; action: string }) => b.label && b.action)).toBe(true);
    }
  });
  it("carries the same actions the WhatsApp adapter's buttons do", () => {
    const acts = (out: Out) => screen.view(out, voice("en")).buttons.map((b: { action: string; value: string }) => `${b.action}|${b.value ?? ""}`);
    expect(acts({ kind: "card", changeId: "c1", late: false, items: [item] })).toEqual(["confirm|c1", "other|"]);
    expect(acts({ kind: "card", changeId: null, late: true, items: [item] })).toEqual(["send|", "other|"]);
    expect(acts({ kind: "cancel_card", changeId: "c1", late: false, items: [item] })).toEqual(["confirm|c1", "keep|"]);
    expect(acts({ kind: "times", service: "haircut", slots: [slot], moving: "REF1" })).toEqual([`time|${slot.staff}|${at}|REF1`, "move|REF1"]);
    expect(acts({ kind: "times", service: "haircut", slots: [slot] })).toEqual([`time|${slot.staff}|${at}`, "more|"]);
    expect(acts({ kind: "mine", items: [item] })).toEqual(["move|KX47Q2MD", "cancel|KX47Q2MD"]);
    expect(acts({ kind: "say", key: "offer_person" })).toEqual(["person|"]);
    expect(acts({ kind: "ask" })).toEqual(["suggested|patch_test", "suggested|wedding"]);
  });
  it("gives both answers to a cancel the same look, sent now or asked of staff", () => {
    for (const [changeId, late] of [["c1", false], [null, true]] as const)
      expect(screen.view({ kind: "cancel_card", changeId, late, items: [item] }, voice("en")).buttons.map((b: { look?: string }) => b.look)).toEqual(["even", "even"]);
  });
  it("names a button by the very words on it, wherever a message says to press it", () => {
    for (const set of SETS) { const w = phrasesFor(set); expect([set, w.safe.includes(w.confirm), w.nosend.includes(w.send)]).toEqual([set, true, true]); }
  });
  it("names the stylist when a free time on the salon's page was pressed", () => {
    expect(screen.tapLabel({ kind: "tap", action: "book", value: "haircut|mei" }, voice("en"))).toBe("Haircut, with Mei");
    for (const set of SETS) expect([set, screen.tapLabel({ kind: "tap", action: "book", value: "haircut|mei" }, voice(set))]).toEqual([set, expect.stringMatching(/Mei/)]);
  });
  it("names what the customer tapped", () => {
    const v = voice("en");
    expect(screen.tapLabel({ kind: "tap", action: "confirm", value: "c1" }, v)).toBe("Confirm");
    expect(screen.tapLabel({ kind: "tap", action: "time", value: `${slot.staff}|${at}` }, v)).toBe("3:30 pm, Dana");
    expect(screen.tapLabel({ kind: "tap", action: "person", value: "" }, v)).toBe("Talk to a person");
    expect(screen.tapLabel({ kind: "tap", action: "book", value: "haircut" }, v)).toBe(names.en.quickBook);
    for (const set of SETS) for (const action of ["book", "time", "more", "day", "confirm", "other", "send", "keep", "mine", "one", "move", "cancel", "ask", "suggested", "person", "language"])
      expect([set, action, screen.tapLabel({ kind: "tap", action, value: action === "time" ? `${slot.staff}|${at}` : action === "day" ? "2027-01-15" : action === "language" ? "es" : "haircut" }, voice(set))]).not.toEqual([set, action, ""]);
  });
});

describe("dates, times and prices match the server's", () => {
  it("in every set, at awkward times too", () => {
    for (const set of SETS) {
      const v = voice(set);
      for (const t of [at, at - 3 * 3600 - 1800, Date.parse("2027-03-14T10:00:00-05:00") / 1000, Date.parse("2027-11-07T12:00:00-06:00") / 1000]) expect(screen.clock(v, t)).toBe(clock(set, osterlea.zone, t));
      for (const d of ["2027-01-15", "2027-03-14", "2027-12-31"]) { expect(screen.longDay(v, d)).toBe(longDay(set, d)); expect(screen.shortDay(v, d)).toBe(shortDay(set, d)); }
      for (const n of [0, 45, 120]) expect(screen.money(v, n)).toBe(money(set, osterlea.currency, n));
    }
  });
});

describe("which buttons still work (SPEC 4.5)", () => {
  const out = (seq: number, o: Out, who = "assistant") => ({ seq, who, out: o });
  const tapped = (seq: number, action: string) => ({ seq, who: "customer", input: { kind: "tap", action, value: "" } });
  const card: Out = { kind: "card", changeId: "c1", late: false, items: [item] };
  const live = (list: object[]) => [...screen.liveSeqs(list)].sort((a, b) => a - b);
  it("only the newest step's", () => expect(live([out(1, { kind: "hello" }), tapped(2, "book"), out(3, { kind: "times", service: "haircut", slots: [slot] })])).toEqual([3]));
  it("an open card keeps them while staff are asked, write, or send a reminder", () =>
    expect(live([out(1, card), tapped(2, "person"), out(3, { kind: "say", key: "wait" }), { seq: 4, who: "staff", text: "hi" }, out(5, { kind: "reminder", items: [item] }), out(6, { kind: "say", key: "back" })])).toEqual([1]));
  it("an offer of a person sits beside the step before it", () => expect(live([out(1, { kind: "times", service: "haircut", slots: [slot] }), out(2, { kind: "say", key: "not_understood" }), out(3, { kind: "say", key: "offer_person" })])).toEqual([1, 3]));
  it("a card that was kept, expired or sent loses them", () => {
    for (const key of ["kept", "expired", "sent", "time_gone", "changed"] as const) expect(live([out(1, card), out(2, { kind: "say", key })])).toEqual([]);
  });
  it("closing the chat ends them all", () => expect(live([out(1, card), out(2, { kind: "say", key: "closed" })])).toEqual([]));
});

describe("what the reviews found", () => {
  const msg = (seq: number, out: Out) => ({ seq, who: "assistant", at, out });
  const card: Out = { kind: "card", changeId: "c1", late: false, items: [item] };
  it("a question, or staff changing another appointment, leaves an open card's Confirm working", () => {
    const answer: Out = { kind: "answer", parts: [{ text: "Yes.", quote: "q", title: "t" }] };
    expect([...screen.liveSeqs([msg(1, card), msg(2, answer)])]).toContain(1);
    expect([...screen.liveSeqs([msg(1, card), msg(2, { kind: "done", what: "cancelled_by_staff", items: [{ ...item, ref: "OTHER123" }] })])]).toContain(1);
  });
  it("and staff changing the same appointment ends it", () => {
    expect([...screen.liveSeqs([msg(1, card), msg(2, { kind: "done", what: "moved_by_staff", items: [item] })])]).not.toContain(1);
  });
  it("shows the visitor's own time when their zone differs, and not otherwise", () => {
    expect(screen.card({ ...voice("en"), viewer: "Asia/Kolkata" }, item).yours).toContain("3:00 am your time");
    expect(screen.card({ ...voice("en"), viewer: "America/Chicago" }, item).yours).toBe("");
  });
  it("offers four days in one row, with the chosen day among them and later days within reach", () => {
    const free = Array.from({ length: 14 }, (_, i) => `2027-01-${String(i + 10).padStart(2, "0")}`);
    const days = (date: string) => screen.view({ kind: "days", service: "haircut", date, slots: [], free } as Out, voice("en")).days!.list as { value: string; label: string; date: string; on: boolean }[];
    expect(days("2027-01-10").map((d) => d.value)).toEqual(free.slice(0, 4));
    expect(days("2027-01-13").map((d) => d.value)).toEqual(free.slice(2, 6));
    expect(days("2027-01-23").map((d) => d.value)).toEqual(free.slice(10));
    for (const d of free) expect(days(d).filter((x) => x.on).map((x) => x.value)).toEqual([d]);
    expect(days("2027-01-10")[0]).toMatchObject({ label: "Sun", date: "Jan 10" });
  });
  it("repeats the cancellation rule under a card", () => {
    for (const set of SETS) expect(screen.view(card, voice(set)).after).toContain((phrasesFor(set) as unknown as { rule: string }).rule);
  });
  it("uses the Arabic comma on an Arabic card", () => {
    const c = screen.card(voice("ar"), item);
    expect(c.head + c.day + c.who).not.toMatch(/, /);
  });
  it("places a time by the salon's clock, also on the day the clocks change", () => {
    expect(screen.minuteOfDay("America/Chicago", Date.parse("2027-03-14T10:00:00-05:00") / 1000)).toBe(600);
  });
});

it("typing the button's own words asks for a person, in every set, with no model", () => {
  for (const set of SETS) expect([set, isPerson(`${phrasesFor(set).person}.`)]).toEqual([set, true]);
});

it("a late request's answer about another appointment leaves an open card live", () => {
  const item = (ref: string) => ({ ref, service: "haircut", staff: "arjun", start: 0 });
  const card = { seq: 1, who: "assistant", out: { kind: "card", changeId: "c1", late: false, items: [item("NEW")] } };
  for (const what of ["moved", "cancelled"] as const) expect([what, screen.liveSeqs([card, { seq: 2, who: "assistant", out: { kind: "done", what, items: [item("OLD")] } }]).has(1)]).toEqual([what, true]);
  expect([...screen.liveSeqs([card, { seq: 2, who: "assistant", out: { kind: "done", what: "booked", items: [item("NEW")] } }])]).toEqual([2]);
});
