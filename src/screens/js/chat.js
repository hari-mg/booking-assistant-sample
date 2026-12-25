// The website's chat window: the same on the salon's page and inside the widget's frame.
import { call, desk, open, Problem } from "./api.js";
import { colorOf, dropdown, giveBack, html, icon, tell } from "./dom.js";
import { beginButtons, liveSeqs, setFor, tapLabel, view } from "./words.js";

export function createChat(config, { repaint, changed, hints }) {
  const browser = (navigator.language || "en").slice(0, 2);
  const chat = { id: null, status: null, language: config.languages.includes(browser) ? browser : "en", letters: "own", messages: [], pending: null, busy: false, queued: null, last: [] };
  const viewer = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let era = 0; // Start again begins a new one: replies to what was sent before it are dropped

  const voice = () => {
    const set = setFor(chat.language, chat.letters);
    return { set, words: config.words[set], names: config.names[set], business: config.business, languageNames: config.languageNames, viewer };
  };
  /** Before anything is pressed there is no chat yet: the greeting is drawn here. */
  const shown = () => (chat.messages.length ? chat.messages : [{ seq: 0, who: "assistant", at: 0, out: { kind: "hello" } }]);

  function take(r) {
    Object.assign(chat, { id: r.chat, status: r.status });
    if (!chat.queued) Object.assign(chat, { language: r.status ? r.language : chat.language, letters: r.letters ?? chat.letters });
  }
  async function load() {
    if (!desk.get()) return;
    const at = era;
    try {
      const r = await call("chat?after=0");
      if (at !== era) return;
      take(r);
      chat.messages = r.messages;
    } catch (e) { if (e.status !== 410) throw e; if (at === era) cleared(); }
  }
  /** The demo was cleared on the server: its chat goes, but a line of the customer's that has not gone stays. */
  function cleared() { Object.assign(chat, { id: null, status: null, messages: [], last: [] }); }
  function reset() { era++; cleared(); Object.assign(chat, { pending: null, busy: false, queued: null }); }

  /** No reply is not the same as not arrived: the chat is read again, and it arrived if it holds a new line of the customer's. */
  async function arrived(had) {
    try { await load(); } catch { return false; }
    chat.last = chat.messages.filter((m) => !had.has(m.seq));
    return chat.last.some((m) => m.who === "customer");
  }
  const spoken = () => tell(chat.last.filter((m) => m.who === "assistant").flatMap((m) => view(m.out, voice()).text).join(" "));

  async function send(input, id = crypto.randomUUID()) {
    if (chat.busy) return;
    const at = era, had = new Set(chat.messages.map((m) => m.seq));
    const unsent = chat.pending?.failed && chat.pending.id !== id && chat.pending.input.kind === "text" ? chat.pending.input.text : "";
    chat.busy = true;
    chat.pending = { input, had, id, failed: false, error: "" };
    repaint();
    giveBack(document.getElementById("msg"), unsent);
    try {
      await open(config, chat.language);
      if (at !== era) return; // Start again was pressed while the demo opened
      const r = await call("chat", input.kind === "text" ? { text: input.text, id } : { action: input.action, value: input.value, id });
      if (at !== era) return;
      // A new chat (the first press, or writing after Close) is read whole; otherwise only what is new is added.
      if (chat.id === r.chat) { take(r); chat.messages = [...chat.messages, ...r.messages.filter((m) => !had.has(m.seq))]; }
      else await load();
      chat.last = chat.messages.filter((m) => !had.has(m.seq));
      chat.pending = null;
      spoken();
    } catch (e) {
      if (at !== era) return;
      if (!(e instanceof Problem)) console.error(e);
      if (e.status === 410) cleared();
      else if (await arrived(had)) { chat.pending = null; spoken(); }
      if (at !== era) return;
      if (e.status === 410 || chat.pending) { chat.pending = { input, had, id, failed: true, error: e.message }; tell(e.message || voice().words.web.failed); }
    }
    chat.busy = false;
    repaint();
    changed?.();
    if (chat.pending) return; // the customer's words stay until they have gone
    const language = chat.queued;
    chat.queued = null;
    if (language && chat.id) await send({ kind: "tap", action: "language", value: language });
  }

  /** Try again, unless it did arrive and only the reply was lost: then nothing is sent twice. */
  async function retry() {
    const p = chat.pending;
    if (!p || chat.busy) return;
    if (await arrived(p.had)) { chat.pending = null; repaint(); spoken(); return changed?.(); }
    return send(p.input, p.id);
  }

  /** Staff write from elsewhere: ask again while someone is being waited for, or a line of ours is in doubt. */
  async function poll() {
    if (chat.busy || !desk.get()) return;
    if (chat.pending?.failed) { if (await arrived(chat.pending.had)) { chat.pending = null; repaint(); changed?.(); } return; }
    if (!["waiting", "staff"].includes(chat.status)) return;
    const before = chat.messages.at(-1)?.seq;
    await load();
    if (chat.messages.at(-1)?.seq !== before) repaint();
  }

  async function calendar(ref) {
    try {
      const file = await call(`calendar?ref=${encodeURIComponent(ref)}`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = `appointment-${ref}.ics`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { tell(e.message || voice().words.web.failed, true); }
  }

  function press(action, value) {
    if (action === "calendar") return calendar(value);
    if (action === "retry") return retry();
    return send({ kind: "tap", action, value: value ?? "" });
  }
  function setLanguage(language) {
    Object.assign(chat, { language, letters: "own" });
    if (chat.busy || chat.pending?.failed) chat.queued = language; // sent once what is on its way, or waiting to go, has gone
    else if (chat.id) return send({ kind: "tap", action: "language", value: language });
    repaint();
  }

  // ---------------------------------------------------------------- drawing

  const button = (b) => (b.look === "slot"
    ? html`<button class="blk ${colorOf(config.business, b.staff)}" data-a="${b.action}" data-v="${b.value}"${chat.busy ? html` disabled` : ""}><b class="num">${b.label}</b><span>${b.with}</span></button>`
    : html`<button class="${b.look === "go" ? "go" : b.look === "even" ? "plain even" : b.look === "spent" ? "plain spent" : "plain"}" data-a="${b.action}" data-v="${b.value}"${chat.busy ? html` disabled` : ""}>${b.label}</button>`);
  /** While staff have the chat the assistant adds nothing, so its two question buttons go. Only the newest message has a filled button; an older one keeps its size, so nothing jumps under a finger. */
  const usable = (buttons, last) => buttons.filter((b) => !(chat.status === "staff" && (b.action === "ask" || b.action === "suggested"))).map((b) => (b.look === "go" && !last ? { ...b, look: "spent" } : b));
  const group = (all, last = true) => {
    const buttons = usable(all, last);
    return buttons.length ? html`<div class="${buttons.some((b) => b.look === "slot") || buttons.length > 2 ? "pick" : "two"}">${buttons.map(button)}</div>` : "";
  };
  const card = (c, under = "") => html`<div class="card ${colorOf(config.business, c.staff)}"><span>${c.head}</span><b class="num">${c.time}</b><span>${c.day}</span>${c.yours ? html`<span>${c.yours}</span>` : ""}<span>${c.who}</span>${c.refLine ? html`<span>${c.refLine}</span>` : ""}</div>${under}`;

  function turn(m, live, last, v) {
    const now = last ? html` tabindex="-1" data-now` : "";
    if (m.who === "customer") return html`<div class="turn me"${now}><p class="me" dir="auto">${m.input ? tapLabel(m.input, v) : m.text}</p></div>`;
    if (m.who === "staff") return html`<div class="turn dana"${now}><p class="it" dir="auto"><strong>Dana:</strong> ${m.text}</p></div>`;
    const out = view(m.out, v);
    const perCard = (m.out.kind === "mine" || m.out.kind === "done") && out.cards.length > 1; // two cards: each has its own buttons under it
    return html`<div class="turn it"${now}>
      ${m.out.kind === "answer" ? out.text.map((t, i) => html`<p class="it">${t}</p><blockquote lang="en" dir="ltr">“${out.quotes[i].quote}”<cite>${out.quotes[i].title}</cite></blockquote>`)
        : out.text.map((t) => html`<p class="it">${m.out.kind === "done" || m.out.kind === "mine" ? html`<strong>${t}</strong>` : t}</p>`)}
      ${out.cards.map((c, i) => card(c, perCard && live ? group(out.buttons.filter((b) => b.of === m.out.items[i].ref), last) : ""))}
      ${out.swap ? html`<div class="swap"><div><span>${out.swap.old}</span>${out.swap.from.map((c) => card(c))}</div><div><span>${out.swap.neu}</span>${out.swap.to.map((c) => card(c))}</div></div>` : ""}
      ${live ? out.after.map((t) => html`<p class="it">${t}</p>`) : ""}
      ${live && out.days ? html`<div class="days" role="group" aria-label="${out.days.label}">${out.days.list.map((d) => html`<button data-a="day" data-v="${d.value}" aria-pressed="${d.on}"${chat.busy ? html` disabled` : ""}><b>${d.label}</b> <span>${d.date}</span></button>`)}</div>` : ""}
      ${live ? group(perCard ? out.buttons.filter((b) => !b.of) : out.buttons, last) : ""}
    </div>`;
  }

  /** The line that is still on its way, or that didn't get there. */
  function pending(v) {
    const p = chat.pending;
    if (!p) return "";
    const said = p.input.kind === "text" ? p.input.text : tapLabel(p.input, v);
    return html`<div class="turn me" tabindex="-1" data-now><p class="me" dir="auto">${said}</p>
      ${p.failed
        ? html`<p class="failed">${icon("warn")}${p.error ? html`<span lang="en" dir="ltr">${p.error}</span>` : html`<span>${v.words.web.failed}</span>`}</p><div class="two"><button class="plain" data-a="retry">${v.words.web.retry}</button></div>`
        : p.input.kind === "text" ? html`<p class="it wait">${icon("wait")}${v.words.web.reading}</p>` : ""}</div>`;
  }

  /** `picker`: a language list in the chat itself. `elsewhere`: no staff can see this window's chats. `starter`: a made-up first message in the box. */
  function render({ closable = true, picker = false, elsewhere = false, starter = true } = {}) {
    const v = voice(), list = shown(), live = liveSeqs(list), w = v.words;
    const rtl = chat.language === "ar";
    const withStaff = chat.status === "waiting" || chat.status === "staff";
    const last = list.at(-1);
    const paused = last?.out?.kind === "say" && last.out.key === "paused" && last.at + (last.out.hours ?? 0) * 3600 > Date.now() / 1000;
    const nothing = !chat.pending && !list.some((m) => live.has(m.seq) && m.out && usable(view(m.out, v).buttons, true).length);
    const lastAssistant = list.findLast((m) => m.who === "assistant");
    const booked = lastAssistant?.out?.kind === "done" && lastAssistant.seq > 0;
    const off = paused && !withStaff;
    return html`<section class="win" aria-label="Chat" dir="${rtl ? "rtl" : "ltr"}" lang="${chat.language}">
      <div class="head"><button class="person" data-a="person"${withStaff || chat.busy ? html` disabled` : ""}>${icon("person")}${w.person}</button>${picker ? html`<label class="lang"><span class="sr">Customer's language</span>${dropdown("lang", Object.entries(config.languageNames).map(([k, name]) => html`<option value="${k}" lang="${k}"${k === chat.language ? html` selected` : ""}>${name}</option>`))}</label>` : ""}${closable ? html`<button class="x" data-a="shut" aria-label="${w.web.close}">${icon("shut")}</button>` : ""}</div>
      <div class="log" data-end role="log" aria-label="Chat" tabindex="0">${(paused ? list.slice(0, -1) : list).map((m, i) => turn(m, live.has(m.seq), i === list.length - 1 && !chat.pending, v))}${pending(v)}
        ${nothing ? group(beginButtons(v)) : ""}
        ${elsewhere && withStaff ? html`<p class="it sample" lang="en" dir="ltr">This is a sample: no staff see chats from this window. The demo's own page lets you play both sides.</p>` : ""}
        ${hints && withStaff ? html`<button class="demo toinbox" lang="en" dir="ltr" data-a="toinbox">In this demo you are the staff too. Open the inbox to reply.</button>` : ""}
        ${hints && booked ? html`<button class="demo nar" lang="en" dir="ltr" data-a="todiary">See it in the staff diary</button>` : ""}
      </div>
      <div class="foot">${paused ? html`<p class="paused">${icon("wait")}<span>${view(last.out, v).text[0]}</span></p>` : ""}
        <form class="say" data-f="say"><label class="sr" for="msg">${w.web.placeholder}</label><input id="msg" autocomplete="off" maxlength="${config.maxChars}" placeholder="${w.web.placeholder}" value="${starter && chat.messages.length <= 1 && !chat.pending ? w.web.starter : ""}"${off ? html` disabled` : ""}><button aria-label="${w.web.send}"${off || chat.busy ? html` disabled` : ""}>${icon("send")}</button></form>
      </div></section>`;
  }

  /** A typed message: true once it has been taken from the box. */
  function submit(input) {
    const text = input.value.trim();
    if (!text || chat.busy) return false;
    input.value = input.defaultValue = "";
    send({ kind: "text", text });
    return true;
  }

  return { state: chat, load, reset, render, press, submit, setLanguage, poll, voice };
}
