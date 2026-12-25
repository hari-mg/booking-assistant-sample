// One request in a chat: a task, the card the tool makes, and the wait for a press (SPEC 4.3).
import { changesOf, expireOld, replaceWaiting, type Approver } from "../shared/approvals.ts";
import { entry } from "../shared/log.ts";
import { moveTask, openTask, settle, taskOf, type SettleOptions, type Task } from "../shared/tasks.ts";
import { callTool, type Gate } from "../shared/tools.ts";
import type { Business } from "./business.ts";
import { bookingFrom, contextOf, type Ctx } from "./diary.ts";
import { nextCard } from "./next-step.ts";
import { bookingTools } from "./tools.ts";

/** Judgment, SPEC 4.3. Read from config when the API is built. */
export const LIMITS = { toolCalls: 12, cards: 5, cardMinutes: 15 };
export const cards: SettleOptions = { next: nextCard, goOn: async () => "work", maxRounds: LIMITS.cards, quietMinutes: 10 };

export const gateFor = (db: D1Database, b: Business, now: number, hours: number): Gate<Ctx> => ({
  db, tools: bookingTools, context: (desk, task) => contextOf(db, b, desk, task?.scope ?? "", now),
  limits: { toolCalls: LIMITS.toolCalls, changesPerRound: 1, appCallsPerHour: 0, changeHours: hours }, link: () => "",
});

export interface Ask { desk: string; customer: string; tool: "book" | "move" | "cancel" | "late_move" | "late_cancel"; args: unknown }
export type Asked = { ok: true; changeId: string; taskId: string; approver: Approver } | { ok: false; why: string };

/** A request cut off between making its card and marking the task leaves it "working" with a card on it, which no one could press. Marked waiting, the usual steps take over. */
export async function mend(db: D1Database, desk: string, id: string, now: number): Promise<void> {
  const t = await taskOf(db, desk, id);
  if (t?.state === "working" && (await changesOf(db, desk, id)).some((c) => c.round === t.round)) await moveTask(db, t, ["working"], "waiting", "Waiting for a yes", now);
}

const refsIn = (args: unknown): string[] => {
  const a = args as { ref?: string; moves?: { ref: string }[] };
  return a.moves ? a.moves.map((m) => m.ref) : [a.ref!];
};

export async function request(db: D1Database, b: Business, r: Ask, now: number): Promise<Asked> {
  const tool = bookingTools.find((t) => t.name === r.tool)!, parsed = tool.input.safeParse(r.args);
  if (!parsed.success) return { ok: false, why: "input" };
  const refs = refsIn(parsed.data), about = refs[0]!;
  await expireOld(db, r.desk, now);
  const open = await db.prepare("SELECT id FROM tasks WHERE desk = ? AND about = ? AND source <> 'hand' AND state IN ('working', 'paused', 'waiting', 'stopped')").bind(r.desk, about).first<{ id: string }>();
  if (open) await mend(db, r.desk, open.id, now);
  let task: Task | null = open && (await settle(db, r.desk, open.id, cards, now));
  if (task && (task.state === "finished" || task.state === "left")) task = null;
  if (task) {
    if (task.scope !== r.customer) return { ok: false, why: "not_found" };
    const waiting = (await changesOf(db, r.desk, task.id)).filter((c) => c.state === "waiting");
    if (waiting.some((c) => c.approver === "staff")) return { ok: false, why: "already_waiting" };
    if (waiting.length) {
      if (task.toolCalls >= LIMITS.toolCalls || task.round >= LIMITS.cards) return { ok: false, why: "limit" }; // the card before stands and can still be confirmed
      // The new wish is checked first: one that is refused leaves the card before it standing.
      const ctx = await contextOf(db, b, r.desk, r.customer, now);
      const outside = tool.inScope?.(ctx, parsed.data as never), p = outside ? null : tool.prepare!(ctx, parsed.data as never);
      const why = outside ?? (p && !p.ok ? p.reason : null);
      if (why) {
        await db.batch([
          db.prepare("UPDATE tasks SET tool_calls = tool_calls + 1, last_step = ?3 WHERE id = ?1 AND desk = ?2").bind(task.id, r.desk, now),
          entry(db, { desk: r.desk, task: task.id, who: "agent", whoDetail: "Assistant", what: "refused_rule", sentence: `Refused by a rule: ${why}`, record: about, detail: { tool: r.tool, args: r.args } }, now),
        ]);
        return { ok: false, why };
      }
      for (const c of waiting) await replaceWaiting(db, r.desk, c, now);
      task = await settle(db, r.desk, task.id, cards, now); // the next round, so replaced cards count toward the five
    }
  }
  if (task && task.state !== "left" && task.toolCalls >= LIMITS.toolCalls) await moveTask(db, task, ["working", "paused", "waiting"], "left", `Left ticket ${about} for a person`, now, "limit");
  if (task && (task.state === "left" || task.toolCalls >= LIMITS.toolCalls)) return { ok: false, why: "limit" };
  // A chat that went quiet paused its task. The customer coming back carries it on.
  if (task?.state === "paused") {
    await moveTask(db, task, ["paused"], "working", "The chat went on", now);
    task = await taskOf(db, r.desk, task.id);
  }
  const fresh = !task;
  task ??= await openTask(db, { desk: r.desk, about, scope: r.customer, startedBy: "page", source: "live" }, now);
  if (!task) return { ok: false, why: "already_waiting" };

  // A card for the customer runs out in 15 minutes; a late request waits until the first appointment on it starts.
  let hours = LIMITS.cardMinutes / 60;
  const late = r.tool.startsWith("late_");
  if (late) {
    const c = await contextOf(db, b, r.desk, r.customer, now);
    const starts = refs.map((x) => bookingFrom(c.records, x)?.start ?? 0);
    hours = Math.max(0, Math.min(...starts) - now) / 3600;
  }
  const out = await callTool(gateFor(db, b, now, hours), { desk: r.desk, taskId: task.id, tool: r.tool, args: r.args, caller: { kind: "agent", id: "assistant", label: "Assistant" } }, now);
  if (!out.ok || !out.changeId) {
    if (fresh) await moveTask(db, task, ["working"], "finished", "Nothing to ask", now);
    return { ok: false, why: out.text };
  }
  await moveTask(db, (await taskOf(db, r.desk, task.id))!, ["working"], "waiting", "Waiting for a yes", now);
  return { ok: true, changeId: out.changeId, taskId: task.id, approver: late ? "staff" : "customer" };
}
