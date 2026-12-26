// The engine's messages carry no words (SPEC 4.10). This writes them for the website, the way src/wa/render.ts does for WhatsApp.
// No page and no network here, so tests run it directly. `voice`: { set, words, names (the business's words in that set), business, languageNames }.

const LOCALE = { en: "en-US", es: "es", ar: "ar-u-nu-latn", hi: "hi-u-nu-latn", ta: "ta-u-nu-latn", "hi-latin": "en-GB", "ta-latin": "en-GB" };
export const setFor = (language, letters) => (letters === "latin" && (language === "hi" || language === "ta") ? `${language}-latin` : language);

const format = new Map();
const formatter = (locale, options) => {
  const key = `${locale} ${JSON.stringify(options)}`;
  if (!format.has(key)) format.set(key, new Intl.DateTimeFormat(locale, options));
  return format.get(key);
};
const noon = (date) => new Date(`${date}T12:00:00Z`);
export const longDay = (v, date) => formatter(LOCALE[v.set], { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(noon(date));
export const shortDay = (v, date) => formatter(LOCALE[v.set], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(noon(date));
export const weekDay = (v, date) => formatter(LOCALE[v.set], { weekday: "short", timeZone: "UTC" }).format(noon(date));
export const monthDay = (v, date) => formatter(LOCALE[v.set], { day: "numeric", month: "short", timeZone: "UTC" }).format(noon(date));
/** A moment's date and clock time at the business, as "YYYY-MM-DD", hours and minutes. */
export function local(zone, utc) {
  const p = Object.fromEntries(formatter("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(utc * 1000)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}
/** Minutes since midnight by the business's clock, so the diary is right on the days the clocks change. */
export const minuteOfDay = (zone, utc) => { const t = local(zone, utc); return t.hour * 60 + t.minute; };
export function clock(v, utc) {
  const { hour, minute } = local(v.business.zone, utc);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? v.words.am : v.words.pm}`;
}
export const money = (v, amount) => (amount ? new Intl.NumberFormat(LOCALE[v.set], { style: "currency", currency: v.business.currency, maximumFractionDigits: 0 }).format(amount) : v.words.free);

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, key) => String(values[key] ?? whole));
export const staffName = (v, id) => v.business.staff.find((s) => s.id === id)?.name ?? id;
export const serviceName = (v, id) => v.names[id] ?? v.business.services.find((s) => s.id === id)?.name ?? id;
const service = (v, id) => v.business.services.find((s) => s.id === id);
const colorService = (v) => v.business.services.find((s) => s.needsPatchTest)?.id;
const zone = (v) => v.names.zone;

/** The same moment by the visitor's own clock, when that differs from the business's (SPEC 4.2). `v.viewer` is the visitor's zone. */
function theirTime(v, utc) {
  if (!v.viewer) return "";
  const here = local(v.business.zone, utc), there = local(v.viewer, utc);
  if (here.date === there.date && here.hour === there.hour && here.minute === there.minute) return "";
  return `${here.date === there.date ? "" : `${shortDay(v, there.date)}${v.set === "ar" ? "\u060c " : ", "}`}${clock({ ...v, business: { ...v.business, zone: v.viewer } }, utc)} ${v.words.web.yourTime}`;
}

/** One appointment as a card shows it. */
export function card(v, item, withRef = false) {
  const s = service(v, item.service), date = local(v.business.zone, item.start).date;
  const comma = v.set === "ar" ? "\u060c " : ", ", price = money(v, s?.price ?? 0);
  return {
    staff: item.staff, ref: withRef ? item.ref : "",
    head: `${serviceName(v, item.service)}${comma}${v.set === "ar" ? `\u2066${price}\u2069` : price}`, time: clock(v, item.start), day: `${longDay(v, date)}${comma}${zone(v)}`, yours: theirTime(v, item.start),
    who: `${v.words.withWho} ${staffName(v, item.staff)}${comma}${s?.minutes ?? 0} ${v.words.minutes}`, refLine: withRef ? `${v.words.reference}: ${item.ref}` : "",
  };
}
/** The same in one line, for the staff side and the log of a chat. */
export const line = (v, item) => `${serviceName(v, item.service)} ${v.words.withWho} ${staffName(v, item.staff)}, ${shortDay(v, local(v.business.zone, item.start).date)}, ${clock(v, item.start)}`;

const button = (action, value, label, more = {}) => ({ action, value, label, ...more });
const person = (v) => button("person", "", v.words.person);
export const beginButtons = (v) => [button("book", v.names.quickService, v.names.quickBook, { look: "go" }), button("ask", "", v.words.ask), button("mine", "", v.words.web.mine)];
const slotButton = (v, slot, moving) => button("time", moving ? `${slot.staff}|${slot.start}|${moving}` : `${slot.staff}|${slot.start}`, clock(v, slot.start), { look: "slot", staff: slot.staff, with: `${v.words.withWho} ${staffName(v, slot.staff)}` });

/** What one message shows: its sentences, cards, quotes and buttons. */
export function view(out, v) {
  const w = v.words, m = { text: [], cards: [], quotes: [], buttons: [], after: [], swap: null, days: null };
  const card1 = (item, ref) => card(v, item, ref);
  const dayOf = (start) => local(v.business.zone, start).date;
  switch (out.kind) {
    case "hello": m.text.push(fill(w.hello, { name: v.business.name })); m.buttons = beginButtons(v); break;
    // WhatsApp's own two. The staff side and the phone read them here; the website's chat never has them.
    case "notice": m.text.push(w.leaving.notice); break;
    case "leave":
      m.text.push(w.leaving.question, w.leaving.what, ...(out.items.length ? [w.leaving.canceled] : []));
      m.cards = out.items.map((i) => card1(i));
      m.buttons = [button("erase", out.code, w.leaving.erase, { look: "even" }), button("keep_data", "", w.leaving.keep, { look: "even" })];
      break;
    case "services":
      m.text.push(w.servicesBody);
      m.buttons = v.business.services.filter((s) => s.id !== v.business.patchTest).map((s) => button("book", s.id, `${serviceName(v, s.id)}, ${money(v, s.price)}`));
      break;
    case "ask": m.text.push(w.askBody); m.buttons = [button("suggested", "patch_test", w.s1), button("suggested", "wedding", w.s2)]; break;
    case "pick_language": m.text.push(w.pickLanguage); m.buttons = Object.entries(v.languageNames ?? {}).map(([code, name]) => button("language", code, name)); break;
    case "times": {
      const heading = out.note === "taken" ? w.taken : out.note === "new_time" ? w.newTime : out.note === "nearest" ? w.nearest : w.offer;
      const first = out.slots[0];
      m.text.push(first ? `${longDay(v, dayOf(first.start))}. ${heading}` : heading);
      m.buttons = [...out.slots.map((s) => slotButton(v, s, out.moving)), out.moving ? button("move", out.moving, w.more) : button("more", "", w.more)];
      break;
    }
    case "days":
      m.text.push(`${longDay(v, out.date)}. ${w.web.pickTime}`);
      // Four days in one row (DESIGN.md); the chosen one is second, so pressing the last shows what comes after it.
      m.days = { label: w.web.days, list: out.free.slice(Math.max(0, Math.min(out.free.indexOf(out.date) - 1, out.free.length - 4))).slice(0, 4).map((d) => button("day", d, weekDay(v, d), { date: monthDay(v, d), on: d === out.date })) };
      m.buttons = out.slots.map((s) => slotButton(v, s, ""));
      break;
    case "card":
      if (out.late) m.text.push(w.late);
      m.cards = out.items.map((i) => card1(i));
      m.after.push(...(out.late ? [w.nosend] : [w.rule, w.safe]));
      m.buttons = [out.late ? button("send", "", w.send, { look: "go" }) : button("confirm", out.changeId, w.confirm, { look: "go" }), button("other", "", w.other)];
      break;
    case "move_card":
      if (out.late) m.text.push(w.late);
      m.swap = { old: w.old, neu: w.neu, from: out.from.map((i) => card1(i)), to: out.to.map((i) => card1(i)) };
      m.after.push(...(out.late ? [w.nosend] : [w.rule, w.safe]));
      m.buttons = [out.late ? button("send", "", w.send, { look: "go" }) : button("confirm", out.changeId, w.confirm, { look: "go" }), button("other", "", w.other)];
      break;
    case "cancel_card":
      m.text.push(out.late ? w.late : w.cancelQ);
      m.cards = out.items.map((i) => card1(i));
      if (out.late) m.after.push(w.nosend);
      // Neither answer is filled: the page doesn't push (agreed 2026-12-23).
      m.buttons = [out.late ? button("send", "", w.send, { look: "even" }) : button("confirm", out.changeId, w.yesCancel, { look: "even" }), button("keep", "", w.keep, { look: "even" })];
      break;
    case "done": {
      m.text.push({ booked: w.booked, moved: w.moved, cancelled: w.cancelled, moved_by_staff: w.smoved, cancelled_by_staff: w.scancelled }[out.what]);
      const gone = out.what === "cancelled" || out.what === "cancelled_by_staff";
      if (out.what === "booked" || out.what === "moved") {
        const day = formatter(LOCALE[v.set], { weekday: "long", timeZone: "UTC" }).format(noon(dayOf(out.items[0].start)));
        m.text[0] = `${m.text[0]} ${fill(w.web.see, { day })}`;
      }
      m.cards = out.items.map((i) => card1(i, !gone));
      m.buttons = gone
        ? [button("book", v.names.quickService, v.names.quickBook)]
        : [...out.items.map((i) => button("calendar", i.ref, w.web.calendar, { of: i.ref })), button("mine", "", w.web.mine)];
      break;
    }
    case "mine":
      m.text.push(out.items.length ? w.mine : w.say.no_appointments);
      m.cards = out.items.map((i) => card1(i, true));
      m.buttons = out.items.length
        ? out.items.flatMap((i) => [button("move", i.ref, w.move, { of: i.ref }), button("cancel", i.ref, w.web.cx, { of: i.ref })])
        : [button("book", v.names.quickService, v.names.quickBook, { look: "go" })];
      break;
    case "answer":
      for (const p of out.saved && w.saved[out.saved] ? [{ ...out.parts[0], text: w.saved[out.saved] }] : out.parts) {
        m.text.push(p.text);
        m.quotes.push({ quote: p.quote, title: p.title });
      }
      if (out.saved === "patch_test" && colorService(v)) m.buttons = [button("book", colorService(v), w.web.bookColor)];
      break;
    case "reminder": m.text.push(w.reminder); m.cards = out.items.map((i) => card1(i, true)); break;
    case "say":
      m.text.push(fill(w.say[out.key] ?? "", { hours: out.hours ?? "", replyHours: v.names.replyHours }));
      if (out.key === "offer_person") m.buttons = [person(v)];
      break;
  }
  return m;
}

/** What the customer's own press reads as, in their bubble. */
export function tapLabel(input, v) {
  if (input.kind !== "tap") return input.kind === "text" ? input.text : "";
  const w = v.words, value = input.value ?? "";
  switch (input.action) {
    case "book": {
      const [id, staff] = value.split("|");
      if (staff) return `${serviceName(v, id)}${v.set === "ar" ? "\u060c " : ", "}${w.withWho} ${staffName(v, staff)}`;
      return id === v.names.quickService ? v.names.quickBook : serviceName(v, id);
    }
    case "time": { const [staff, at] = value.split("|"); return `${clock(v, Number(at))}, ${staffName(v, staff)}`; }
    case "more": return w.more;
    case "day": return /^\d{4}-\d{2}-\d{2}$/.test(value) ? shortDay(v, value) : w.more;
    case "confirm": return w.confirm;
    case "other": return w.other;
    case "send": return w.send;
    case "keep": return w.keep;
    case "erase": return w.leaving.erase;
    case "keep_data": return w.leaving.keep;
    case "mine": return w.web.mine;
    case "one": return w.appointmentsTitle;
    case "move": return w.move;
    case "cancel": return w.web.cx;
    case "ask": return w.ask;
    case "suggested": return value === "patch_test" ? w.s1 : w.s2;
    case "person": return w.person;
    case "language": return v.languageNames?.[value] ?? value;
    default: return input.action;
  }
}

// A card the customer has yet to answer. A question, or staff changing some other appointment, leaves it open (DESIGN.md).
const CARDS = new Set(["card", "move_card", "cancel_card"]);
const refs = (out) => [...(out.items ?? []), ...(out.from ?? [])].map((i) => i.ref);
const beside = (card, out) => CARDS.has(card?.kind) && (out.kind === "answer" || (out.kind === "done" && !refs(out).some((r) => refs(card).includes(r))));
// A later message of these kinds is a new step: the buttons before it no longer work.
const STEPS = new Set(["hello", "services", "ask", "pick_language", "times", "days", "card", "move_card", "cancel_card", "done", "mine", "answer"]);
// And these end the step before them without offering another.
const ENDS = new Set(["kept", "expired", "sent", "time_gone", "changed", "started", "closed"]);
/** Which messages' buttons still work (SPEC 4.5): the newest step's, past anything to or from staff, and any offer of a person after it. */
export function liveSeqs(messages) {
  const live = new Set();
  let step = null, open = null, offers = [], person = 0;
  for (const m of messages) {
    const out = m.who === "assistant" ? m.out : null;
    if (!out) continue;
    if (beside(open, out)) offers.push(m.seq);
    else if (STEPS.has(out.kind)) { step = m.seq; open = out; offers = []; }
    else if (out.kind === "say" && ENDS.has(out.key)) { step = null; open = null; offers = []; }
    else if (out.kind === "say" && out.key === "offer_person") { offers = [...offers.filter((x) => x !== person), m.seq]; person = m.seq; } // one offer, the newest
  }
  if (step !== null) live.add(step);
  for (const s of offers) live.add(s);
  return live;
}
