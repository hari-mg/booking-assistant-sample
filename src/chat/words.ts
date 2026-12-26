// Words that code matches itself, before or instead of the model (SPEC 4.3, 4.5). The whole message has to be one of them.
// A second AI read the lists with the other phrases (research/2026-12-24-wording-check.md). Words that can also mean something else stay out.
import { phrasesFor, SETS, type SetName } from "../words/phrases.ts";
import type { Language, Letters } from "./types.ts";

export const YES = [
  "yes", "yes please", "yeah", "yep", "sure", "confirm", "ok", "okay",
  "sí", "si", "sí por favor", "si por favor", "vale", "claro", "confirmo", "confirmar", "de acuerdo", "está bien", "esta bien",
  "نعم", "تأكيد", "أيوه", "ايوه", "أيوة", "ايوة", "موافق", "تمام", "أكيد", "اكيد",
  "हाँ", "हां", "जी हाँ", "पक्का", "कन्फर्म", "ठीक है", "haan", "haan ji", "haanji", "ha ji", "ji haan", "theek hai", "thik hai",
  "ஆம்", "ஆமாம்", "ஆமா", "சரி", "aam", "aamam", "aama", "sari", "seri",
];
export const PERSON = [
  "person", "a person", "real person", "agent", "human", "a human", "staff",
  "persona", "una persona", "agente", "un agente", "humano",
  "موظف", "موظفة", "إنسان",
  "स्टाफ़", "स्टाफ", "कर्मचारी", "इंसान", "insaan",
  "ஊழியர்", "பணியாளர்", "aal venum", // not "aal" alone: it is also a slip for "all"
];
const plain = (t: string) => t.normalize("NFC").toLowerCase().trim().replace(/[!.,،।]+$/u, "").trim(); // a question mark stays: "ok?" is not a yes
// Typing what the "Talk to a person" button says is the same as pressing it.
const yes = new Set(YES.map(plain)), person = new Set([...PERSON, ...SETS.map((set) => phrasesFor(set).person)].map(plain));

export const isYes = (text: string): boolean => yes.has(plain(text));
/** Nothing but a hello, read from the model's English version, so it holds for every language. A number or any other word makes it more. */
const GREET = "hi|hello|hey|hiya|greetings|namaste|vanakkam|hola|salaam|good (?:morning|afternoon|evening|day)";
const greet = new RegExp(`^[^\\p{L}\\p{N}]*(?:${GREET})\\b[^\\p{L}\\p{N}]*(?:(?:${GREET}|how are you(?: doing)?(?: today)?|to you|there|dear|everyone|team|sir|madam)\\b[^\\p{L}\\p{N}]*)*$`, "iu");
export const onlyHello = (english: string): boolean => greet.test(english);
export const isPerson = (text: string): boolean => person.has(plain(text));

