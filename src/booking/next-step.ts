// What follows a card (SPEC 4.3). A booking has no reply to a customer, so sample 4's eight rules don't apply; this is our own table.
import type { NextStep } from "../shared/next-step.ts";

export const nextCard: NextStep = ({ others, state }) => {
  if (state === "working" || state === "finished" || state === "left" || others.length === 0 || others.includes("waiting")) return "stay";
  if (others.includes("done")) return "finished";
  if (others.includes("rejected") || others.includes("expired")) return "finished"; // declined or ran out: nothing changed
  return "new_round"; // turned down ("Choose another time") or out of date: new times, then a new card
};
