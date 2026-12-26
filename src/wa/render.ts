// The engine's messages as WhatsApp's: text, reply buttons (3 at most, 20 characters) and lists (10 rows at most, 24 characters) (SPEC 4.6).
// Ids are "action|value", read back by incoming.ts. Limits read from Meta's interactive message pages; a test checks every label in every set.
import type { Business } from "../booking/business.ts";
import { toLocal } from "../booking/time.ts";
import type { Slot } from "../booking/rules.ts";
import type { Item, Language, Out } from "../chat/types.ts";
import { clock, longDay, money, shortDay, type BusinessWords } from "../words/format.ts";
import { LANGUAGE_NAMES, type Phrases, type SetName } from "../words/phrases.ts";

export interface Voice { set: SetName; words: Phrases; business: Business; names: Record<SetName, BusinessWords>; now: number; /** The app's own address. */ site: string }
export interface Button { type: "reply"; reply: { id: string; title: string } }
export interface Row { id: string; title: string; description?: string }
export type Interactive =
  | { type: "button"; body: { text: string }; action: { buttons: Button[] } }
  | { type: "list"; body: { text: string }; action: { button: string; sections: { title: string; rows: Row[] }[] } };
export type Payload = { type: "text"; text: { body: string } } | { type: "interactive"; interactive: Interactive };

const TEXT = 4096, BODY = 1024;
const cut = (s: string, n: number) => { const c = [...s]; return c.length <= n ? s : `${c.slice(0, n - 1).join("")}…`; };

export const text = (body: string): Payload[] => {
  const c = [...body], out: Payload[] = [];
  for (let i = 0; i < c.length; i += TEXT) out.push({ type: "text", text: { body: c.slice(i, i + TEXT).join("") } });
  return out;
};
type Pair = [id: string, title: string];
/** A body too long for a button message goes first as plain text. */
function buttons(body: string, list: Pair[]): Payload[] {
  const long = [...body].length > BODY, said = long ? body.slice(body.lastIndexOf("\n") + 1) || "…" : body;
  return [...(long ? text(body.slice(0, body.lastIndexOf("\n"))) : []), { type: "interactive", interactive: { type: "button", body: { text: cut(said, BODY) }, action: { buttons: list.map(([id, title]) => ({ type: "reply", reply: { id, title: cut(title, 20) } })) } } }];
}
/** Every list carries a row for a person (SPEC 4.5), so the others share nine. */
function rows(v: Voice, body: string, open: string, sections: { title: string; rows: Row[] }[]): Payload[] {
  let left = 9;
  const fitted = sections.map((s) => { const r = s.rows.slice(0, left); left -= r.length; return { title: cut(s.title, 24), rows: r.map((x) => ({ id: x.id, title: cut(x.title, 24), ...(x.description ? { description: cut(x.description, 72) } : {}) })) }; }).filter((s) => s.rows.length);
  const last = fitted.at(-1) ?? { title: cut(v.words.person, 24), rows: [] };
  if (!fitted.length) fitted.push(last);
  last.rows.push({ id: "person", title: cut(v.words.person, 24) });
  return [{ type: "interactive", interactive: { type: "list", body: { text: cut(body, TEXT) }, action: { button: cut(open, 20), sections: fitted } } }];
}

const lines = (...l: (string | false | undefined)[]) => l.filter(Boolean).join("\n");
const own = (v: Voice) => v.names[v.set];
const service = (v: Voice, id: string) => own(v)[id] ?? v.business.services.find((s) => s.id === id)?.name ?? id;
const person = (v: Voice, id: string) => v.business.staff.find((s) => s.id === id)?.name ?? id;
const dateOf = (v: Voice, utc: number) => toLocal(v.business.zone, utc).date;
const at = (v: Voice, utc: number) => clock(v.set, v.business.zone, utc);
const describe = (v: Voice, i: Item) => `${service(v, i.service)} ${v.words.withWho} ${person(v, i.staff)}, ${longDay(v.set, dateOf(v, i.start))}, ${at(v, i.start)}`;
const priced = (v: Voice, i: Item) => {
  const s = v.business.services.find((x) => x.id === i.service);
  return s ? `${describe(v, i)} (${s.minutes} ${v.words.minutes}, ${money(v.set, v.business.currency, s.price)})` : describe(v, i);
};
const listed = (v: Voice, items: Item[], full = false) => items.map((i) => lines(full ? priced(v, i) : describe(v, i), `${v.words.reference}: ${i.ref}`)).join("\n\n");

function times(v: Voice, o: Extract<Out, { kind: "times" }>): Payload[] {
  const w = v.words, note = o.note === "taken" ? w.taken : o.note === "nearest" ? w.nearest : o.note === "new_time" ? w.newTime : "";
  const id = (s: Slot) => `time|${s.staff}|${s.start}${o.moving ? `|${o.moving}` : ""}`, more: Pair = [o.moving ? `move|${o.moving}` : "more", w.more];
  const days = [...new Set(o.slots.map((s) => dateOf(v, s.start)))];
  const head = lines(note, `${service(v, o.service)}. ${days.length === 1 ? `${longDay(v.set, days[0]!)}. ` : ""}${note ? "" : `${w.offer} `}(${own(v).zone})`);
  if (days.length > 1)
    return rows(v, head, w.seeTimes, [{ title: w.timesTitle, rows: [...o.slots.map((s) => ({ id: id(s), title: `${shortDay(v.set, dateOf(v, s.start))}, ${at(v, s.start)}`, description: person(v, s.staff) })), { id: more[0], title: more[1] }] }]);
  return buttons(lines(head, o.slots.map((s) => `${at(v, s.start)} ${w.withWho} ${person(v, s.staff)}`).join("\n")), [...o.slots.slice(0, 2).map((s): Pair => [id(s), at(v, s.start)]), more]);
}

