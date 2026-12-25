// The customer's press: the Confirm card on the web, a WhatsApp button, or a word from the fixed yes list (SPEC 4.3). Code decides which customer this is.
import type { Business } from "../booking/business.ts";
import { press } from "./press.ts";

type Press = { desk: string; changeId: string; customer: string };
const person = (id: string) => ({ role: "customer" as const, id, label: "Customer" });

export const confirm = (db: D1Database, b: Business, p: Press, now: number) => press(db, b, { ...p, decision: "approve", person: person(p.customer) }, now);
/** "Choose another time": the card is turned down and a new one can follow. */
export const chooseAnother = (db: D1Database, b: Business, p: Press, now: number) => press(db, b, { ...p, decision: "send_back", person: person(p.customer) }, now);