// "Delete my data" (SPEC 4.12). The question takes the place of an answer, so a message about something else must not set it off: when in doubt, the message goes on to the model.
// Each stretch between two commas, stops or "and"s is read by itself. It asks for deletion when "my data" and a delete word stand close together,
// or when every word of it belongs to such a request: one word from elsewhere ("gel", "Friday", "old") and it is about something else.
// "Everything" is not enough: in a salon that can be gel, or nails.
interface Wish {
  set: SetName; script?: RegExp;
  /** Whole words. `data`: enough by itself. `own`: only with `my` in the same stretch, and not when something is being corrected (`fix`). `rest`: the other words of such a request. `sign`: one of these must be there, to tell it from English. */
  does: string; data: string; own: string; my: string; rest: string; fix: string; sign?: string;
  /** Within a stretch: "my data", a no that belongs to the delete word, and other ways to say it. */
  mine: string; not: RegExp; also?: RegExp;
}
const word = (x: string) => `(?<![\\p{L}\\p{M}])(?:${x})(?![\\p{L}\\p{M}])`, re = (x: string) => new RegExp(x, "u"), some = (n: number) => `(?:\\S+\\s+){0,${n}}`;
const EN = "delete[ds]?|deleting|clear(?:ed)?|erased?|erasing|removed?|removing|wiped?", ES = "(?:borr|elimin|suprim)\\p{L}*", AR = "[وفلبتينا]{0,3}(?:حذف|مسح|زال|زيل)\\p{L}{0,3}";
const HI = "(?:हटा|मिटा|डिलीट|डिलिट|delete|remove|erase)\\S*", HL = "delete|remove|erase|hata\\p{L}*|mita\\p{L}*", TA = "(?:நீக்க|அழி|டெலிட்|டிலீட்|delete|remove)\\S*", TL = "delete|remove|erase|neekk\\p{L}*|azhi\\p{L}*";
const HELLO = "hi|hello|hey|please|pls|plz|thanks|thank|ok|okay";
const WISHES: Wish[] = [
  {
    set: "ta", script: /\p{Script=Tamil}/u, does: TA, data: "தரவு|தரவை|தரவுகள்|தரவுகளை|டேட்டா|டேட்டாவை|data", my: "என்|என்னுடைய|எனது|என்னோட|எங்கள்|my",
    own: "தகவல்|தகவலை|தகவல்கள்|தகவல்களை|செய்திகள்|செய்திகளை|கணக்கு|கணக்கை|எண்|எண்ணை|நம்பர்|நம்பரை|பெயர்|பெயரை|மெசேஜ்|மெசேஜை|சாட்|சாட்டை|அக்கவுண்ட்|அக்கவுண்ட்டை", mine: "(?:என்|என்னுடைய|எனது|என்னோட|எங்கள்|my) (?:\\S+ )?(?:தரவு|தரவை|தரவுகள்|தரவுகளை|டேட்டா|டேட்டாவை|data)",
    rest: "எல்லாவற்றையும்|எல்லாத்தையும்|அனைத்தையும்|தயவுசெய்து|தயவு|செய்து|செய்ய|செய்யவும்|செய்யுங்கள்|செய்யுங்க|பண்ண|பண்ணு|பண்ணுங்க|பண்ணுங்கள்|பண்ணவும்|முழு|முழுவதும்|முழுமையாக|எல்லா|எல்லாம்|அனைத்து|எனக்கு|நான்|வேண்டும்|விரும்புகிறேன்|உங்கள்|உங்களிடம்|உள்ள|இருக்கும்|இப்போது|உடனே|நன்றி|வணக்கம்|முடியுமா|ப்ளீஸ்|பிளீஸ்|போன்|மொபைல்|தனிப்பட்ட|விடுங்கள்|விடுங்க", fix: "வேறு|வேற|இன்னொரு|புதிய|பழைய|தவறான|மாற்ற\\S*", not: /நீக்காத|அழிக்காத|வேண்டாம்|கூடாது/u,
  },
  {
    set: "hi", script: /\p{Script=Devanagari}/u, does: HI, data: "डेटा|डाटा|data", my: "मेरा|मेरी|मेरे|अपना|अपनी|अपने|हमारा|हमारी|हमारे|my", own: "जानकारी|जानकारियां|मैसेज|मेसेज|संदेश|अकाउंट|खाता|नंबर|नम्बर|चैट|नाम|हिस्ट्री|प्रोफाइल|details", mine: "(?:मेरा|मेरी|मेरे|अपना|अपनी|अपने|हमारा|हमारे|my) (?:\\S+ )?(?:डेटा|डाटा|data)",
    rest: "सबकुछ|कृपया|प्लीज|प्लीज़|सारा|सारी|सारे|सभी|सब|पूरा|पूरी|पूरे|को|का|की|के|से|में|भी|मुझे|मैं|चाहता|चाहती|चाहिए|हूँ|हूं|है|हैं|दो|दें|दे|दीजिए|दीजिये|देना|कर|करो|करें|करे|करना|करवाना|कीजिए|कीजिये|जी|आप|आपके|पास|सिस्टम|अभी|तुरंत|धन्यवाद|नमस्ते|क्या|सकते|सकता|सकती|जो|फोन|फ़ोन|मोबाइल|पर्सनल|निजी|व्यक्तिगत|karo|kar|do", fix: "दूसरा|दूसरी|दूसरे|नया|नई|नये|नए|पुराना|पुरानी|पुराने|गलत|ग़लत|बदल\\S*|इस्तेमाल", not: re(`${word("मत|नहीं|न|ना")}\\s+${some(1)}${HI}|${HI}\\s+${some(1)}(?:मत|नहीं)`),
  },
  {
    set: "ar", script: /\p{Script=Arabic}/u, also: /(?:حذف|مسح)\p{L}* كل (?:شيء|شي) عني$/u, does: AR, data: "بيانات|البيانات|بياناتي|بياناتنا|معلوماتي|معلوماتنا|رسائلي|حسابي|رقمي|اسمي|محادثتي|محادثاتي|سجلي", my: "", own: "", mine: "(?:بياناتي|بياناتنا)",
    rest: "شيء|شي|يرجى|من|فضلك|فضلكم|لو|سمحت|سمحتم|رجاء|رجاءا|الرجاء|ارجو|ارجوك|ارجوكم|اريد|اود|ابغى|ابي|عايز|عاوز|عايزة|بدي|ممكن|هل|يمكن|يمكنك|يمكنكم|ان|كل|كافة|جميع|كلها|الخاصة|الخاص|بي|عني|في|النظام|نظامكم|عندكم|لديكم|الان|فورا|حالا|شكرا|مرحبا|السلام|عليكم|التي|الشخصية|تماما|نهائيا", fix: "\\p{L}*(?:ثاني|اخر|جديد|قديم|سابق|خطا|خاطئ|خاطي|غير|استخدم|استعمل|بدل)\\p{L}*", not: re(`${word("لا|لم|لن|ما|مو|مش|ليس|بدون")}\\s+${some(2)}${AR}`),
  },
  {
    set: "ta-latin", does: TL, data: "data|datava|datavai", my: "en|ennoda|enoda|ennudaiya|enga|my", own: "details?|number|messages|account|chats?|name|peru|history|thagaval\\p{L}*|vivaram\\p{L}*", mine: "(?:en|ennoda|enoda|ennudaiya|enga) (?:\\S+ )?(?:data|datava|datavai)", sign: "en|ennoda|enoda|ennudaiya|pannu\\p{L}*|panna\\p{L}*|panni\\p{L}*|ellaa?\\p{L}*",
    rest: `${HELLO}|ellaathaiyum|ellathaiyum|ellaathayum|ellathayum|pannunga|pannu|pannuga|panna|pannanum|pannidunga|panniranga|pannirunga|panniduga|mudiyuma|venum|vendum|enaku|enakku|naan|ellaam|ellam|ella|muzhusa|unga|ungakitta|kitta|irukkura|irukka|irundhu|system|phone|mobile|personal|ippo|ippove|udane|nandri|vanakkam|sir|madam`, fix: "vera|veru|innoru|pudhu|pudhiya|pazhaya|palaya|thappu|thappaana|maath\\p{L}*|maatr\\p{L}*|use|old|new", not: re(word("venaam|venam|vendaam|vendam|koodaadhu|pannaadh\\p{L}*|pannadh\\p{L}*")),
  },
  {
    set: "hi-latin", does: HL, data: "data", my: "mer[aeiy]|apn[aeiy]|hamar[aei]|my", own: "details?|number|messages|account|chats?|jaa?nkari|naam|name|history|profile", mine: "(?:mer[aeiy]|apn[aeiy]|hamar[aei]) (?:\\S+ )?data", sign: "mer[aeiy]|apn[aeiy]|sab|sabkuch|saar[aei]|kardo|karo|kar|karna|karen|karein|kariye|kijiye|hata\\p{L}*|mita\\p{L}*",
    rest: `${HELLO}|sabkuch|kardo|kardijiye|kripya|mujhe|main|mai|chahiye|chahta|chahti|hu|hun|hoon|hai|hain|saa?r[aei]|sab|sabhi|poora|pura|poori|puri|ko|ka|ki|ke|se|me|mein|bhi|do|dein|de|dena|dijiye|dijiyega|kar|karo|karna|karen|karein|kare|kariye|karwana|kijiye|kijiyega|ji|na|aap|aapke|paas|system|abhi|turant|dhanyavaa?d|shukriya|namaste|kya|sakte|sakta|sakti|jo|phone|mobile|personal`, fix: "dusr[aei]|doosr[aei]|nay[aei]|puran[aei]|galat|badal\\p{L}*|use|old|new", not: re(`${word("mat|nahi|nahin|na")}\\s+${some(1)}${word(HL)}|${word(HL)}\\s+${some(1)}${word("mat|nahi|nahin")}`),
  },
  {
    set: "es", does: ES, data: "datos", my: "mis?|nuestros?|nuestras?|esta|este", own: "informacion|cuenta|mensajes|historial|numero|nombre|chats?|conversacion|conversaciones|perfil", mine: "(?:mis|nuestros) (?:\\S+ )?datos",
    rest: "todo|hola|por|favor|gracias|quiero|quisiera|necesito|deseo|me|gustaria|puedes?|pueden|podrias?|podrian|que|todos|toda|todas|la|el|los|las|lo|de|del|su|sus|tu|tus|sistema|base|a|ya|ahora|personal|personales|completo|completamente|telefono|celular|movil|whatsapp|sobre|mi|tienen|tienes|tengan|se|le|les|inmediatamente|para|siempre|usted|ustedes|guardad[oa]s?|como|puedo", fix: "otr[oa]s?|nuev[oa]s?|viej[oa]s?|antigu[oa]s?|anterior|equivocad[oa]s?|incorrect[oa]s?|cambi\\p{L}*|us[ae]r?|usen|actualiz\\p{L}*", not: re(`${word("no|sin")}\\s+${some(1)}${word(ES)}|${word("no")}\\s+(?:quiero|quisiera|deseo|necesito)\\s+${some(3)}${word(ES)}`),
    also: /^(?:(?:hola|por|favor|ya|quiero|quisiera|que|puedes?|pueden) )*(?:borr|elimin)(?:a|e|en|ar)me(?: (?:de|del|su|sus|tu|tus|sistema|base|datos|todo|ya|ahora|por|favor))*$|(?<!\p{L})(?:borr|elimin)\p{L}* todo (?:lo que \S+ )?(?:sobre|de) mi$/u,
  },
  {
    set: "en", does: EN, data: "data", my: "my|our|this", own: "info|information|details|account|number|chats?|conversations?|messages|history|records|name|profile", mine: "(?:my|our) (?:\\S+ )?data",
    rest: `${HELLO}|everything|list|can|could|would|will|you|i|i'd|i'm|want|need|like|wish|to|have|has|get|got|be|the|all|of|any|every|also|just|now|right|away|immediately|completely|permanently|forever|your|system|systems|database|from|about|me|stored|saved|kept|held|hold|store|keep|that|which|for|so|then|how|do|on|phone|mobile|cell|whatsapp|contact|personal|private|too|whole|entire|complete|bit|booking(?= history)|appointment(?= history)`, fix: "another|other|old|new|wrong|instead|use|using|change[ds]?|update[ds]?|correct|replace[ds]?|last|previous", not: re(`${word("don't|dont|do not|never|not|without")}\\s+${some(1)}${word(EN)}|${word("don't|dont|do not|not|never")}\\s+(?:want|wish|need|bother)\\s+${some(3)}${word(EN)}`),
    also: re(`^(?:(?:please|just|can|could|would|you|i|want|to|have) )*(?:forget (?:(?:everything|all) )?(?:about )?me|(?:${EN}) me(?: (?:from|completely|please|now|your|the|system|systems|database|records|list|whatsapp))*)$|${word("don't|dont|do not|stop")} (?:keep|keeping|store|storing|save|saving) (?:any of )?my (?:\\S+ )?data$|${word("forget")} (?:all )?(?:of )?my data|(?:${EN}) everything (?:(?:that )?you (?:have|know|keep|hold|store) )?(?:about|on) me$`),
  },
];
/** Accents and the vowel marks of Arabic go: people leave them out as often as not. A few pairs of words are read as one. */
const flat = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f\u064b-\u0655]/g, "").normalize("NFC").toLowerCase().replaceAll("’", "'").replace(/\bget rid of\b/g, "delete").replace(/सब कुछ/g, "सबकुछ").replace(/\bsab kuch\b/g, "sabkuch").replace(/\bdata[- ](vai?)\b/g, "data$1").replace(/data-வை/g, "data");
const ANDS = re(`\\s*[.,;:!?،؛؟।()"“”\\n]+\\s*|\\s+(?:and|y|aur|और|மற்றும்)\\s+`);
/** The set it was asked in, or null when it is about something else. */
export function asksToDelete(text: string): SetName | null {
  const whole = flat(text), parts = whole.split(ANDS).map((p) => p.trim().replace(/\s+/g, " ")).filter(Boolean);
  for (const part of parts) for (const w of WISHES) {
    if ((w.script && !w.script.test(part)) || (w.sign && !re(word(w.sign)).test(part)) || w.not.test(part)) continue;
    const does = word(w.does), mine = word(w.mine), every = (x: string) => part.replace(re2(x), " ").replace(/[+()\d-]+/g, " ").trim() === "";
    if (re(`${does} ${some(3)}${mine}|${mine} ${some(3)}${does}`).test(part) || w.also?.test(part)) return w.set;
    const digits = part.replace(/\D/g, "").length, own = !!w.own && re(word(w.own)).test(part) && re(word(w.my)).test(part) && !re(word(w.fix)).test(whole);
    if (re(does).test(part) && (own || (re(word(w.data)).test(part) && !(w.set === "ar" && re(word(w.fix)).test(whole)))) && (digits === 0 || digits >= 7) && every([w.does, w.data, w.own, w.my, w.rest].filter(Boolean).join("|"))) return w.set;
  }
  return null;
}
const re2 = (x: string) => new RegExp(word(x), "gu");
const NO = ["no", "nope", "no thanks", "لا", "नहीं", "nahi", "nahin", "இல்லை", "வேண்டாம்", "illa", "venaam", "venam"];
const erases = new Set(SETS.map((set) => plain(phrasesFor(set).leaving.erase))), keeps = new Set([...NO, ...SETS.map((set) => phrasesFor(set).leaving.keep)].map(plain));
/** An answer to "Delete your data?" in words: what its buttons say, or a plain yes or no. Only worth anything right after that question. */
export const answers = (text: string): "erase" | "keep" | null => (keeps.has(plain(text)) ? "keep" : isYes(text) || erases.has(plain(text)) ? "erase" : null);
// "Not Hindi, English": which language to use, asked in so many words. As with deletion, one word from elsewhere ("stylist", "Friday") and it goes to the model.
const NAMES: Record<Language, string> = {
  en: "english inglés ingles angrezi angreji aangilam angilam الإنجليزية الانجليزية بالإنجليزية بالانجليزية إنجليزي انجليزي अंग्रेज़ी अंग्रेजी इंग्लिश ஆங்கிலம் ஆங்கிலத்தில்",
  es: "spanish español espanol castellano الإسبانية بالإسبانية स्पेनिश ஸ்பானிஷ்",
  ar: "arabic árabe arabe العربية بالعربية عربي بالعربي अरबी அரபு",
  hi: "hindi हिंदी हिन्दी الهندية بالهندية இந்தி இந்தியில் ஹிந்தி",
  ta: "tamil tamizh thamizh தமிழ் தமிழில் தமிழ்ல तमिल التاميلية بالتاميلية",
};
const ROMAN = "mein me mai main baat karo karein kariye karni kijiye boliye bolo chahiye mujhe hai la il pesunga pesungal pesa mudiyuma venum"; // Hindi and Tamil in English letters
const AROUND = `in to please pls plz can could would you we i me my it this is only just speak talk reply answer write chat use change switch the language want prefer understand do ok okay now instead hi hello sorry but
  en por favor porfa hablo hablas habla hable hablar se prefiero quiero puede puedes solo sólo idioma
  من فضلك أريد اريد لو سمحت تكلم نتكلم ممكن اللغة
  में बात करें करो करनी है बोलो बोलिए कीजिए कृपया मुझे चाहिए பேசுங்கள் பேசுங்க பேசவும் வேண்டும் ${ROMAN}`;
