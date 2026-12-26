// The parts of the chat that need no database: words matched by code, the model's step, numbers and quotes (SPEC 3, 4.3, 4.10).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { osterlea } from "../../business/osterlea/settings.ts";
import { checkAnswer, keywordFinder, numbersIn, passagesOf } from "../../src/chat/answer.ts";
import { parseStep, understandPrompt } from "../../src/chat/understand.ts";
import { answers, asksToDelete, isPerson, isYes, languageAsked, lettersAsked, lettersOf, onlyHello, tooShortToTell } from "../../src/chat/words.ts";

describe("words code matches, not the model", () => {
  it.each(["yes", "Yes!", " OK ", "confirm", "sí", "Si", "vale", "نعم", "हाँ", "हां", "haan", "ஆம்", "aam", "claro", "está bien", "تمام", "موافق", "ठीक है", "haanji", "ஆமா", "seri"])("%s is a yes", (w) => expect(isYes(w)).toBe(true));
  it.each(["yes but later", "no", "maybe", "yes, how much is it?", "", "okay then cancel it", "पक्का?", "sari?", "bueno", "ha", "ji"])("%s is not", (w) => expect(isYes(w)).toBe(false));
  it.each(["person", "Agent", "human", "persona", "موظف", "स्टाफ़", "staff", "ஊழியர்", "स्टाफ", "una persona", "موظفة", "aal venum"])("%s asks for a person", (w) => expect(isPerson(w)).toBe(true));
  it.each([
    ["Delete my data", "en"], ["delete my data!", "en"], ["Please could you delete all my information?", "en"], ["I don't need you any more, delete my data", "en"], ["erase everything about my chats", "en"], ["forget me", "en"], ["remove my phone number", "en"], ["I want to cancel Friday and also have you delete my details please, thanks a lot", "en"], ["delete everything you have about me", "en"],
    ["Borre mis datos", "es"], ["quiero eliminar todos mis datos", "es"], ["elimina mi número", "es"], ["احذف بياناتي", "ar"], ["أريد حذف بياناتي", "ar"], ["من فضلك امسحوا كل معلوماتي", "ar"],
    ["मेरा डेटा हटा दो", "hi"], ["कृपया मेरी जानकारी मिटा दें", "hi"], ["mera data delete karo", "hi-latin"], ["meri jaankari hata do", "hi-latin"], ["என் தரவை நீக்கு", "ta"], ["என் தகவலை அழிக்கவும்", "ta"], ["En data delete pannunga", "ta-latin"], ["ennoda number remove pannunga", "ta-latin"],
    ["I want my data deleted", "en"], ["delete my mobile number", "en"], ["please delete all of my messages and my number", "en"], ["ممكن تحذف بياناتي", "ar"], ["إحذف بياناتي", "ar"], ["لا أحتاج الموعد، احذفوا بياناتي", "ar"], ["मुझे अब नहीं चाहिए, मेरा डेटा हटा दो", "hi"], ["मेरा डाटा delete करो", "hi"],
    ["mujhe nahi chahiye mera data delete kar do", "hi-latin"], ["mera data delete kar do na", "hi-latin"], ["என் தகவலை அழி", "ta"], ["bórrame", "es"], ["quiero que borren toda mi información", "es"],
    ["erase me from your system", "en"], ["delete this chat", "en"], ["delete my booking history", "en"], ["don't keep my data, delete it", "en"], ["get rid of my data", "en"], ["delete my number 13125550148", "en"], ["delete the data you have about me", "en"], ["I'm moving to Boston so I want you to delete all my data", "en"], ["how do I delete my data?", "en"],
    ["borren todo lo que tienen sobre mí", "es"], ["elimíname de su sistema por favor", "es"], ["¿pueden borrar mis datos personales?", "es"], ["احذف كل شيء عني", "ar"], ["لو سمحت امسح رقمي", "ar"], ["मेरा नंबर हटा दीजिए", "hi"], ["mera sab data delete kardo", "hi-latin"], ["data delete kardo", "hi-latin"], ["can you clear my data", "en"], ["remove me from your list", "en"], ["يرجى حذف البيانات الخاصة بي", "ar"], ["என் data-வை delete பண்ணுங்க", "ta"], ["என் நம்பரை நீக்கு", "ta"], ["என்னுடைய டேட்டாவை டெலிட் பண்ணுங்க", "ta"], ["en data-va delete pannunga", "ta-latin"],
  ] as const)("%s asks for their data to be deleted, in %s", (w, set) => expect(asksToDelete(w)).toBe(set));
  it.each(["delete my appointment", "cancel Friday", "don't delete my data", "please do not delete my data", "how do I remove hair color?", "can you remove a manicure from the booking", "no borre mis datos", "quiero cambiar mis datos", "لا تحذف بياناتي", "मेरा डेटा मत हटाओ", "mera data delete mat karo", "en data delete panna venaam", "என் தரவை நீக்க வேண்டாம்", "do you keep my data?", "remove the color from my hair", "",
    "remove my booking, my number is 13125550148", "remove my booking my number is 13125550148", "remove gel polish details", "delete the appointment and send me the info", "can you remove a manicure from my account", "I don't want you to delete my data", "I don't want my data deleted", "elimine la cita del viernes, mi número es 13125550148", "no quiero que borren mis datos",
    "احذف الموعد، رقمي 13125550148", "ما أريد حذف بياناتي", "अपॉइंटमेंट हटा दो, मेरा नंबर 13125550148 है", "mera appointment hata do, mera number 13125550148 hai", "mera appointment hata do mera number yeh hai", "முன்பதிவை நீக்கு, என் எண்ணை அனுப்புகிறேன்", "முன்பதிவை நீக்கி தகவல் தரவும்",
    "ஜெல் நீக்க நேரம் தரவா?", "முடி நீக்க நேரம் தரவேண்டும்", "जेल हटाने की जानकारी दीजिए", "gel remove pannanum details sollunga", "أريد بيانات عن إزالة الشعر", "¿Tienen datos de cómo eliminar el tinte?", "Please delete my old number and use this one", "delete my number and use this one", "borre mi número viejo y use este", "احذف رقمي القديم واستخدم هذا", "मेरा पुराना नंबर हटा दो और यह रखो", "mera purana number hata do",
    "remove my name from Friday", "forget my last message", "I forget my number", "did you forget about me?", "delete it", "remove the last one", "delete that appointment", "do you have data on gel removal", "can you remove my gel", "remove my color and book a haircut", "quiero eliminar el esmalte", "elimina mi cita", "gel hatana hai", "mera appointment delete karo", "en appointment delete pannunga", "إزالة الجل كم سعرها",
    "can you remove everything", "delete everything", "I want everything removed, all the acrylics", "Quiero eliminar todo", "هل يمكن إزالة كل شيء", "सब कुछ हटाना है", "sab kuch hatana hai", "எல்லாவற்றையும் நீக்க வேண்டும்", "ellathaiyum remove pannanum",
    "Delete my number, I have another one", "Quiero borrar mi número, tengo otro", "احذف رقمي، عندي رقم ثاني", "मेरा नंबर हटा दो, दूसरा नंबर है", "never mind, don't bother to remove my data"])("%s does not", (w) => expect(asksToDelete(w)).toBeNull());
  it("reads the answer to that question, by its buttons' words or a yes or no", () => expect(["Delete it all", "yes", "Keep my data", "no", "maybe", "அனைத்தையும் நீக்கு", "நீக்க வேண்டாம்"].map(answers)).toEqual(["erase", "erase", "keep", "keep", null, "erase", "keep"]));
  it.each(["Hi", "Hello!", "Hello, good morning.", "Hi there", "Good evening, how are you?", "Namaste", "Hello 👋🏽", "Hi, good morning to you, how are you doing today?"])("%s is only a hello", (s) => expect(onlyHello(s)).toBe(true));
  it.each(["", "Hi, do you repair cars?", "Good Friday", "Hello, I lost an earring", "Morning appointments?", "x", "Hi, are you open today?", "Hi, 9:30?", "Hello 14:00-16:00", "Hello, 3125550148", "Evening?", "Are you there all day?", "Hi, all day?", "Hi, this evening?", "There?", "नमस्ते, ९ बजे?"])("%s is more than a hello, or nothing", (s) => expect(onlyHello(s)).toBe(false));
  it("a sentence is left to the model", () => expect(isPerson("is this a person I am talking to about my color")).toBe(false));
  it.each([["Not hindi, english", "en"], ["English please", "en"], ["in English", "en"], ["English, not Hindi", "en"], ["I don't understand Hindi, can you speak English?", "en"], ["Do you speak Spanish?", "es"],
    ["español por favor", "es"], ["No inglés, español", "es"], ["بالعربية من فضلك", "ar"], ["العربية", "ar"], ["Arabic", "ar"], ["हिंदी में बात करें", "hi"], ["hindi mein baat karo", "hi"], ["English nahi, Hindi", "hi"], ["தமிழில் பேசுங்கள்", "ta"], ["Tamil la pesunga", "ta"], ["angrezi mein", "en"],
    ["Hindi no, English", "en"], ["Inglés no, español", "es"], ["No, English please", "en"], ["No. In English", "en"], ["I don't understand, English please", "en"], ["No, español por favor", "es"], ["لا، العربية من فضلك", "ar"], ["English plz", "en"], ["¿Hablas español?", "es"], ["¿Se habla español?", "es"], ["en espanol porfa", "es"], ["بالعربي لو سمحت", "ar"], ["ممكن نتكلم عربي؟", "ar"], ["हिंदी में बोलो", "hi"], ["mujhe hindi mein baat karni hai", "hi"], ["தமிழ்ல பேசுங்க", "ta"], ["English venaam, tamil la pesunga", "ta"], ["Tamizh la pesa mudiyuma", "ta"],
    ["Hindi no", "ask"], ["Not Hindi", "ask"], ["I don't speak English", "ask"], ["hindi nahi", "ask"]])("%s asks for %s", (text, want) => expect(languageAsked(text)).toBe(want));
  it.each(["", "Hi", "no", "not Friday, Saturday", "Do you have a Hindi speaking stylist?", "I want an English lavender treatment", "Spanish or Arabic?", "Is the color policy in English?", "haircut in English", "por favor", "Can you speak?", "My stylist was not English", "Hindi 3pm", "Hindi no English", "I don't know Hindi and Tamil", "Hindi, I don't understand", "This is Hindi, I don't understand. English please", "Do I need to speak English?", "not English, not Hindi, English", "Not Hindi English", "English not Hindi", "Hindi I don't understand English please", "not Hindi not Tamil", "English nahi Hindi nahi", "Do you only speak English?", "¿Solo hablas inglés?", "Is it only in English?"])("%s asks for no language", (text) => expect(languageAsked(text)).toBeNull());
  it("Hindi or Tamil asked for in its own words, in English letters, is answered in those letters", () => {
    expect(["hindi mein baat karo", "Tamil la pesunga", "Hindi please", "हिंदी में बोलो", "Tamil"].map(lettersAsked)).toEqual(["latin", "latin", "own", "own", "own"]);
  });
  it("a word of three letters or fewer says nothing about the language", () => {
    for (const t of ["Ji", "Hi", "ok", "si!", "Yo?"]) expect([t, tooShortToTell(t)]).toEqual([t, true]);
    for (const t of ["Hola", "हाँ", "نعم", "un corte", "hi there", "haircut"]) expect([t, tooShortToTell(t)]).toEqual([t, false]);
  });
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
  // Seen on the live demo on December 26, 2026: "Haircut Friday after 3?" was answered with Sunday's times. Near the turn of the year the free model writes the wrong day.
  const heard = (text: string, date: string, weekday: string, today = "2026-12-26") => parseStep(JSON.stringify({ ...good, date, weekday }), osterlea, today, text)?.date;
  it.each([
    ["Haircut Friday after 3?", "2026-12-27", "Sunday", "2026-12-26", "2027-01-01"],
    ["Haircut Friday after 3?", "2026-12-25", "Friday", "2026-12-27", "2027-01-01"],
    ["Haircut Friday after 3?", "2026-12-31", "Thursday", "2026-12-30", "2027-01-01"],
    ["Haircut Friday after 3?", "2027-01-01", "Friday", "2027-01-01", "2027-01-01"],
    ["Friday 3 baje ke baad haircut?", "2026-12-27", "Sunday", "2026-12-26", "2027-01-01"],
    ["¿Corte de pelo el viernes después de las 3?", "2026-12-25", "Friday", "2026-12-26", "2027-01-01"],
    ["قص شعر يوم الجمعة بعد الساعة 3؟", "2026-12-25", "Friday", "2026-12-27", "2027-01-01"],
    ["Friday?", "", "", "2026-12-26", "2027-01-01"],
  ])("a day the customer names is that coming day, whatever the model wrote: %s (%s, %s, on %s)", (text, date, weekday, today, want) => expect(heard(text, date, weekday, today)).toBe(want));
  it.each([
    ["I was in on Friday, can I come tomorrow?", "2026-12-27", "Sunday", "2026-12-27"],
    ["not Friday, the day after", "2027-01-02", "Saturday", "2027-01-02"],
    ["the day after Friday", "2027-01-02", "Saturday", "2027-01-02"],
    ["any day before Friday", "2026-12-29", "Tuesday", "2026-12-29"],
    ["Friday or Saturday", "2027-01-02", "Saturday", "2027-01-02"],
    ["Friday, January 15", "2027-01-15", "Friday", "2027-01-15"],
    ["Friday the 8th", "2027-01-08", "Friday", "2027-01-08"],
    ["next Friday", "2027-01-08", "Friday", "2027-01-08"],
    ["Can I come on December 25?", "2026-12-25", "Friday", "2026-12-25"],
    ["٢٥ ديسمبر", "2026-12-25", "Friday", "2026-12-25"],
    ["Was my appointment last Friday?", "2026-12-25", "Friday", "2026-12-25"],
    ["Can I come at 3?", "2026-12-28", "Monday", "2026-12-28"],
  ])("but the model's reading stands when the message says more than a day's name: %s", (text, date, weekday, want) => expect(heard(text, date, weekday)).toBe(want));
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