function card(v: Voice, o: Extract<Out, { kind: "card" | "move_card" | "cancel_card" }>): Payload[] {
  const w = v.words, keep: Pair = ["keep", w.keep];
  const ask: Pair[] = o.late ? [["send", w.send], keep] : [];
  const after = o.late ? lines(w.late, w.nosend) : lines(w.rule, w.safe);
  if (o.kind === "card") return buttons(lines(w.card, listed(v, o.items, true), "", after), o.changeId ? [[`confirm|${o.changeId}`, w.confirm], ["other", w.other]] : ask);
  if (o.kind === "move_card")
    return buttons(lines(`${w.old}:`, o.from.map((i) => describe(v, i)).join("\n"), `${w.neu}:`, listed(v, o.to), "", after), o.changeId ? [[`confirm|${o.changeId}`, w.confirm], ["other", w.other], keep] : ask);
  return buttons(lines(w.cancelQ, listed(v, o.items), "", o.late ? after : ""), o.changeId ? [[`confirm|${o.changeId}`, w.yesCancel], keep] : ask);
}

/** What someone hears whose data is gone. It is sent and not kept, so it is no `Out`. `canceled`: how many appointments went with it. */
export const goodbye = (w: Phrases, canceled: number): Payload[] => text(lines(canceled > 1 ? w.leaving.doneMany : canceled ? w.leaving.doneOne : w.leaving.done) + `\n\n${w.leaving.again}`);

export function render(o: Out, v: Voice): Payload[] {
  const w = v.words;
  switch (o.kind) {
    case "hello": return buttons(w.hello.replace("{name}", v.business.name), [[`book|${own(v).quickService}`, own(v).quickBook], ["ask", w.ask], ["person", w.person]]);
    case "notice": return text(`${w.leaving.notice}\n\n${w.leaving.privacy}\n${v.site.replace(/^https?:\/\//, "")}/privacy`);
    case "leave": {
      const goes = o.items.length ? `\n\n${w.leaving.canceled}\n${o.items.map((i) => describe(v, i)).join("\n")}` : "";
      return buttons(`${w.leaving.question}\n\n${w.leaving.what}${goes}`, [[`erase|${o.code}`, w.leaving.erase], [`keep_data|${o.code.split(".")[1]}`, w.leaving.keep]]);
    }
    case "services": {
      const test = v.business.rules.patchTest?.service; // booked with its color, not by itself from a list
      return rows(v, w.servicesBody, w.seeServices, [{ title: w.servicesTitle, rows: v.business.services.filter((s) => s.id !== test).map((s) => ({ id: `book|${s.id}`, title: service(v, s.id), description: `${s.minutes} ${w.minutes}, ${money(v.set, v.business.currency, s.price)}` })) }]);
    }
    case "ask": return buttons(w.askBody, [["suggested|patch_test", w.s1], ["suggested|wedding", w.s2], ["person", w.person]]);
    case "pick_language": return rows(v, w.pickLanguage, w.seeList, [{ title: w.pickLanguage, rows: (Object.keys(LANGUAGE_NAMES) as Language[]).map((l) => ({ id: `language|${l}`, title: LANGUAGE_NAMES[l] })) }]);
    case "times": return times(v, o);
    case "days": {
      const later = o.free.filter((d) => d !== o.date), next = [...later.filter((d) => d > o.date), ...later.filter((d) => d < o.date)].slice(0, 3);
      return rows(v, lines(`${service(v, o.service)}. ${longDay(v.set, o.date)}. (${own(v).zone})`), w.seeTimes, [
        { title: w.timesTitle, rows: o.slots.slice(0, 9 - next.length).map((s) => ({ id: `time|${s.staff}|${s.start}`, title: at(v, s.start), description: person(v, s.staff) })) },
        { title: w.daysTitle, rows: next.map((d) => ({ id: `day|${d}`, title: shortDay(v.set, d) })) },
      ]);
    }
    case "card": case "move_card": case "cancel_card": return card(v, o);
    case "done": return text(lines({ booked: w.booked, moved: w.moved, cancelled: w.cancelled, moved_by_staff: w.smoved, cancelled_by_staff: w.scancelled }[o.what], listed(v, o.items)));
    case "mine": {
      if (!o.items.length) return text(w.say.no_appointments);
      const [only] = o.items;
      if (o.items.length === 1) return buttons(lines(w.mine, listed(v, o.items)), [[`move|${only!.ref}`, w.move], [`cancel|${only!.ref}`, w.cancel], ["person", w.person]]);
      return rows(v, w.mine, w.seeList, [{ title: w.appointmentsTitle, rows: o.items.map((i) => ({ id: `one|${i.ref}`, title: `${shortDay(v.set, dateOf(v, i.start))}, ${at(v, i.start)}`, description: `${service(v, i.service)} ${w.withWho} ${person(v, i.staff)}` })) }]);
    }
    case "reminder": {
      const [first] = o.items;
      return buttons(lines(w.reminder, listed(v, o.items)), [[`move|${first!.ref}`, w.move], [`cancel|${first!.ref}`, w.cancel], ["person", w.person]]);
    }
    case "answer": return text(o.parts.map((p) => lines((o.saved && w.saved[o.saved as keyof Phrases["saved"]]) || p.text, "", `“${cut(p.quote, 600)}”`, p.title)).join("\n\n"));
    case "say": {
      const said = w.say[o.key].replace("{hours}", String(o.hours ?? 1)).replace("{replyHours}", own(v).replyHours);
      return o.key === "offer_person" || o.key === "paused" ? buttons(said, [["person", w.person]]) : text(said);
    }
  }
}
