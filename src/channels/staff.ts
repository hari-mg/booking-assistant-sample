// The staff view's presses: answer a late request, or change the diary by hand (the press makes the change and approves it in one go).
import { ask } from "../shared/approvals.ts";
import { entry } from "../shared/log.ts";
import { moveTask, openTask, taskOf } from "../shared/tasks.ts";
import type { Business } from "../booking/business.ts";
import { contextOf, type Ctx } from "../booking/diary.ts";
import { bookingTools } from "../booking/tools.ts";
import { press, type Pressed } from "./press.ts";

/** The demo has no names; staff who signed in have theirs. */
export const NOBODY = "Staff";
const person = (name = NOBODY) => ({ role: "staff" as const, id: null, label: name });

export const answer = (db: D1Database, b: Business, p: { desk: string; changeId: string; agree: boolean; by?: string }, now: number): Promise<Pressed> =>
  press(db, b, { desk: p.desk, changeId: p.changeId, decision: p.agree ? "approve" : "reject", person: person(p.by) }, now);

/** `read`: the diary as it stands, when the caller has just read it. */
export async function byHand(db: D1Database, b: Business, p: { desk: string; tool: string; args: unknown; by?: string }, now: number, read?: Ctx): Promise<Pressed> {
  const tool = bookingTools.find((t) => t.name === p.tool && t.peopleOnly && t.kind === "change");
  const parsed = tool?.input.safeParse(p.args);
  if (!tool || !parsed?.success) return { ok: false, state: null, why: "not_found" };
  const args = parsed.data as { ref?: string; moves?: { ref: string }[] };
  const about = args.ref ?? args.moves![0]!.ref;
  const c = read ?? (await contextOf(db, b, p.desk, "", now));
  const task = (await openTask(db, { desk: p.desk, about, scope: c.records.value("booking", about, "customer") ?? "", startedBy: "person", source: "hand" }, now))!;
  const prepared = tool.prepare!(c, args as never);
  if (!prepared.ok) {
    await entry(db, { desk: p.desk, task: task.id, who: "staff", whoDetail: p.by ?? NOBODY, what: "refused_rule", sentence: `Refused by a rule: ${prepared.reason}`, record: about, detail: { tool: tool.name, args } }, now).run();
    await moveTask(db, task, ["working"], "finished", "Nothing was changed", now);
    return { ok: false, state: null, why: prepared.reason };
  }
  const changeId = await ask(db, { desk: p.desk, task: task.id, round: 1, tool: tool.name, args, prepared, approver: "staff", who: "staff", hours: 0.25 }, now);
  await moveTask(db, (await taskOf(db, p.desk, task.id))!, ["working"], "waiting", "Waiting for a yes", now);
  const out = await press(db, b, { desk: p.desk, changeId, decision: "approve", person: person(p.by) }, now);
  // A change by hand is one press: if it didn't go through, nothing is left open behind it.
  if (!out.ok) await moveTask(db, (await taskOf(db, p.desk, task.id))!, ["working", "waiting", "paused"], "finished", "Nothing was changed", now);
  return out;
}
