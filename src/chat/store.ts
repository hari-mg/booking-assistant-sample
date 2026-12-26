// Chats and their messages in D1. One desk's chats are never visible to another's.
import type { LastStep } from "./understand.ts";
import type { Channel, Input, Language, Letters, Out, Status } from "./types.ts";

// `as`: whose booking the card changes, when that is not the chat's own customer (proved, SPEC 4.4).
export interface OpenCard { what: "book" | "move" | "cancel"; changeId: string | null; tool: "book" | "move" | "cancel" | "late_move" | "late_cancel"; args: unknown; late: boolean; as?: string }
export interface State {
  language: Language; letters: Letters; languageSet: boolean;
  service: string; ref: string; testRef: string; moving: string; day: string;
  last: LastStep | null; card: OpenCard | null;
  misses: number;
  proving: { ref: string; step: "move" | "cancel" } | null; // asked for the phone or email on a booking
  proven: Record<string, string>; // booking reference -> its customer, once proved
}
export const freshState = (language: Language): State => ({ language, letters: "own", languageSet: false, service: "", ref: "", testRef: "", moving: "", day: "", last: null, card: null, misses: 0, proving: null, proven: {} });

export interface Chat { id: string; desk: string; customer: string; channel: Channel; status: Status; reason: string; takenBy: string; state: State }
type Row = Omit<Chat, "state"> & { state: string };
const COLUMNS = "id, desk, customer, channel, status, reason, taken_by AS takenBy, state";
const toChat = (r: Row): Chat => ({ ...r, state: JSON.parse(r.state) as State });

export async function chatOf(db: D1Database, desk: string, id: string): Promise<Chat | null> {
  const r = await db.prepare(`SELECT ${COLUMNS} FROM chats WHERE id = ? AND desk = ?`).bind(id, desk).first<Row>();
  return r && toChat(r);
}
export async function openChatOf(db: D1Database, desk: string, customer: string, channel?: Channel): Promise<Chat | null> {
  const r = await db.prepare(`SELECT ${COLUMNS} FROM chats WHERE desk = ?1 AND customer = ?2 AND status <> 'closed' AND (?3 IS NULL OR channel = ?3) ORDER BY last_at DESC LIMIT 1`).bind(desk, customer, channel ?? null).first<Row>();
  return r && toChat(r);
}
// The state belongs to the customer's turns and the status to whoever presses, so a slow turn never writes back an old status over staff's.
/** A WhatsApp customer whose appointment was proved in this chat (SPEC 4.4) may have had their data deleted since the chat was read: their id is then not written back. */
export function saveState(db: D1Database, c: Chat, now: number): D1PreparedStatement {
  const others = [...new Set(Object.values(c.state.proven))].filter((id) => id.startsWith("wa:") && id !== c.customer);
  const state = others.reduce((sql, _, i) => `replace(${sql}, CASE WHEN EXISTS (SELECT 1 FROM customers WHERE desk = ?2 AND id = ?${5 + 2 * i}) THEN '""' ELSE ?${6 + 2 * i} END, '""')`, "?3");
  return db.prepare(`UPDATE chats SET state = ${state}, last_at = ?4 WHERE id = ?1 AND desk = ?2`).bind(c.id, c.desk, JSON.stringify(c.state), now, ...others.flatMap((id) => [id, JSON.stringify(id)]));
}
export const callStaff = (db: D1Database, c: Pick<Chat, "id" | "desk">, reason: string, now: number): D1PreparedStatement =>
  db.prepare("UPDATE chats SET status = 'waiting', reason = ?3, waiting_at = ?4 WHERE id = ?1 AND desk = ?2 AND status = 'assistant'").bind(c.id, c.desk, reason, now);

export type Who = "customer" | "assistant" | "staff";
/** `untranslated`: why staff have no English copy of what the customer typed. `by`: which of the staff wrote it, when they signed in. `id`: the page's own name for a reply, so it goes once. */
export interface Body { out?: Out; input?: Input; text?: string; english?: string; by?: string; id?: string; untranslated?: "budget" | "failed" }
export interface Message extends Body { seq: number; who: Who; at: number }
export const addMessage = (db: D1Database, desk: string, chat: string, who: Who, body: Body, now: number): D1PreparedStatement =>
  // Only into a chat that is there: one whose customer had their data deleted stays gone, also when an answer was still on its way.
  db.prepare("INSERT INTO messages (desk, chat, at, who, body) SELECT ?1, ?2, ?3, ?4, ?5 WHERE EXISTS (SELECT 1 FROM chats WHERE id = ?2 AND desk = ?1)").bind(desk, chat, now, who, JSON.stringify(body));
export async function messagesOf(db: D1Database, desk: string, chat: string): Promise<Message[]> {
  const { results } = await db.prepare("SELECT seq, who, at, body FROM messages WHERE desk = ? AND chat = ? ORDER BY seq").bind(desk, chat).all<{ seq: number; who: Who; at: number; body: string }>();
  return results.map(({ body, ...m }) => ({ ...m, ...(JSON.parse(body) as Body) }));
}
/** The newest message of a chat, whoever wrote it. */
export async function lastOf(db: D1Database, desk: string, chat: string): Promise<(Body & { seq: number; at: number }) | null> {
  const r = await db.prepare("SELECT seq, at, body FROM messages WHERE desk = ? AND chat = ? ORDER BY seq DESC LIMIT 1").bind(desk, chat).first<{ seq: number; at: number; body: string }>();
  return r && { ...(JSON.parse(r.body) as Body), seq: r.seq, at: r.at };
}
