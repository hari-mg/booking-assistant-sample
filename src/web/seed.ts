// Two made-up chats every demo desk starts with, so the staff side is not empty (design/DIRECTIONS.md). Kavya is waiting for staff; Leo's is closed.
// Before a visitor has done anything they are only read from here; the first press writes them to the desk, like any other chat.
import { addMessage, freshState, type Body, type Who } from "../chat/store.ts";
import type { Language, Status } from "../chat/types.ts";
import { entry } from "../shared/log.ts";

interface Seeded { id: string; name: string; phone: string; language: Language; status: Status; reason: string; minutesAgo: number; messages: [Who, Body][]; log: ["agent" | "staff", string][] }

export const SEEDED: Seeded[] = [
  {
    id: "kavya", name: "Kavya", phone: "+13125550172", language: "ta", status: "waiting", reason: "asked", minutesAgo: 25,
    messages: [
      ["customer", { text: "ஒருவரிடம் கேட்க வேண்டும்: என் முன்பதிவுக்கு குழந்தையை அழைத்து வரலாமா? தள்ளுவண்டிக்கு இடம் வேண்டும்.", english: "I'd like to ask a person: can I bring my baby to my appointment? I need space for a pram." }],
      ["assistant", { out: { kind: "say", key: "wait" } }],
    ],
    log: [["agent", "Called a person: the customer asked for one"]],
  },
  {
    id: "leo", name: "Leo", phone: "+13125550186", language: "en", status: "closed", reason: "", minutesAgo: 140,
    messages: [
      ["customer", { text: "Are you open on Mondays?", english: "Are you open on Mondays?" }],
      ["assistant", { out: { kind: "answer", parts: [{ text: "No. We are open Tuesday to Sunday, 10 am to 7 pm.", quote: "We are open Tuesday to Sunday, 10 am to 7 pm. We are closed on Mondays.", title: "Hours and location" }] } }],
      ["assistant", { out: { kind: "say", key: "closed" } }],
    ],
    log: [["agent", "Answered from Hours and location"], ["staff", "Closed the chat"]],
  },
];

/** A seeded chat is stored under its desk, and goes by its short name everywhere outside. */
export const storedChat = (desk: string, id: string): string => (SEEDED.some((s) => s.id === id) ? `${desk}:${id}` : id);
export const shownChat = (id: string): string => id.slice(id.indexOf(":") + 1);
/** Left out of the daily counts: no visitor wrote them. */
export const IS_SEEDED = `customer IN (${SEEDED.map((s) => `'${s.id}'`).join()})`;

export function seedStatements(db: D1Database, desk: string, now: number): D1PreparedStatement[] {
  return [...SEEDED].reverse().flatMap((s) => { // the oldest first, so the log reads in order
    const at = now - s.minutesAgo * 60, chat = storedChat(desk, s.id);
    return [
      db.prepare("INSERT INTO customers (desk, id, name, phone) VALUES (?, ?, ?, ?)").bind(desk, s.id, s.name, s.phone),
      db.prepare("INSERT INTO chats (id, desk, customer, channel, status, reason, state, created_at, last_at) VALUES (?, ?, ?, 'web', ?, ?, ?, ?, ?)").bind(chat, desk, s.id, s.status, s.reason, JSON.stringify({ ...freshState(s.language), languageSet: true }), at, at),
      ...s.messages.map(([who, body]) => addMessage(db, desk, chat, who, body, at)),
      db.prepare("UPDATE chats SET staff_seen = (SELECT MAX(seq) FROM messages WHERE desk = ?2 AND chat = ?1) WHERE id = ?1 AND desk = ?2").bind(chat, desk),
      ...s.log.map(([who, sentence]) => entry(db, { desk, who, what: "chat", sentence, record: s.id }, at)),
    ];
  });
}

// ---------------------------------------------------------------- the same, before there is a desk

const messages = (s: Seeded, now: number) => s.messages.map(([who, body], i) => ({ seq: i + 1, who, at: now - s.minutesAgo * 60, ...body }));
export const seededInbox = (now: number) => ({
  chats: SEEDED.map((s) => ({ id: s.id, name: s.name, channel: "web", status: s.status, reason: s.reason, language: s.language, unread: 0, lastAt: now - s.minutesAgo * 60, last: s.messages.at(-1)![1] })),
  requests: [],
});
export function seededChat(id: string, now: number) {
  const s = SEEDED.find((x) => x.id === id);
  return s && { id, status: s.status, channel: "web", reason: s.reason, language: s.language, letters: "own", name: s.name, bookings: [], messages: messages(s, now) };
}
export const seededActivity = (now: number) =>
  SEEDED.flatMap((s) => [...s.log].reverse().map(([who, what]) => ({ at: now - s.minutesAgo * 60, who: who === "staff" ? "Staff" : "Assistant", what, chat: s.name }))).map((r, i, all) => ({ seq: all.length - i, ...r }));
