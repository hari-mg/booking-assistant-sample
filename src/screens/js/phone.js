// The demo's phone view: what the customer typed, and exactly what the WhatsApp adapter sent to the stand-in for Meta (SPEC 4.6).
// Drawn as a phone, never as WhatsApp's own screen.
import { call, desk, open, Problem } from "./api.js";
import { giveBack, html, icon, tell } from "./dom.js";
import { setFor, tapLabel } from "./words.js";

export function createPhone(config, { repaint, changed, voice, hints }) {
  const phone = { kept: [], messages: [], pending: null, busy: false, list: "", id: null, language: null, letters: "own", fresh: null, queued: null, status: null, card: null, read: false };
  let era = 0;
  /** The phone's own chat has its own language. */
  const mine = () => {
    const v = voice();
    if (!phone.language) return v;
    const set = setFor(phone.language, phone.letters);
    return { ...v, set, words: config.words[set], names: config.names[set] };
  };
  /** Our side has deleted the chat. The phone still shows it, as a real one does, but nothing in it can be pressed any more. */
  const keep = (list) => { phone.kept = [...phone.kept, ...list.map((m) => ({ ...m, old: true }))]; };
  function take(r, shown) {
    if (!r.chat && phone.messages.length) keep(phone.messages);
    if (r.left) keep([{ who: "customer", text: shown }, ...r.left.map((sent) => ({ who: "business", sent }))]);
    Object.assign(phone, { messages: r.messages, id: r.chat, status: r.status ?? null, card: r.card ?? null });
    // A line that seemed not to go has turned up after all.
    if (phone.pending?.failed && turnedUp(phone.pending.had)) phone.pending = null;
    if (!phone.queued) Object.assign(phone, { language: r.language ?? phone.language, letters: r.letters ?? phone.letters });
  }

  async function load() {
    if (!desk.get()) return;
    const at = era, r = await call("phone?after=0");
    if (at === era) { take(r); phone.read = true; }
  }
  function reset() { era++; Object.assign(phone, { kept: [], messages: [], pending: null, busy: false, list: "", id: null, language: null, letters: "own", fresh: null, queued: null, status: null, card: null, read: false }); }

  const turnedUp = (had) => phone.messages.some((m) => m.who === "customer" && !had.has(m.seq));
  /** No reply is not the same as not arrived. */
  async function arrived(had) {
    try { await load(); } catch { return false; }
    if (had.size && !phone.id) { gone(); return true; } // it was the press that deleted everything
    return turnedUp(had);
  }
  /** The last message after a deletion is kept nowhere, so when the answer that brought it was lost, the phone says it again itself. */
  function gone() {
    const w = mine().words.leaving;
    keep([{ who: "customer", text: phone.pending?.shown ?? "" }, { who: "business", sent: { type: "text", text: { body: `${w.done}\n\n${w.again}` } } }]);
  }

  async function send(body, shown, id = crypto.randomUUID()) {
    if (phone.busy) return;
    const at = era, had = new Set(phone.messages.map((m) => m.seq));
    const unsent = phone.pending?.failed && phone.pending.id !== id ? phone.pending.body.text : "";
    Object.assign(phone, { busy: true, list: "", pending: { body, shown, had, id, failed: false } });
    repaint();
    giveBack(document.getElementById("msgw"), unsent);
    try {
      await open(config, voice().set.slice(0, 2));
      if (at !== era) return; // Start again was pressed while the demo opened
      const r = await call("phone", { ...body, id });
      if (at !== era) return;
      take(r, shown);
      phone.fresh = r.last ?? null;
      phone.pending = null;
      tell(bodyOf([...phone.kept, ...phone.messages].findLast((m) => m.who === "business")?.sent));
    } catch (e) {
      if (at !== era) return;
      if (!(e instanceof Problem)) console.error(e);
      if (e.status === 410) reset();
      else if (await arrived(had)) phone.pending = null;
      else if (e.status === 409 && !phone.id) { gone(); phone.pending = null; } // it had arrived, and nothing was held: "Delete my data" is all that leaves no trace
      if (at !== era && e.status !== 410) return;
      if (e.status === 410 || phone.pending) { phone.pending = { body, shown, had, id, failed: true, error: e.message }; tell(e.message || mine().words.web.failed); }
    }
    phone.busy = false;
    repaint();
    changed();
    if (phone.pending) return; // the customer's words stay until they have gone
    const language = phone.queued;
    phone.queued = null;
    if (language) setLanguage(language);
  }
  async function retry() {
    const p = phone.pending;
    if (!p || phone.busy) return;
    if (await arrived(p.had)) { phone.pending = null; repaint(); return changed(); }
    return send(p.body, p.shown, p.id);
  }
  /** The picker sends the choice, as picking from WhatsApp's own list would. */
  function setLanguage(language) {
    Object.assign(phone, { language, letters: "own" });
    if (phone.busy || phone.pending?.failed) phone.queued = language;
    else send({ reply: `language|${language}` }, config.languageNames[language]);
    repaint();
  }

  const bodyOf = (p) => (!p ? "" : p.type === "text" ? p.text.body : p.type === "interactive" ? p.interactive.body.text : `Template ${p.template.name}: ${p.template.components[0].parameters.map((x) => x.text).join(", ")}`);
  /** Every button and row a message offers, as [id, title, second line]. */
  const choices = (p) => (p?.type !== "interactive" ? [] : p.interactive.type === "button"
    ? p.interactive.action.buttons.map((x) => [x.reply.id, x.reply.title])
    : p.interactive.action.sections.flatMap((s) => s.rows.map((r) => [r.id, r.title, r.description])));

  function press(action, value) {
    if (action === "reply") { const [id, title] = JSON.parse(value); return send({ reply: id }, title); }
    if (action === "rows") { phone.list = value; return repaint(); }
    if (action === "retry") return retry();
  }
  function submit(input) {
    const text = input.value.trim();
    if (!text || phone.busy) return;
    input.value = input.defaultValue = "";
    send({ text }, text);
  }

  function render() {
    const v = mine(), w = v.words, list = [...phone.kept, ...phone.messages], language = v.set.slice(0, 2);
    const titles = new Map(list.filter((m) => m.who === "business").flatMap((m) => choices(m.sent).map(([id, title]) => [id, title])));
    const own = (m) => (m.input ? titles.get(m.input.value ? `${m.input.action}|${m.input.value}` : m.input.action) ?? tapLabel(m.input, v) : m.text ?? "");
    const last = list.findLastIndex((m) => !m.old && m.who === "business" && m.sent?.type === "interactive");
    const turn = (m, i) => {
      const now = i === list.length - 1 && !phone.pending ? html` tabindex="-1" data-now` : "";
      if (m.who === "customer") return html`<div class="turn me"${now}><p class="out" dir="auto">${own(m)}</p></div>`;
      // The card still open keeps its buttons after a question; while staff have the chat the assistant's two questions go.
      const p = m.sent, open = phone.card && choices(p).some(([id]) => id === `confirm|${phone.card}`);
      const offered = (i === last || open ? choices(p) : []).filter(([id]) => !(phone.status === "staff" && /^(ask|suggested)(\||$)/.test(id)));
      const rows = p?.type === "interactive" && p.interactive.type === "list", shut = rows && phone.list !== String(m.seq) + String(i);
      const held = m.status === "outside_window" ? "Not sent: more than 24 hours since the customer wrote." : m.status === "failed" ? "Not delivered." : "";
      return html`<div class="turn it"${now}><p dir="auto">${bodyOf(p).split("\n").map((t, j) => html`${j ? html`<br>` : ""}${/^\S+\/\w+$/.test(t) ? html`${t.slice(0, t.lastIndexOf("/"))}<wbr>${t.slice(t.lastIndexOf("/"))}` : t}`)}</p>${held ? html`<p class="failed">${icon("warn")}<span lang="en">${held}</span></p>` : ""}
        ${offered.length ? html`<div class="wb${rows ? " rows" : ""}">${shut
          ? html`<button data-a="rows" data-v="${String(m.seq) + String(i)}">${p.interactive.action.button}</button>`
          : offered.map(([id, title, more]) => html`<button data-a="reply" data-v="${JSON.stringify([id, title])}"${phone.busy ? html` disabled` : ""}>${title}${more ? html`<span>${more}</span>` : ""}</button>`)}</div>` : ""}</div>`;
    };
    const p = phone.pending;
    return html`<section class="wa" aria-label="Phone"><div class="ph"><div class="pt">${v.business.name}</div>
      <div class="pl2" data-end lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}" role="log" aria-label="Messages on the phone" tabindex="0">${list.length || p || (desk.get() && !phone.read) ? "" : html`<p class="first" lang="en" dir="ltr">On WhatsApp the customer writes first. <span>Press the arrow to send this message.</span></p>`}${list.map(turn)}
        ${p ? html`<div class="turn me" tabindex="-1" data-now><p class="out" dir="auto">${p.shown}</p>${p.failed ? html`<p class="out failed">${icon("warn")}${p.error ? html`<span lang="en" dir="ltr">${p.error}</span>` : html`<span>${w.web.failed}</span>`}</p><div class="wb"><button data-a="retry">${w.web.retry}</button></div>` : html`<p class="it wait">${icon("wait")}${w.web.reading}</p>`}</div>` : ""}
        ${hints() ? html`<button class="demo toinbox" lang="en" dir="ltr" data-a="toinbox">In this demo you are the staff too. Open the inbox to reply.</button>` : ""}
      </div>
      <form class="say" data-f="say" dir="${language === "ar" ? "rtl" : "ltr"}"><label class="sr" for="msgw">${w.web.placeholder}</label><input id="msgw" autocomplete="off" maxlength="${config.maxChars}" placeholder="${w.web.placeholder}" value="${list.length || p ? "" : w.web.starter}"><button aria-label="${w.web.send}"${phone.busy ? html` disabled` : ""}>${icon("send")}</button></form></div>
      <p class="sample">Runs through the WhatsApp adapter, not on WhatsApp</p></section>`;
  }
  return { state: phone, load, reset, render, press, submit, setLanguage };
}
