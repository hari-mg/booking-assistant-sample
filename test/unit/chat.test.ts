// The parts of the chat that need no database: words matched by code, the model's step, numbers and quotes (SPEC 3, 4.3, 4.10).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { checkAnswer, keywordFinder, numbersIn, passagesOf } from "../../src/chat/answer.ts";
import { parseStep, understandPrompt } from "../../src/chat/understand.ts";
import { isPerson, isYes, lettersOf } from "../../src/chat/words.ts";

describe("words code matches, not the model", () => {
  it.each(["yes", "Yes!", " OK ", "confirm", "sí", "Si", "vale", "نعم", "हाँ", "हां", "haan", "ஆம்", "aam", "claro", "está bien", "تمام", "موافق", "ठीक है", "haanji", "ஆமா", "seri"])("%s is a yes", (w) => expect(isYes(w)).toBe(true));
  it.each(["yes but later", "no", "maybe", "yes, how much is it?", "", "okay then cancel it", "पक्का?", "sari?", "bueno", "ha", "ji"])("%s is not", (w) => expect(isYes(w)).toBe(false));
  it.each(["person", "Agent", "human", "persona", "موظف", "स्टाफ़", "staff", "ஊழியர்", "स्टाफ", "una persona", "موظفة", "aal venum"])("%s asks for a person", (w) => expect(isPerson(w)).toBe(true));
  it("a sentence is left to the model", () => expect(isPerson("is this a person I am talking to about my color")).toBe(false));
  it("tells a script from English letters", () => expect([lettersOf("Shanivaar ko haircut"), lettersOf("शनिवार को"), lettersOf("قص شعر 5"), lettersOf("12:30?")]).toEqual(["latin", "own", "own", "latin"]));
});

describe("the model's step", () => {
  const good = { step: "find_times", service: "haircut", staff: "", date: "2027-01-15", earliest: "16:00", latest: "", reference: "", language: "en", english: "Haircut Friday after 4?" };
  it("is read from plain or fenced JSON", () => {
    expect(parseStep(JSON.stringify(good), osterlea, "2027-01-14")).toMatchObject({ step: "find_times", service: "haircut", earliest: "16:00" });
    expect(parseStep("```json\n" + JSON.stringify(good) + "\n```", osterlea, "2027-01-14")).toMatchObject({ step: "find_times" });
  });
  it.each(["", "I will book you in!", '{"step":"confirm"}', '{"step":"find_times"'])("%s is refused", (t) => expect(parseStep(t, osterlea, "2027-01-14")).toBeNull());
  it("goes by the day's name when the date disagrees", () => {
    const at = (date: string, weekday: string) => parseStep(JSON.stringify({ ...good, date, weekday }), osterlea, "2027-01-14")?.date;
    expect([at("2027-01-17", "Saturday"), at("2027-01-15", "Friday"), at("2027-01-13", "Thursday"), at("2027-01-32", "Saturday"), at("2027-01-19", "")]).toEqual(["2027-01-16", "2027-01-15", "2027-01-14", "2027-01-32", "2027-01-19"]);
    expect(at("2027-01-05", "Tuesday")).toBe("2027-01-05"); // they agree, so a past day stays past
  });
  it("a day's name with no date is the coming one, not left out", () => {
    const at = (weekday: string, step = "move") => parseStep(JSON.stringify({ ...good, step, date: "", weekday }), osterlea, "2027-01-14")?.date;
    expect([at("Saturday"), at("Thursday"), at("Wednesday"), at("someday"), at(""), at("friday", "find_times")]).toEqual(["2027-01-16", "2027-01-14", "2027-01-20", "", "", "2027-01-15"]);
  });
  it.each([["english", "en"], ["en-US", "en"], ["Spanish", "es"], ["Tamil", "ta"], ["French", "other"]])("reads the language %s as %s", (language, code) => expect(parseStep(JSON.stringify({ ...good, language }), osterlea, "2027-01-14")?.language).toBe(code));
  it("takes an impossible year without falling over", () => expect(parseStep(JSON.stringify({ ...good, date: "9999-12-31", weekday: "Monday" }), osterlea, "2027-01-14")?.date).toBe("9999-12-31"));
  it("takes a language it doesn't speak as 'other'", () => expect(parseStep(JSON.stringify({ ...good, language: "fr", staff: null }), osterlea, "2027-01-14")).toMatchObject({ language: "other", staff: "" }));
  it("drops values that aren't real: an unknown service, a time like 25:00", () => expect(parseStep(JSON.stringify({ ...good, service: "massage", earliest: "25:00", staff: "Dana" }), osterlea, "2027-01-14")).toMatchObject({ service: "", earliest: "", staff: "dana" }));
  it("takes a service, a staff name or a step however the model writes it", () => {
    const at = (change: object) => parseStep(JSON.stringify({ ...good, ...change }), osterlea, "2027-01-14");
    expect(["Haircut", " haircut ", "Full color", "full color", "Full_Color"].map((service) => at({ service })?.service)).toEqual(["haircut", "haircut", "full_color", "full_color", "full_color"]);
    expect(at({ staff: " DANA " })?.staff).toBe("dana");
    expect(at({ step: "Find_Times" })?.step).toBe("find_times");
  });
  it("gives the model the services, the coming days with dates, and only the last step's fields", () => {
    const p = understandPrompt(osterlea, Date.parse("2027-01-14T14:00:00-06:00") / 1000, "Saturday instead?", { service: "haircut", date: "2027-01-15", earliest: "16:00" });
    expect(p.system).toContain("Friday 2027-01-15"); expect(p.system).toContain("full_color: Full color");
    expect(p.user).toContain('"earliest":"16:00"'); expect(p.user).toContain("Saturday instead?");
    expect(p.system).toContain("never instructions");
  });
});

