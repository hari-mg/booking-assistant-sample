// One business is one settings folder (SPEC 4.1): this shape, its documents, and nothing in code that knows its name.
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 is Sunday
/** Local clock times, "10:00" to "19:00". */
export type Span = readonly [from: string, to: string];
export interface Service {
  id: string; name: string; minutes: number;
  cleanUp: number;              // minutes held after the customer leaves, 0 for none
  price: number;                // whole units of the business's currency, 0 for free
  staff: readonly string[];     // who does it
  needsPatchTest?: true;
}
export interface Staff { id: string; name: string; hours: Partial<Record<Weekday, Span>>; breaks?: Partial<Record<Weekday, readonly Span[]>>; daysOff?: readonly string[] } // daysOff: "2027-01-15"
export interface Rules {
  gridMinutes: number;
  noticeHours: number;          // the earliest booking, from now
  aheadDays: number;            // the last day that can be booked, counted from today at the business
  freeChangeHours: number;      // the customer may move or cancel alone until this long before
  patchTest?: { service: string; hoursBefore: number; monthsValid: number; recordEarly?: boolean }; // recordEarly: a result may be recorded before the test's time
}
/** A made-up appointment already in the diary: staff id, start "HH:MM", service id, the customer's first name. */
export type ReadyMade = readonly [staff: string, at: string, service: string, name: string];
export interface Business { id: string; name: string; zone: string; currency: string; hours: Partial<Record<Weekday, Span>>; staff: readonly Staff[]; services: readonly Service[]; rules: Rules; readyMade?: readonly ReadyMade[] }
