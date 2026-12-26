// What comes from Meta: the signature over the raw bytes, then the messages and statuses of our own number (SPEC 4.6).
// Shapes read from Meta's webhook pages on 2026-12-22 and 2026-12-23.
import { ACTIONS, LEAVING, type Action, type Input } from "../chat/types.ts";
import { tidy } from "../shared/tools.ts";

export async function signatureOk(secret: string, body: Uint8Array, header: string | null): Promise<boolean> {
  const hex = /^sha256=([0-9a-f]{64})$/i.exec(header ?? "")?.[1];
  if (!secret || !hex) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, Uint8Array.from(hex.match(/../g)!, (x) => parseInt(x, 16)), body); // compared in constant time
}

/** `from` is who they are: Meta's id for them, or the number when there is no id. `address` is where an answer goes: the number when Meta gives it,
 *  because a test number answers only the phones on its list, and that list holds numbers (Meta refused the id with 131030, 2026-12-26). */
export interface Incoming { id: string; from: string; phone: string; address: string; name: string; at: number; input: Input }
export interface Status { id: string; status: "sent" | "delivered" | "read" | "played" | "failed" }

type Raw = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const list = (x: unknown): Raw[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");

/** A button or a row carries "action|value": only actions we send are read back. */
function tap(id: string): Input {
  const bar = id.indexOf("|"), action = bar < 0 ? id : id.slice(0, bar);
  return ([...ACTIONS, ...LEAVING] as string[]).includes(action) ? { kind: "tap", action: action as Action, value: bar < 0 ? "" : id.slice(bar + 1) } : { kind: "media" };
}
function inputOf(m: Raw): Input | null {
  switch (m.type) {
    case "text": return { kind: "text", text: tidy(str(m.text?.body)) };
    case "interactive": return tap(str(m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id));
    case "button": return tap(str(m.button?.payload));
    case "reaction": case "system": return null;
    default: return { kind: "media" };
  }
}

export function parseWebhook(json: unknown, phoneNumberId: string): { messages: Incoming[]; statuses: Status[] } {
  const out = { messages: [] as Incoming[], statuses: [] as Status[] };
  const j = json as Raw;
  if (j?.object !== "whatsapp_business_account") return out;
  for (const entry of list(j.entry))
    for (const change of list(entry?.changes)) {
      const v = change?.value;
      if (change?.field !== "messages" || str(v?.metadata?.phone_number_id) !== phoneNumberId) continue;
      for (const m of list(v.messages)) {
        const from = str(m?.from_user_id) || str(m?.from), input = m && inputOf(m);
        if (!from || !str(m.id) || !input) continue;
        const contacts = list(v.contacts);
        const contact = contacts.find((c) => str(c?.user_id) === from || (!!str(m.from) && str(c?.wa_id) === str(m.from))) ?? (contacts.length === 1 ? contacts[0] : undefined);
        out.messages.push({ id: m.id, from, phone: str(m.from), address: str(m.from) || from, name: tidy(str(contact?.profile?.name)), at: Number(m.timestamp) || 0, input });
      }
      for (const s of list(v.statuses))
        if (str(s?.id) && ["sent", "delivered", "read", "played", "failed"].includes(str(s.status))) out.statuses.push({ id: s.id, status: s.status });
    }
  return out;
}
