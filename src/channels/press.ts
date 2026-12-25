// What a press does, whoever pressed: decide the one card, then bring its task and every other waiting card up to date.
import { changesOf, decide, expireOld, loseMoved, type Change, type Decision, type Person, type Recheck } from "../shared/approvals.ts";
import { settle, taskOf } from "../shared/tasks.ts";
import { recheck } from "../shared/tools.ts";
import type { Business } from "../booking/business.ts";
import { contextOf } from "../booking/diary.ts";
import { cards, mend } from "../booking/request.ts";
import { bookingTools } from "../booking/tools.ts";

export interface Pressed { ok: boolean; state: Change["state"] | null; why: string }

export const recheckFor = (db: D1Database, b: Business, desk: string, now: number): Recheck => async (c) => {
  const task = await taskOf(db, desk, c.task);
  return recheck(bookingTools, { ...(await contextOf(db, b, desk, task?.scope ?? "", now)), deciding: true }, c);
};

export async function press(db: D1Database, b: Business, p: { desk: string; changeId: string; decision: Decision; person: Person }, now: number): Promise<Pressed> {
  await expireOld(db, p.desk, now);
  const change = (await changesOf(db, p.desk)).find((c) => c.id === p.changeId);
  if (change) await mend(db, p.desk, change.task, now);
  const check = recheckFor(db, b, p.desk, now);
  const r = await decide(db, { ...p, recheck: check }, now);
  if (change) {
    // Only this task and any whose card this press put out of date: a press must cost the same however much has happened (50 queries a request on the free plan).
    const touched = new Set([change.task]);
    if (r.state === "done" && r.ok && (await loseMoved(db, p.desk, check, now, p.person.role === "customer" ? "staff" : undefined)))
      for (const c of await changesOf(db, p.desk)) if (c.state === "out_of_date" && c.decidedAt === now) touched.add(c.task);
    for (const t of touched) await settle(db, p.desk, t, cards, now);
  }
  // A card can go out of date before it is pressed. The rules say why now, so the chat can offer the right next step ("late" means "Send request").
  let why = r.message;
  if (r.state === "out_of_date" && change) {
    const again = await check(change);
    why = again.ok ? "changed" : again.reason;
  }
  return { ok: r.ok, state: r.state, why };
}
