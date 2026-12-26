// What goes into the chat and what comes out. Out messages carry no words: each channel writes them in the customer's language.
import type { Slot } from "../booking/rules.ts";

export type Channel = "web" | "wa";
export const LANGUAGES = ["en", "es", "ar", "hi", "ta"] as const;
export type Language = (typeof LANGUAGES)[number];
export type Letters = "own" | "latin";
export type Status = "assistant" | "waiting" | "staff" | "closed";

export const ACTIONS = ["book", "time", "more", "day", "confirm", "other", "send", "keep", "mine", "one", "move", "cancel", "ask", "suggested", "person", "language"] as const;
/** The two answers to "Delete your data?" (SPEC 4.12). Only WhatsApp sends them: a website visitor has "Start again". */
export const LEAVING = ["erase", "keep_data"] as const;
export type Action = (typeof ACTIONS)[number] | (typeof LEAVING)[number];
export type Input = { kind: "text"; text: string } | { kind: "tap"; action: Action; value?: string } | { kind: "media" };

export interface Item { ref: string; service: string; staff: string; start: number }
export interface Part { text: string; quote: string; title: string }
export type Say =
  | "too_long" | "typed_limit" | "paused" | "not_understood" | "offer_person" | "languages" | "other" | "cant_read"
  | "closed_day" | "impossible_date" | "past_date" | "too_far" | "no_times" | "not_found" | "no_appointments" | "kept" | "expired" | "started"
  | "sent" | "declined" | "time_gone" | "changed" | "already_waiting" | "limit" | "not_in_documents" | "document_limit"
  | "wait" | "back" | "closed" | "not_translated" | "ask_proof" | "no_match" | "proved" | "daily_limit" | "data_kept";
export type Out =
  | { kind: "hello" }
  | { kind: "notice" }                              // WhatsApp only: an AI answers, staff can read this, and where the privacy page is
  | { kind: "leave"; code: string; items: Item[] }  // delete my data? `items`: the appointments that go with it
  | { kind: "services" }
  | { kind: "ask" }
  | { kind: "pick_language" }
  // `moving`: these are times to move that appointment to, sent with a notice. A tap sends "staff|start|ref", and "More times" is its Move button.
  | { kind: "times"; service: string; slots: Slot[]; note?: "taken" | "new_time" | "nearest"; moving?: string }
  | { kind: "days"; service: string; date: string; slots: Slot[]; free: string[] }
  | { kind: "card"; changeId: string | null; late: boolean; items: Item[] }          // no changeId: nothing is asked until "Send request"
  | { kind: "move_card"; changeId: string | null; late: boolean; from: Item[]; to: Item[] }
  | { kind: "cancel_card"; changeId: string | null; late: boolean; items: Item[] }
  | { kind: "done"; what: "booked" | "moved" | "cancelled" | "moved_by_staff" | "cancelled_by_staff"; items: Item[] }
  | { kind: "mine"; items: Item[] }
  | { kind: "answer"; saved?: string; parts: Part[] }
  | { kind: "reminder"; items: Item[] }
  | { kind: "say"; key: Say; hours?: number };