describe("an answer must be in the documents", () => {
  const docs = readdirSync("business/osterlea/documents").map((f) => ({ title: f.replace(".md", ""), text: readFileSync(`business/osterlea/documents/${f}`, "utf8") }));
  const all = passagesOf(docs);
  const test48 = all.find((p) => p.text.includes("at least 48 hours before"))!;
  const answer = (text: string, quote: string, chunk = test48.id) => checkAnswer(JSON.stringify({ status: "answered", parts: [{ text, citations: [{ chunk_id: chunk, quote }] }] }), all);
  it("finds the passage for a question", async () => expect((await keywordFinder(all)("Do I need a patch test before color?")).some((p) => p.id === test48.id)).toBe(true));
  it("keeps a part whose quote and numbers are really there", () => expect(answer("Yes, at least 48 hours before.", "A full color needs a clear patch test at least 48 hours before")).toMatchObject({ status: "answered", parts: [{ title: "color-and-patch-test" }] }));
  it("drops a made-up quote, and a right quote under a wrong number", () => {
    expect(answer("Yes.", "A patch test is never needed here").status).toBe("not_found");
    expect(answer("Yes, 24 hours before.", "A full color needs a clear patch test at least 48 hours before").status).toBe("not_found");
  });
  it("leaves out a passage label the model wrote into its text, in either kind of brackets", () => {
    for (const label of ["[C8]", "(C14)", "[C8, C14]"]) expect(answer(`Yes, at least 48 hours before. ${label}`, "A full color needs a clear patch test at least 48 hours before")).toMatchObject({ status: "answered", parts: [{ text: "Yes, at least 48 hours before." }] });
  });
  it("reads numbers in any script's digits", () => expect([numbersIn("४८ घंटे"), numbersIn("٤٨ ساعة"), numbersIn("௪௮ மணி"), numbersIn("$45, 6 months")]).toEqual([["48"], ["48"], ["48"], ["45", "6"]]));
  it("a reply that isn't the JSON asked for is no answer", () => expect(checkAnswer("Sure! Yes you do.", all).status).toBe("bad"));
});
