// What follows each decision (SPEC 2.3): the first rule that fits applies, looking only at the current round.
// This is sample 4's rule. A sample with a different sheet passes its own function to `settle`.
export type TaskState = "working" | "paused" | "waiting" | "finished" | "stopped" | "left";
export type Next = "stay" | "finished" | "left" | "new_round";
/** `others`: the states of every change in this round that isn't the reply. `reply`: the newest reply's state, or null. */
export interface Round { others: string[]; reply: string | null; state: TaskState }
export type NextStep = (r: Round) => Next;

export const nextStep: NextStep = ({ others, reply, state }) => {
  if (state === "working" || state === "finished" || state === "left") return "stay";
  if (others.includes("waiting")) return "stay"; // 1
  if (reply === "done") return "finished"; // 2
  if (others.includes("sent_back") || reply === "sent_back") return "new_round"; // 3
  if (others.includes("expired") || reply === "expired" || reply === "rejected") return "left"; // 4: a person writes to the customer
  if (reply === "out_of_date") return "new_round"; // 5
  if (reply === "waiting") return "stay"; // 6
  return state === "stopped" ? "left" : "stay"; // 7 and 8: no reply was written
};
