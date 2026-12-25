// Words that code matches itself, before or instead of the model (SPEC 4.3, 4.5). The whole message has to be one of them.
// A second AI read the lists with the other phrases (research/2026-12-24-wording-check.md). Words that can also mean something else stay out.
import { phrasesFor, SETS } from "../words/phrases.ts";
import type { Letters } from "./types.ts";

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
export const isPerson = (text: string): boolean => person.has(plain(text));
/** Whether a message is typed in the language's own script or in English letters. Code works this out, never the model. */
export const lettersOf = (text: string): Letters => ((text.match(/\p{L}/gu) ?? []).some((c) => !/\p{Script=Latin}/u.test(c)) ? "own" : "latin");
