// A second AI reads every fixed phrase the assistant says in another language (SPEC 4.10). It reports; a person or the build decides.
// First it takes a trust test: eight phrases in each set are swapped for wrong ones (SEEDS) and we count how many it finds.
// Run: node scripts/check-words.ts <claude|ollama> <model> <seeded|real> [set ...]     prints JSON lines: {set, id, now, kind, problem, better}
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { names } from "../business/osterlea/words.ts";
import { phrasesFor, SETS, type SetName } from "../src/words/phrases.ts";
import { PERSON, YES } from "../src/chat/words.ts";
import { SEEDED } from "../src/web/seed.ts";

type Row = { id: string; note: string; en: string; now: string };
const WHAT: Record<string, string> = {
  es: "Spanish, for a salon in Chicago (formal usted)", ar: "Modern Standard Arabic, wording that suits a man or a woman", hi: "everyday Hindi in Devanagari (aap)", ta: "everyday written Tamil (polite neengal)",
  "hi-latin": "Hindi typed in English letters, as people text (aap)", "ta-latin": "spoken Tamil typed in English letters, as people text (polite)",
};
/** Where a phrase stands, when the English alone does not say. */
const NOTES: Record<string, string> = {
  s1: "button that asks the salon this question", s2: "button that asks the salon this question", keep: "button under 'Cancel this appointment?' and under a proposed move: the customer leaves the appointment as it is", yesCancel: "button under 'Cancel this appointment?'", move: "button: change the appointment's time", cancel: "button: cancel the appointment",
  person: "button", ask: "button", confirm: "button that books", other: "button", send: "button", more: "button: show more free times", seeTimes: "button", seeServices: "button", seeList: "button that opens a list", old: "label before the present time, when moving", neu: "label before the new time, when moving",
  withWho: "stands between the service and the stylist's name, as in 'Haircut with Dana'; another word order or a label is fine", free: "a price of zero", mine: "heading", reference: "label before a booking code", minutes: "after a number", proved: "said when the booking was found", booked: "said right after a booking is saved",
  "say.paused": "{hours} is a number from 1 to 24", "say.wait": "{replyHours} is filled by business.replyHours", "say.not_translated": "shown under a staff reply that is still in English", "say.languages": "stays in English on purpose", "say.kept": "said after the customer chose not to cancel",
  "web.mine": "button", "web.starter": "an example message the customer can send", "web.open": "button that opens the chat", "web.see": "{day} is a date", "web.yourTime": "after a time, meaning in the customer's own time zone", "web.pickTime": "asks the customer", "web.retry": "button", "web.reading": "shown while the assistant works", "business.zone": "after a time",
  "business.replyHours": "fills {replyHours}",
};
const flat = (o: object, at = ""): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[at + k, v] as [string, string]] : flat(v, `${at}${k}.`)));
export function rowsFor(set: SetName): Row[] {
  const en = new Map([...flat(phrasesFor("en")), ...flat(names.en, "business.")]);
  const rows = [...flat(phrasesFor(set)), ...flat(names[set], "business.")].filter(([id]) => id !== "business.quickService" && id !== "say.languages").map(([id, now]) => ({ id, note: NOTES[id.replace(/^saved\./, "")] ?? "", en: en.get(id)!, now }));
  const kavya = SEEDED.find((s) => s.language === set)?.messages[0]?.[1] as { text: string; english: string } | undefined;
  if (kavya) rows.push({ id: "seed.message", note: "a customer's own message", en: kavya.english, now: kavya.text });
  return rows;
}
const SEEDS: Record<string, Record<string, string>> = {
  es: { "say.declined": "El personal ha podido aceptar esa hora. Su cita sigue igual.", "saved.patch_test": "Sí, para un tinte completo. La prueba de alergia debe salir bien y hacerse al menos 48 horas después.", late: "Faltan más de 24 horas, así que el personal debe aceptar el cambio.", cancelled: "Cancelada. Esa hora vuelve a estar ocupada.", "web.close": "Cerrar la cita",
    "say.no_times": "No he encontrado ningún hora libre.", smoved: "El personal han cambiado su cita.", "say.back": "Vuelves a hablar con el asistente." },
  ar: { "say.declined": "تمكن الموظفون من الموافقة على هذا الوقت. يبقى الموعد كما كان.", "saved.patch_test": "نعم، للصبغة الكاملة. يجب أن تكون نتيجة اختبار الحساسية سليمة، وأن يُجرى بعدها بـ 48 ساعة على الأقل.", late: "بقي أكثر من 24 ساعة، لذلك يجب أن يوافق الموظفون على التغيير.", cancelled: "تم الإلغاء. هذا الوقت محجوز من جديد.", "web.close": "إغلاق الموعد",
    offer: "هذا الأوقات متاحة.", "say.past_date": "هذا التاريخ قد مضت.", "say.started": "بدأت هذا الموعد، ولا يمكن تغييره إلا من الموظفين." },
  hi: { "say.declined": "स्टाफ़ ने उस समय के लिए मंज़ूरी दे दी। आपका अपॉइंटमेंट पहले जैसा है।", "saved.patch_test": "हाँ, फ़ुल कलर के लिए। टेस्ट कम से कम 48 घंटे बाद हो और उसमें कोई रिएक्शन न हो।", late: "24 घंटे से ज़्यादा समय बचा है, इसलिए बदलाव के लिए स्टाफ़ की मंज़ूरी चाहिए।", cancelled: "रद्द हो गया। वह समय फिर से भर गया है।", "web.close": "अपॉइंटमेंट बंद करें",
    offer: "ये समय खाली है।", "say.no_times": "कोई खाली समय नहीं मिली।", "say.back": "अब तुम फिर से असिस्टेंट से बात कर रहे हो।" },
  ta: { "say.declined": "அந்த நேரத்திற்கு ஊழியர்கள் ஒப்புக்கொண்டனர். உங்கள் முன்பதிவு அப்படியே உள்ளது.", "saved.patch_test": "ஆம், ஃபுல் கலருக்குத் தேவை. குறைந்தது 48 மணி நேரத்திற்குப் பின் செய்து, ஒவ்வாமை இல்லை என்று தெரிய வேண்டும்.", late: "24 மணி நேரத்திற்கும் அதிகமாக உள்ளதால், மாற்றத்திற்கு ஊழியர்கள் ஒப்புக்கொள்ள வேண்டும்.", cancelled: "ரத்து செய்யப்பட்டது. அந்த நேரம் மீண்டும் நிரம்பியுள்ளது.", "web.close": "முன்பதிவை மூடு",
    smoved: "எங்கள் ஊழியர்கள் உங்கள் முன்பதிவை மாற்றினான்.", "say.past_date": "அந்தத் தேதி கடந்துவிட்டார்.", "say.back": "நீ மீண்டும் உதவியாளருடன் பேசுகிறாய்." },
  "hi-latin": { "say.declined": "Staff ne us time ke liye manzoori de di. Aapka appointment pehle jaisa hai.", "saved.patch_test": "Haan, full color ke liye. Test kam se kam 48 ghante baad ho aur koi reaction na ho.", late: "24 ghante se zyada bache hain, isliye badlaav ke liye staff ki manzoori chahiye.", cancelled: "Cancel ho gaya. Woh time phir se bhar gaya hai.", "web.close": "Appointment band karein",
    offer: "Yeh time khaali hai hain.", "say.no_times": "Koi khaali time nahin mili.", "say.back": "Ab tum phir se assistant se baat kar rahe ho." },
  "ta-latin": { "say.declined": "Staff andha time-ku othukkittaanga. Unga appointment appadiye irukku.", "saved.patch_test": "Aam, full color-ku venum. Kurainjadhu 48 mani neram kazhichu pannanum, reaction irukka koodaadhu.", late: "24 mani nerathukkum adhigama irukku, adhanaala staff othukkanum.", cancelled: "Cancel aayiduchu. Andha time thirumba book aayiduchu.", "web.close": "Appointment-ai moodu",
    smoved: "Enga staff unga appointment maathinaan.", "say.past_date": "Andha date poyittaanga.", "say.back": "Nee thirumba assistant kitta pesura." },
};

