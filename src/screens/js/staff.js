// The staff side: the diary, the inbox and the activity list. It reads the same desk the customer writes to.
import { call, open } from "./api.js";
import { colorOf, dropdown, html, icon, tell } from "./dom.js";
import { clock, line, local, longDay, minuteOfDay, serviceName, setFor, shortDay, staffName, tapLabel, view as written } from "./words.js";

const STATE = { assistant: "With assistant", waiting: "Waiting for staff", staff: "With staff", closed: "Closed" };
const WHY = { asked: "The customer asked for a person.", "needs a person": "The message needs a person: the assistant does not handle it.", "a reaction on record": "A patch test reaction is on record.", "could not prove a booking": "The customer could not show a booking is theirs." };
const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const newRef = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[n % 31]).join("");

export function createStaff(config, { repaint, changed, language, goto }) {
  const b = config.business;
  const english = { set: "en", words: config.words.en, names: config.names.en, business: b, languageNames: config.languageNames };
  const inLanguage = (set) => ({ set, words: config.words[set], names: config.names[set], business: b, languageNames: config.languageNames });
  /** The two made-up chats every desk starts with: not news to anyone. */
  const made = (chat) => chat.id === "kavya" || chat.id === "leo";
  const today = () => local(b.zone, Date.now() / 1000).date;
  const s = { view: "diary", date: "", diary: null, inbox: { chats: [], requests: [] }, chatId: "", chat: null, activity: { rows: null }, who: "", ref: "", slots: null, warning: null, busy: false, asked: 0, error: "", fresh: null };

  const seen = () => JSON.stringify([s.inbox, s.diary, s.activity, s.chat, s.error]);
  /** `quiet`: looking again on the clock, so nothing is redrawn unless something changed. */
  async function load({ quiet = false } = {}) {
    // An open list would shut under the pointer: look again next time.
    if (quiet && document.activeElement?.matches(".staff select")) return;
    const asked = ++s.asked, before = seen();
    s.date ||= today();
    try {
      const inbox = await call("staff/inbox");
      let diary = s.diary, activity = s.activity, chat = null, id = s.chatId;
      if (s.view === "diary") diary = await call(`staff/diary?date=${s.date}`);
      if (s.view === "activity") activity = await call("staff/activity");
      if (s.view === "inbox") {
        if (!inbox.chats.some((c) => c.id === id)) id = inbox.requests.find((r) => inbox.chats.some((c) => c.id === r.chat))?.chat ?? inbox.chats[0]?.id ?? "";
        if (id) {
          chat = await call(`staff/chat?id=${encodeURIComponent(id)}`);
          const seen = inbox.chats.find((c) => c.id === id);
          if (seen?.unread) { await call("staff/seen", { chat: id }); seen.unread = 0; }
        }
      }
      if (asked !== s.asked) return; // a newer read is on its way
      Object.assign(s, { inbox, diary, activity, chat, chatId: id, error: "" });
    } catch (e) {
      if (asked !== s.asked) return;
      if (e.status === 410) { Object.assign(s, { inbox: { chats: [], requests: [] }, chat: null, diary: null, activity: { rows: null }, ref: "" }); changed(); }
      s.error = e.message || "The staff pages couldn't load. Check your connection.";
      if (s.diary) s.date = s.diary.date; // what is shown stays under its own day
    }
    if (!quiet || seen() !== before) repaint();
  }

  /** A press that changes something: once at a time, then everything is read again. */
  async function act(path, body, said, went, after) {
    if (s.busy) return null;
    s.busy = true;
    repaint();
    let out = null, note = "";
    try {
      await open(config, language()); // staff may press before the customer has
      out = await call(`staff/${path}`, body);
      if (out.ok === false) note = out.reason === "taken" ? "That time is no longer free. Nothing changed." : "That can't be done any more. Nothing changed.";
      else if (said) note = said;
    } catch (e) {
      if (e.status) note = e.message || "That didn't go. Check your connection and try again.";
      else {
        // No answer is not the same as not done: everything is read again, and this screen says only what it can see.
        await load();
        if (!s.error && went?.()) { out = { ok: true, sent: true }; if (said) note = said; }
        else note = s.error ? "No answer came back. Check this screen again once you are back online, before pressing twice." : "No answer came back. This screen now shows how things stand.";
      }
    }
    after?.(out); // before reading again: what staff open while that is on its way is theirs
    await load();
    s.busy = false;
    repaint(); // the buttons come back even if nothing else changed
    if (note) tell(note, true); // once this side shows it, and without waiting for the customer's side
    await changed();
    return out;
  }

  const booking = () => s.diary?.staff.flatMap((p) => p.bookings.map((x) => ({ ...x, person: p.id }))).find((x) => x.ref === s.ref);
  /** When the customer hears of a staff change: now in an open chat, at their next message after Close, never if they have no chat. */
  function told(name) {
    const theirs = s.inbox.chats.filter((c) => c.name === name);
    return theirs.some((c) => c.status !== "closed") ? ` ${name} is told in the chat.` : theirs.length ? ` ${name} is told when writing again.` : "";
  }

  async function press(action, value) {
    if (action === "view") return goto(`staff/${value}`);
    if (action === "sel") {
      s.warning = null;
      if (value !== s.chat?.id) { s.chat = null; s.chatId = value; repaint(); } // the old chat's buttons must not stay under the new name
      return goto(`staff/inbox/${value}`);
    }
    if (action === "sday") { s.date = value; s.ref = ""; s.slots = null; s.fresh = null; return load(); }
    if (action === "open1") { s.ref = s.ref === value ? "" : value; s.slots = null; return repaint(); }
    if (action === "smv") {
      const ref = s.ref;
      try {
        const slots = (await call(`staff/times?ref=${encodeURIComponent(ref)}`)).slots;
        if (s.ref === ref) s.slots = slots; // times that come late are not offered under another appointment
      } catch (e) { tell(e.message || "Times couldn't load.", true); }
      return repaint();
    }
    if (action === "st") {
      const [staff, start] = value.split("|"), ref = s.ref;
      return act("change", { tool: "staff_move", args: { moves: [{ ref, staff, start: Number(start) }] } }, `Moved.${told(booking()?.name ?? "")}`, null, (out) => {
        s.slots = null;
        if (out?.ok) { s.date = local(b.zone, Number(start)).date; s.ref = ""; }
      });
    }
    if (action === "scx") { const ref = s.ref, name = booking()?.name ?? ""; s.ref = ""; return act("change", { tool: "staff_cancel", args: { ref } }, `Canceled.${told(name)}`); }
    if (action === "clear" || action === "react") return act("change", { tool: "record_patch_test", args: { ref: s.ref, result: action === "clear" ? "clear" : "reaction" } }, "Patch test result recorded.");
    if (action === "steal") {
      const [service, staff, start] = value.split("|");
      return act("change", { tool: "take_time", args: { ref: newRef(), service, staff, start: Number(start) } }, "Another customer now has that time. Press Confirm in the chat to see what happens.");
    }
    if (action === "remind") {
      const out = await act("reminders", {});
      if (out) tell(out.sent ? "Reminders sent." : "There is no appointment of yours to be reminded of yet.", true);
      return;
    }
    if (action === "take") { const id = s.chat.id; await act("take", { chat: id }, "You have taken over. The assistant is silent."); return document.getElementById(`rep-${id}`)?.focus(); }
    if (action === "return") return act("return", { chat: s.chat.id }, "The assistant is answering again.");
    if (action === "close") return act("close", { chat: s.chat.id }, "Chat closed.");
    if (action === "anyway") return sendReply(s.warning.text, s.warning.translated);
    if (action === "yes" || action === "no") {
      const name = s.inbox.requests.find((r) => r.change === value)?.name ?? "";
      return act("answer", { change: value, agree: action === "yes" }, `${action === "yes" ? "Approved. The diary is changed." : "Declined. The appointment stays."}${told(name)}`);
    }
  }

  async function sendReply(text, anyway) {
    const chat = s.chat.id, mine = () => (s.chat?.id === chat ? s.chat.messages.filter((m) => m.who === "staff" && m.text === text).length : 0), before = mine();
    const out = await act("reply", { chat, text, ...(anyway ? { anyway } : {}) }, null, () => mine() > before);
    if (!out) return false;
    if (out.sent) { s.warning = null; tell("Sent.", true); }
    else {
      s.warning = out.warning === "numbers" ? { chat, text, translated: out.translated } : null;
      if (out.warning === "outside_window") tell("Not sent: WhatsApp allows a free reply only within 24 hours of the customer's last message.", true);
      if (out.warning === "not_with_staff") tell("Not sent: take over the chat first.", true);
    }
    repaint();
    return out.sent;
  }
  /** The reply stays in the box unless it went. */
  function submit(input) {
    const text = input.value.trim();
    const id = input.id;
    if (text) sendReply(text).then((sent) => { const box = document.getElementById(id); if (sent && box) { box.value = box.defaultValue = ""; } });
  }

  // ---------------------------------------------------------------- the diary

  const hourLabel = (m) => `${(Math.floor(m / 60) % 12) || 12} ${m < 720 ? "am" : "pm"}`;
  function block(open, close, start, end) {
    const span = close - open, min = (utc) => minuteOfDay(b.zone, utc);
    return { y: ((min(start) - open) / span) * 100, h: ((min(end) - min(start)) / span) * 100, minutes: min(end) - min(start) };
  }

  function diary() {
    const d = s.diary;
    if (!d) return html`<p class="hint">${s.error || "Loading the diary"}</p>`;
    const hours = d.open ?? ["10:00", "19:00"], from = minutesOf(hours[0]), to = minutesOf(hours[1]);
    const marks = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60), pos = (m) => ((m - from) / (to - from)) * 100;
    const chosen = d.staff.flatMap((p) => p.offered.filter((o) => o.choosing).map((o) => ({ ...o, staff: p.id })))[0];
    const panelFor = booking();
    const now = Date.now() / 1000;
    const mine = d.staff.flatMap((p) => p.bookings).find((x) => x.yours);
    return html`<div class="when">
        <button class="x" data-a="sday" data-v="${addDays(d.date, -1)}" aria-label="Day before"${d.date <= today() ? html` disabled` : ""}>${icon("prev")}</button>
        <h3><span class="lg">${longDay(english, d.date)}</span><span class="sm">${shortDay(english, d.date)}</span></h3>
        <button class="x" data-a="sday" data-v="${addDays(d.date, 1)}" aria-label="Day after"${d.date >= addDays(today(), b.aheadDays) ? html` disabled` : ""}>${icon("next")}</button>
        <button class="plain rem" data-a="remind"${s.busy ? html` disabled` : ""}>Send reminders now</button></div>
      ${panelFor ? panel(panelFor)
        : chosen ? html`<p class="hint">${chosen.name} is choosing ${clock(english, chosen.start)}. <button class="link" data-a="steal" data-v="${chosen.service}|${chosen.staff}|${chosen.start}">Let another customer take this time</button></p>`
        : html`<p class="hint">${d.open ? "" : "The salon is closed on this day. "}Today is ${longDay(english, today())}, ${clock(english, now)} in Chicago. ${mine ? `Press ${mine.name}'s appointment to move or cancel it.` : "Bookings land here as they are made. Staff can take over any chat."}</p>`}
      ${s.error ? html`<p class="failed" role="alert">${icon("warn")}<span>${s.error}</span></p>` : ""}
      <div class="day"><span></span>${d.staff.map((p) => html`<h4><span class="key ${colorOf(b, p.id)}"></span>${p.name}</h4>`)}
        <div class="hrs num">${marks.map((m) => html`<span data-y="${pos(m)}">${hourLabel(m)}</span>`)}</div>
        ${d.staff.map((p) => html`<div class="col">
          ${p.off ? html`<div class="off"><span>${d.open ? "Day off" : "Closed"}</span></div>` : marks.map((m) => html`<i data-y="${pos(m)}"></i>`)}
          ${p.bookings.map((x) => appointment(x, p.id, block(from, to, x.start, x.end)))}
          ${p.offered.map((o) => { // times that overlap: each box ends where the next begins
            const next = Math.min(...p.offered.filter((x) => x.start > o.start).map((x) => x.start)), at = block(from, to, o.start, Math.min(Math.max(o.end, o.start + 1800), next));
            return html`<div class="ap free${o.choosing ? " choosing" : ""}${at.minutes < 30 ? " tiny" : ""}" data-y="${at.y}" data-h="${at.h}">${o.choosing ? html`<span>${o.name} is choosing</span>` : html`${clock(english, o.start)} free`}</div>`; })}
        </div>`)}</div>`;
  }
  function appointment(x, staff, at) {
    const service = serviceName(english, x.service), color = colorOf(b, staff);
    const note = x.flagged ? "Reaction: cancel this" : x.needsResult ? "Needs patch test result" : "";
    if (!x.yours) return html`<div class="ap ${color}${at.minutes < 45 ? " short" : ""}" data-y="${at.y}" data-h="${at.h}"><b>${x.name}</b> ${service}</div>`;
    const tiny = at.minutes < 30, landing = s.fresh?.ref === x.ref && Date.now() - s.fresh.at < 900 ? " drop" : "";
    return html`<button class="ap mine ${color}${tiny ? " tiny" : ""}${landing}" data-y="${at.y}" data-h="${at.h}" data-a="open1" data-v="${x.ref}" aria-expanded="${s.ref === x.ref}"><span><b>${x.name}, new</b>${tiny ? html` <span class="lg">${clock(english, x.start)}</span>` : html`<br>${clock(english, x.start)}<span class="lg">, ${service.toLowerCase()}</span>`}${note ? html`<br>${note}` : ""}</span></button>`;
  }
  function panel(x) {
    const testing = x.service === b.patchTest;
    const past = x.start <= Date.now() / 1000;
    return html`<section class="panel" aria-label="Appointment"><p><b>${x.name}</b>: ${line(english, { ...x, staff: x.person })}. Reference ${x.ref}.${testing ? (x.result ? html`<br>Patch test result: <b>${x.result === "clear" ? "Clear" : "Reaction"}</b>.` : html`<br>A color needs this result.`) : ""}</p>
      ${s.slots?.length ? html`<p>Pick a new time.</p>` : ""}
      <div class="two">${s.slots
        ? (s.slots.length ? s.slots.map((o) => html`<button class="blk ${colorOf(b, o.staff)}" data-a="st" data-v="${o.staff}|${o.start}"${s.busy ? html` disabled` : ""}><b class="num">${clock(english, o.start)}</b><span>${local(b.zone, o.start).date === s.date ? "" : `${longDay(english, local(b.zone, o.start).date)}, `}with ${staffName(english, o.staff)}</span></button>`) : html`<p>No other time is free.</p>`)
        : html`${testing && !x.result ? html`<button class="go" data-a="clear">Clear</button><button class="plain" data-a="react">Reaction</button>` : ""}${past ? "" : html`<button class="plain" data-a="smv">Move</button><button class="plain" data-a="scx">Cancel appointment</button>`}`}
        <button class="x" data-a="open1" data-v="${x.ref}" aria-label="Close appointment">${icon("shut")}</button></div></section>`;
  }

  // ---------------------------------------------------------------- the inbox

  const stateOf = (c) => (c.status === "assistant" && s.inbox.requests.some((r) => r.chat === c.id) ? "Change to approve" : STATE[c.status]);

  function request(r) {
    const late = r.items.map((i) => line(english, i)).join("; ");
    return html`<section class="req" aria-label="Change to approve"><h4>Change to approve</h4>
      <p>${r.name} asks to ${r.kind === "move" ? "move" : "cancel"}: ${late}. That is less than 24 hours away.</p>
      ${r.kind === "move" ? html`<div class="swap">${[["Now", r.items], ["New", r.to]].map(([label, items]) => html`<div><span>${label}</span>${items.map((i) => html`<div class="blk ${colorOf(b, i.staff)}"><b class="num">${clock(english, i.start)}</b><span>with ${staffName(english, i.staff)}</span></div>`)}</div>`)}</div>` : ""}
      <div class="two"><button class="go" data-a="yes" data-v="${r.change}"${s.busy ? html` disabled` : ""}>Approve</button><button class="plain" data-a="no" data-v="${r.change}"${s.busy ? html` disabled` : ""}>Decline</button></div></section>`;
  }

  /** One message as staff read it: in English, with the customer's own language under it. */
  function said(m, chat) {
    const theirs = chat.language === "en" ? null : inLanguage(setFor(chat.language, chat.letters));
    const plain = (v) => {
      const out = written(m.out, v);
      const cards = out.swap ? [`${out.swap.old}: ${out.swap.from.map((c) => `${c.head}, ${c.day}, ${c.time}`).join("; ")}`, `${out.swap.neu}: ${out.swap.to.map((c) => `${c.head}, ${c.day}, ${c.time}`).join("; ")}`] : out.cards.map((c) => `${c.head}, ${c.day}, ${c.time}, ${c.who}${c.refLine ? `. ${c.refLine}` : ""}`);
      const slots = out.buttons.filter((x) => x.look === "slot").map((x) => `${x.label} ${x.with}`);
      return [...out.text.map((t) => (/[\p{P}]$/u.test(t) ? t : `${t}:`)), ...cards, slots.join(", ")].filter(Boolean).join(" ");
    };
    if (m.who === "assistant" && m.out.kind === "answer") {
      const from = m.out.parts.map((p) => `From ${p.title}: “${p.quote}”`);
      return html`<div class="pair as"><p>${theirs ? from.join(" ") : plain(english)}</p><p dir="auto"${theirs ? html` lang="${chat.language}"` : ""}>${theirs ? plain(theirs) : from.join(" ")}</p></div>`;
    }
    if (m.who === "assistant") return html`<div class="pair as"><p>${plain(english)}</p>${theirs ? html`<p lang="${chat.language}" dir="auto">${plain(theirs)}</p>` : ""}</div>`;
    if (m.who === "staff") return html`<div class="pair st rose"><p><b>Dana:</b> ${m.english ?? m.text}</p>${m.english && m.english !== m.text ? html`<p dir="auto">${m.text}</p>` : ""}</div>`;
    const own = m.input ? tapLabel(m.input, theirs ?? english) : m.text, translated = m.input ? tapLabel(m.input, english) : m.english;
    const missing = theirs && !m.input && !m.english ? (m.untranslated === "budget" ? "Not translated: today's AI budget is used" : "Not translated") : "";
    return html`<div class="pair"><p dir="auto"><b>${chat.name}:</b> ${translated || own}</p>${translated && translated !== own ? html`<p dir="auto">${own}</p>` : ""}${missing ? html`<p>${missing}</p>` : ""}</div>`;
  }

  function actions(chat) {
    const who = chat.name, asked = s.inbox.requests.length > 0;
    if (chat.status === "closed") return html`<p class="over">This chat is closed. If ${who} writes again, a new chat opens with the assistant.</p>`;
    if (chat.status !== "staff") return html`<button class="${asked ? "plain" : "go"}" data-a="take"${s.busy ? html` disabled` : ""}>Take over</button>`;
    const first = !chat.messages.some((m) => m.who === "staff");
    return html`${s.warning?.chat === chat.id ? html`<div class="req" role="alert"><h4>Check the numbers</h4><p>The translation may have changed a number. It reads:</p><p dir="auto">${s.warning.translated}</p><div class="two"><button class="plain" data-a="anyway">Send anyway</button></div></div>` : ""}
      <form class="say" data-f="reply"><label class="sr" for="rep-${chat.id}">Reply to ${who}</label><input id="rep-${chat.id}" autocomplete="off" maxlength="1000" placeholder="Write a reply" value="${first ? "Hello, this is Dana. How can I help?" : ""}"><button aria-label="Send"${s.busy ? html` disabled` : ""}>${icon("send")}</button></form>
      ${chat.language === "en" ? "" : html`<p class="sample">${who} reads it in ${config.languageNames[chat.language]}.</p>`}
      <div class="two back"><button class="plain" data-a="return"${s.busy ? html` disabled` : ""}>Return to assistant</button><button class="plain" data-a="close"${s.busy ? html` disabled` : ""}>Close</button></div>`;
  }

  function inbox() {
    const { chats, requests } = s.inbox, chat = s.chat;
    if (!chats.length && !requests.length) return html`<h3 class="date">Inbox</h3><p>${s.error || "No chats yet. What the customer writes on the left appears here."}</p>`;
    const row = chats.find((c) => c.id === chat?.id); // the heading and the buttons follow the chat that is shown
    return html`${requests.map(request)}<h3 class="date">${chat && row ? `${chat.name}: ${stateOf(row).toLowerCase()}` : "Inbox"}</h3>
      <ul class="chats" aria-label="Chats">${chats.map((c) => html`<li><button data-a="sel" data-v="${c.id}"${c.id === (chat?.id ?? s.chatId) ? html` aria-current="true"` : ""}><b>${c.name}</b><span>${stateOf(c)}</span><span>${config.languageNames[c.language] ?? "English"}${c.channel === "wa" ? ", WhatsApp" : ""}${c.unread ? `, ${c.unread} new` : ""}</span></button></li>`)}</ul>
      <div class="inbox"><div class="thread">${s.error ? html`<p class="failed" role="alert">${icon("warn")}<span>${s.error}</span></p>` : ""}${chat ? html`<div class="talk" data-end tabindex="0" role="region" aria-label="Messages with ${chat.name}, ${chat.id}">${chat.messages.map((m) => said(m, chat))}</div><div class="answer">${actions(chat)}</div>` : ""}</div>
      <aside>${chat?.reason && chat.status !== "assistant" ? html`<div><h4>Why staff were asked</h4><p>${WHY[chat.reason] ?? "The assistant asked staff."}</p></div>` : ""}
        ${chat ? html`<div><h4>Appointments</h4>${chat.bookings.length ? chat.bookings.map((i) => html`<p>${line(english, i)}. ${i.ref}</p>`) : html`<p>None yet</p>`}</div>` : ""}
        <p class="sample">Not in this demo: alerts to a real team, and staff sign-in.</p></aside></div>`;
  }

  // ---------------------------------------------------------------- activity

  function activity() {
    const rows = s.activity.rows ?? [], people = [...new Set(rows.map((r) => r.chat))];
    const shown = rows.filter((r) => !s.who || r.chat === s.who);
    return html`<div class="when"><h3>Activity</h3><label class="lang"><span>Chat</span> ${dropdown("who", html`<option value="">All</option>${people.map((n) => html`<option value="${n}"${n === s.who ? html` selected` : ""}>${n}</option>`)}`)}</label></div>
      <p class="hint">Bookings, changes and hand-overs in your copy of the demo, newest first. Nobody can edit this list.</p>
      ${s.error && shown.length ? html`<p class="failed" role="alert">${icon("warn")}<span>${s.error}</span></p>` : ""}
      ${shown.length ? html`<ol class="acts">${shown.map((r) => html`<li><time class="num">${clock(english, r.at)}</time><b>${r.who}</b><span>${r.what}</span><span class="for">${r.chat}</span></li>`)}</ol>` : html`<p>${s.error || (s.activity.rows ? "Nothing has happened yet." : "Loading the list")}</p>`}`;
  }

  const waiting = () => s.inbox.chats.filter((c) => c.status === "waiting").length + s.inbox.requests.length;
  const unseen = () => s.inbox.chats.filter((c) => c.status === "waiting" && !made(c)).length + s.inbox.requests.length;
  function render() {
    const views = [["diary", "cal", "Diary"], ["inbox", "chat", "Inbox"], ["activity", "list", "Activity"]], n = waiting();
    return html`<div class="bar"><h2>Your staff see</h2><div class="views" role="group" aria-label="Staff screens">${views.map(([k, i, name]) => html`<button data-a="view" data-v="${k}" aria-pressed="${s.view === k}">${icon(i)}${name}${k === "inbox" && n ? html`<b class="n">${n}<span class="sr"> waiting</span></b>` : ""}</button>`)}</div></div>
      ${s.view === "inbox" ? inbox() : s.view === "activity" ? activity() : diary()}`;
  }

  function reset() { s.asked++; Object.assign(s, { error: "", fresh: null, date: "", diary: null, inbox: { chats: [], requests: [] }, chatId: "", chat: null, activity: { rows: null }, ref: "", slots: null, warning: null, who: "" }); }
  return { state: s, load, render, press, submit, waiting: unseen, reset };
}
