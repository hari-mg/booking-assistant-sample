// What the demo's staff side and the salon's own staff page both show: a message as staff read it, a late request, an opened appointment, the day grid.
import { colorOf, html, icon } from "./dom.js";
import { clock, line, local, longDay, minuteOfDay, setFor, shortDay, staffName, tapLabel, view as written } from "./words.js";

export const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const hourLabel = (m) => `${(Math.floor(m / 60) % 12) || 12} ${m < 720 ? "am" : "pm"}`;

/** `level`: how deep the headings here sit on the page that shows them. */
export function parts(config, level = 4) {
  const b = config.business;
  const inLanguage = (set) => ({ set, words: config.words[set], names: config.names[set], business: b, languageNames: config.languageNames });
  const english = inLanguage("en");

  /** Where an appointment sits in its day, in percent of the open hours. */
  function block(open, close, start, end) {
    const span = close - open, min = (utc) => minuteOfDay(b.zone, utc);
    return { y: ((min(start) - open) / span) * 100, h: ((min(end) - min(start)) / span) * 100, minutes: min(end) - min(start) };
  }

  /** What the assistant's message says, in one paragraph. */
  function plain(message, v) {
    const out = written(message, v);
    const cards = out.swap ? [`${out.swap.old}: ${out.swap.from.map((c) => `${c.head}, ${c.day}, ${c.time}`).join("; ")}`, `${out.swap.neu}: ${out.swap.to.map((c) => `${c.head}, ${c.day}, ${c.time}`).join("; ")}`] : out.cards.map((c) => `${c.head}, ${c.day}, ${c.time}, ${c.who}${c.refLine ? `. ${c.refLine}` : ""}`);
    const slots = out.buttons.filter((x) => x.look === "slot").map((x) => `${x.label} ${x.with}`);
    return [...out.text.map((t) => (/[\p{P}]$/u.test(t) ? t : `${t}:`)), ...cards, slots.join(", ")].filter(Boolean).join(" ");
  }
  /** One message as staff read it: in English, with the customer's own language under it. `who` and `look`: whose reply it is, and its box. */
  function said(m, chat, who, look = "") {
    const theirs = chat.language === "en" ? null : inLanguage(setFor(chat.language, chat.letters));
    if (m.who === "assistant" && m.out.kind === "answer") {
      const from = m.out.parts.map((p) => `From ${p.title}: “${p.quote}”`);
      return html`<div class="pair as"><p>${theirs ? from.join(" ") : plain(m.out, english)}</p><p dir="auto"${theirs ? html` lang="${chat.language}"` : ""}>${theirs ? plain(m.out, theirs) : from.join(" ")}</p></div>`;
    }
    if (m.who === "assistant") return html`<div class="pair as"><p>${plain(m.out, english)}</p>${theirs ? html`<p lang="${chat.language}" dir="auto">${plain(m.out, theirs)}</p>` : ""}</div>`;
    if (m.who === "staff") return html`<div class="pair st${look}"><p><b>${who}:</b> ${m.english ?? m.text}</p>${m.english && m.english !== m.text ? html`<p lang="${chat.language}" dir="auto">${m.text}</p>` : ""}</div>`;
    const own = m.input ? tapLabel(m.input, theirs ?? english) : m.text, translated = m.input ? tapLabel(m.input, english) : m.english;
    const missing = theirs && !m.input && !m.english ? (m.untranslated === "budget" ? "Not translated: today's AI budget is used" : "Not translated") : "";
    return html`<div class="pair"><p dir="auto"><b>${chat.name}:</b> ${translated || own}</p>${translated && translated !== own ? html`<p lang="${chat.language}" dir="auto">${own}</p>` : ""}${missing ? html`<p>${missing}</p>` : ""}</div>`;
  }

  /** A change less than 24 hours away, which needs a yes. */
  function request(r, off) {
    const late = r.items.map((i) => line(english, i)).join("; ");
    return html`<section class="req" aria-label="Change to approve"><h${level}>Change to approve</h${level}>
      <p>${r.name} asks to ${r.kind === "move" ? "move" : "cancel"}: ${late}. That is less than 24 hours away.</p>
      ${r.kind === "move" ? html`<div class="swap">${[["Now", r.items], ["New", r.to]].map(([label, items]) => html`<div><span>${label}</span>${items.map((i) => html`<div class="blk ${colorOf(b, i.staff)}"><b class="num">${clock(english, i.start)}</b><span>${shortDay(english, local(b.zone, i.start).date)}, with ${staffName(english, i.staff)}</span></div>`)}</div>`)}</div>` : ""}
      <div class="two"><button class="go" data-a="yes" data-v="${r.change}"${off ? html` disabled` : ""}>Approve</button><button class="plain" data-a="no" data-v="${r.change}"${off ? html` disabled` : ""}>Decline</button></div></section>`;
  }

  /** An appointment opened from the diary. `x.person`: whose column it is in. `slots`: the times it can move to, once asked for. `sure`: a question to answer before it is canceled. */
  function panel(x, { slots, date, off, sure }) {
    const testing = x.service === b.patchTest;
    const past = x.start <= Date.now() / 1000;
    return html`<section class="panel" aria-label="Appointment" tabindex="-1"><p><b>${x.name}</b>: ${line(english, { ...x, staff: x.person })}. Reference ${x.ref}.${testing ? (x.result ? html`<br>Patch test result: <b>${x.result === "clear" ? "Clear" : "Reaction"}</b>.` : html`<br>A color needs this result.`) : ""}</p>
      ${slots?.length ? html`<p>Pick a new time.</p>` : ""}
      ${sure ? html`<p>${sure}</p>` : ""}
      <div class="two">${sure ? html`<button class="plain" data-a="scy"${off ? html` disabled` : ""}>Yes, cancel</button><button class="plain" data-a="scn">Keep it</button>` : slots
        ? (slots.length ? slots.map((o) => html`<button class="blk ${colorOf(b, o.staff)}" data-a="st" data-v="${o.staff}|${o.start}"${off ? html` disabled` : ""}><b class="num">${clock(english, o.start)}</b><span>${local(b.zone, o.start).date === date ? "" : `${longDay(english, local(b.zone, o.start).date)}, `}with ${staffName(english, o.staff)}</span></button>`) : html`<p>No other time is free.</p>`)
        : html`${testing && !x.result ? html`<button class="go" data-a="clear">Clear</button><button class="plain" data-a="react">Reaction</button>` : ""}${past ? "" : html`<button class="plain" data-a="smv">Move</button><button class="plain" data-a="scx">Cancel appointment</button>`}`}
        <button class="x" data-a="open1" data-v="${x.ref}" aria-label="Close appointment">${icon("shut")}</button></div></section>`;
  }

  return { english, block, plain, said, request, panel };
}