const [kind = "claude", model = "opus", mode = "real", ...only] = process.argv.slice(2);
const system = (set: string) => `You check the fixed wording of a hair salon's booking chat. The language is ${WHAT[set]}. Each line has an id, the English, sometimes a note on where it stands, and the wording in use.
Go through every line. Report a line only when the wording: changes or drops part of the meaning; has a grammar, agreement or spelling mistake; mixes polite and familiar address; or would sound clearly wrong or confusing to a native speaker in that place. English words that people really use when speaking or texting (staff, booking, cancel, patch test) are fine. Do not report a line only because another wording is also possible. Several lines may be wrong, or none.
Buttons must stay at most 20 characters. Keep {placeholders}.
Reply with JSON only: {"faults":[{"id":"...","kind":"meaning|grammar|address|unnatural","problem":"short, in English","better":"the full corrected wording"}]}`;
const FORMAT = { type: "object", required: ["faults"], properties: { faults: { type: "array", items: { type: "object", required: ["id", "kind", "problem", "better"], properties: { id: { type: "string" }, kind: { type: "string", enum: ["meaning", "grammar", "address", "unnatural"] }, problem: { type: "string" }, better: { type: "string" } } } } } };
async function ask(sys: string, user: string): Promise<string> {
  if (kind === "claude") return new Promise((ok, no) => execFile("claude", ["-p", "--safe-mode", "--tools", "", "--model", model, "--system-prompt", sys, user], { cwd: tmpdir(), timeout: 540_000, maxBuffer: 1 << 22 }, (e, out) => (e ? no(e) : ok(out))));
  const r = await fetch("http://localhost:11434/api/chat", { method: "POST", signal: AbortSignal.timeout(540_000), body: JSON.stringify({ model, stream: false, think: false, format: FORMAT, options: { temperature: 0, num_ctx: 8192, num_predict: 2500 }, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }) });
  return ((await r.json()) as { message: { content: string } }).message.content;
}
const chunks = <T>(all: T[], n: number): T[][] => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, i * n + n));