const NOT = "no not don't dont can't cant cannot لا ليس nahi nahin नहीं illa venam venaam vendam வேண்டாம் இல்லை"; // "not Hindi", "Hindi nahi"
const set = (words: string) => new Set(words.normalize("NFC").split(/\s+/)), around = set(AROUND), negates = set(NOT), only = set("only just solo sólo"), roman = set(ROMAN);
const named = new Map((Object.keys(NAMES) as Language[]).flatMap((l) => [...set(NAMES[l])].map((w) => [w, l] as const)));
const wordsOf = (t: string) => t.normalize("NFC").toLowerCase().replaceAll("’", "'").split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);
/** The language asked for; "ask" when the message only says which one it should not be; null when it is about anything else, or could be read two ways.
 *  Each stretch between commas and stops is read by itself. With a "no" in it, the language it names is refused, wherever the "no" stands. */
export function languageAsked(text: string): Language | "ask" | null {
  const want = new Set<Language>(), refuse = new Set<Language>();
  if (/[?؟]/u.test(text) && wordsOf(text).some((w) => only.has(w))) return null; // "Do you only speak English?" is a question
  for (const part of text.split(/[,.;:!?،؛؟।\n]+/u)) {
    const words = wordsOf(part), names = words.flatMap((w) => named.get(w) ?? []), no = words.some((w) => negates.has(w));
    if (!words.every((w) => named.has(w) || around.has(w) || negates.has(w))) return null;
    if (!names.length) { if (no && want.size) return null; } // "Hindi, I don't understand"; a "no" before any name is only a no
    else if (names.length === 1) (no ? refuse : want).add(names[0]!);
    else return null; // two in one breath, "not Hindi English": the model reads it
  }
  const one = [...want][0];
  return want.size > 1 || (one && refuse.has(one)) ? null : one ?? (refuse.size ? "ask" : null);
}
/** "hindi mein baat karo" is answered in English letters, "Hindi please" in Hindi's own, as when it is picked from the list. */
export const lettersAsked = (text: string): Letters => (lettersOf(text) === "latin" && wordsOf(text).some((w) => roman.has(w) && w !== "me") ? "latin" : "own");
/** "Ji", a slip for "Hi", is no reason to answer in Hindi: a first word this short leaves the language open. */
export const tooShortToTell = (text: string): boolean => /^[^\p{L}]*\p{Script=Latin}{1,3}[^\p{L}]*$/u.test(text.normalize("NFC"));
/** Whether a message is typed in the language's own script or in English letters. Code works this out, never the model. */
export const lettersOf = (text: string): Letters => ((text.match(/\p{L}/gu) ?? []).some((c) => !/\p{Script=Latin}/u.test(c)) ? "own" : "latin");