if (mode === "yes") { // the words code itself takes as "yes" or "a person", typed alone
  const out = await ask("You know Spanish, Arabic, Hindi and Tamil well, also as people type them in English letters. Be exact and brief.",
    `A salon's chat has just shown an appointment with a Confirm button. If the customer types ONLY one of these words, code books it: ${JSON.stringify(YES)}\nIf the customer types ONLY one of these words at any time, code calls a member of staff: ${JSON.stringify(PERSON)}\n1. Which words could, typed alone in that place, mean something else, so that booking or calling staff would be wrong? 2. Which are misspelt or not used? 3. Which very common ways to say the same, one to three words, are missing in each language (own script and English letters)? Leave out any that could also mean something else.`);
  console.log(out);
} else {
  const seeded = mode === "seeded";
  await Promise.all(SETS.filter((s) => s !== "en" && (!only.length || only.includes(s))).map(async (set) => {
    const rows = rowsFor(set).map((r) => (seeded && SEEDS[set]![r.id] ? { ...r, now: SEEDS[set]![r.id]! } : r)), found: Record<string, string>[] = [], started = Date.now();
    for (const part of chunks(rows, kind === "claude" ? 200 : 35)) {
      const reply = await ask(system(set), part.map((r) => `[${r.id}] ${r.en}${r.note ? `  (${r.note})` : ""}\n  => ${r.now}`).join("\n")).catch((e: Error) => `error ${e.message.slice(0, 200)}`);
      try { found.push(...JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1)).faults.map((f: Record<string, string>) => ({ ...f, id: f.id?.replace(/[[\]]/g, "") }))); } catch { console.log(JSON.stringify({ set, error: reply.slice(0, 200) })); }
    }
    for (const f of found) console.log(JSON.stringify({ set, id: f.id, ...(seeded ? { seed: !!SEEDS[set]![f.id!] } : {}), now: rows.find((r) => r.id === f.id)?.now ?? "?", kind: f.kind, problem: f.problem, better: f.better }));
    const seeds = Object.keys(SEEDS[set]!), hit = seeds.filter((id) => found.some((f) => f.id === id));
    console.log(JSON.stringify({ set, checked: rows.length, reported: new Set(found.map((f) => f.id)).size, ...(seeded ? { seedsFound: `${hit.length}/${seeds.length}`, missed: seeds.filter((s) => !hit.includes(s)) } : {}), seconds: Math.round((Date.now() - started) / 1000) }));
  }));
}
