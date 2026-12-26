// The salon's own staff page, /staff (SPEC 4.11): the connected number's chats and the diary, for staff who signed in. The address keeps your place.
import { call, staffCall } from "./api.js";
import { colorOf, dropdown, html, icon, paint, tell, twice } from "./dom.js";
import { addDays, hourLabel, minutesOf, parts } from "./desk.js";
import { clock, local, longDay, minuteOfDay, serviceName, shortDay, staffName, tapLabel } from "./words.js";

const root = document.getElementById("team");
const wide = matchMedia("(min-width: 77.5625em)"), narrow = matchMedia("(max-width: 56.25em)"), darker = matchMedia("(prefers-color-scheme: dark)"), touch = matchMedia("(pointer: coarse)");
const DAY = 86_400; // seconds
const LOOK_BACK = 7; // days: yesterday's patch test may get its result today
const REASON = { asked: "Asked for a person", "needs a person": "Needs a person", "a reaction on record": "Has a patch test reaction", "could not prove a booking": "Couldn't show a booking is theirs", "past the day's cap": "Past the day's message limit" };
const UNSENT = { failed: "Not delivered: WhatsApp refused it.", unknown: "This may not have arrived: WhatsApp gave no answer. Ask them before you send it again.", outside_window: "Not delivered: their last message is more than 24 hours old. You can reply once they write again." };
const tongues = new Intl.DisplayNames("en", { type: "language" });

let config, p;
const s = {
  greeted: new Set(), listAt: 0, me: null, naming: false, taken: "", view: "inbox", open: "", chatId: "", chat: null, inbox: null, mark: "",
  date: "", today: true, diary: null, ref: "", slots: null, sure: false, closing: "", activity: null, who: "", // `closing`: the chat whose Close is asked about, so the question never moves to another
  at: 0, out: false, lost: "", busy: false, note: null, warning: null, menu: false, asked: 0,
};
const now = () => Date.now() / 1000;
const today = () => local(config.business.zone, now()).date;
const dark = () => (document.documentElement.dataset.theme ?? (darker.matches ? "dark" : "light")) === "dark";

// ---------------------------------------------------------------- what is typed: kept in this tab, for the person who typed it, until it is sent or they sign out

const KEY = "staff";
// `tries`: each chat's reply on its way. The same words sent again because no answer came go under the same id, so they arrive once, also after a reload.
let kept = { email: "", place: "", drafts: {}, tries: {} };
const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* kept for this page only */ } };
const forget = () => { kept = { email: "", place: "", drafts: {}, tries: {} }; try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ } };
function recall(email) {
  try { const was = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); if (was?.email === email) kept = { ...kept, ...was }; } catch { /* nothing readable was kept */ }
  kept.email = email;
}

// ---------------------------------------------------------------- reading

const chatShown = () => (s.view === "inbox" || (wide.matches && s.view !== "activity")) && (!narrow.matches || !!s.open);
const diaryShown = () => s.view === "diary" || (wide.matches && s.view !== "activity");
const requestsOf = (id) => s.inbox.requests.filter((r) => (r.chat ?? `r-${r.change}`) === id);
/** The chats, and first any late request whose chat is no longer kept: it still needs an answer. */
function rows() {
  const { chats, requests } = s.inbox, gone = requests.filter((r) => !chats.some((c) => c.id === r.chat));
  return [...gone.map((r) => ({ id: r.chat ?? `r-${r.change}`, name: r.name, status: "waiting", gone: true, language: "en", unread: 0 })), ...chats];
}
const waits = (c) => c.status === "waiting" || requestsOf(c.id).length > 0;
const shown = () => JSON.stringify([s.inbox, s.chat, s.diary, s.activity, s.out, s.lost, s.me, Math.floor(now() / 60)]);

/** `quiet`: looking again on the clock. The rest is read only when the inbox moved, and nothing is redrawn unless something changed. */
async function load({ quiet = false } = {}) {
  if (quiet && document.activeElement?.matches("select") && Date.now() - s.listAt < 30_000) return; // an open list would shut under the pointer
  const asked = ++s.asked, before = shown();
  if (s.today || !s.date) s.date = today();
  try {
    const inbox = await staffCall("inbox"), stamp = () => JSON.stringify([inbox, s.date, Math.floor(now() / 300)]); // everything at least every five minutes
    if (s.me && inbox.me.email !== s.me.email) return location.reload(); // someone else signed in, in another tab: nothing of this person stays on the page
    if (asked !== s.asked) return; // a newer read is on its way
    const list = [...inbox.requests.map((r) => r.chat ?? `r-${r.change}`), ...inbox.chats.map((c) => c.id)];
    // A phone shows the list until one is picked. Elsewhere a chat is always open beside it: the one that waits longest, at first.
    let id = [s.open, s.chatId].find((x) => list.includes(x)) ?? "", { chat, diary, activity } = s;
    if (!id && !narrow.matches) id = inbox.chats[0]?.id ?? list[0] ?? "";
    const reads = chatShown() && !!id, row = inbox.chats.find((c) => c.id === id);
    const unseen = reads && row?.unread && document.visibilityState === "visible" && inbox.me.name && !s.naming; // behind the name form nobody has read it
    if (!quiet || stamp() !== s.mark || unseen) {
      const [c, d, a] = await Promise.all([
        reads && row ? staffCall(`chat?id=${encodeURIComponent(id)}`).catch((e) => { if (e.status === 404) return null; throw e; }) : null,
        diaryShown() ? staffCall(`diary?date=${s.date}`) : null,
        s.view === "activity" ? staffCall("activity") : null,
        unseen ? staffCall("seen", { chat: id }).catch(() => {}) : null,
      ]);
      if (asked !== s.asked) return;
      if (unseen) row.unread = 0;
      if (reads) chat = c;
      if (d) diary = d;
      if (a) activity = a;
    }
    Object.assign(s, { inbox, chat, diary, activity, chatId: id, closing: chat?.id === s.closing && chat.status === "staff" ? s.closing : "", me: inbox.me, mark: stamp(), at: now(), out: false, lost: "" });
    const last = kept.tries[s.chat?.id];
    if (!s.busy && last && s.chat.messages.some((m) => m.id === last.id)) went(s.chat.id, last.text); // it had gone after all
  } catch (e) {
    if (asked !== s.asked) return;
    if (e.status === 401) s.out = true;
    else s.lost = e.status ? e.message || "The page couldn't be brought up to date." : "No connection.";
    if (s.diary) s.date = s.diary.date; // what is shown stays under its own day
  }
  // An open question about closing says who is told, and that changes with the clock alone.
  const yes = root.querySelector('[data-a="close"]'), late = yes && s.chat && yes.dataset.v !== reaches(s.chat), inside = yes?.parentElement.contains(document.activeElement);
  if (!quiet || late || shown() !== before) repaint();
  if (inside && !root.contains(document.activeElement)) focus('.back [data-a="ccn"]:enabled') || home(".chat");
}
/** Whether a message of ours still reaches this customer: WhatsApp lets the salon write freely for 24 hours after their last one. */
const reaches = (chat) => (now() - chat.heard < DAY ? "now" : "never");

// ---------------------------------------------------------------- pressing

/** A press that changes something: once at a time, then everything is read again. `where`: the side that says how it went. */
async function act(where, path, body, { said, done, after } = {}) {
  if (s.busy) return null;
  Object.assign(s, { busy: true, note: null });
  repaint();
  const at = s.chatId; // how it went belongs to this chat, also when another is open by then
  let out = null, note = "";
  try {
    out = await staffCall(path, body);
    if (out.more) await staffCall("deliver", {}).catch(() => {}); // saved; customers still to be told are told in a request of their own
    if (out.ok === false) note = out.reason === "taken" ? "That time is no longer free. Nothing changed." : "That can't be done any more. Nothing changed.";
  } catch (e) {
    if (e.status === 401) s.out = true;
    else if (e.status) note = e.message || "That didn't go through. Try again.";
    else {
      // No answer is not the same as not done: everything is read again, and this page says only what it can see.
      await load();
      if (done?.()) out = { ok: true, sent: true };
      else note = path === "reply" ? "Not sent. Check your connection and try again." : s.lost ? "No answer came back. Look here again once you are back online, before pressing twice." : "No answer came back. This page now shows how things stand.";
    }
  }
  after?.(out);
  await load();
  s.busy = false;
  if (note) s.note = { where, chat: at, bad: true, text: note };
  else if (said && out) s.note = { where, chat: at, text: typeof said === "function" ? said(out) : said };
  repaint();
  if (s.note?.text) tell(s.note.text);
  return note ? { ...out, ok: false, note } : out;
}

const booking = () => s.diary?.staff.flatMap((x) => x.bookings.map((b) => ({ ...b, person: x.id }))).find((x) => x.ref === s.ref);
/** When the customer hears of a change by hand: now in an open chat, at their next message after Close, never if they have no chat. */
const told = (name, when) => (when === "now" ? ` ${name} will be told in the chat.` : when === "later" ? ` ${name} will be told when writing again.` : ` ${name} won't be told. Call or write to them.`);
const hearsOf = (x) => (x ? told(x.name, x.told) : "");
const focus = (what) => { const e = root.querySelector(what); e?.focus({ preventScroll: true }); return !!e; };
const home = (side) => focus(`${side} [data-home]`);
/** Typing goes on in the reply box. On a phone that would bring up its keyboard, over the chat. */
const back = () => (!touch.matches && focus(".say textarea")) || home(".chat");
/** The numbers in a text, whichever digits they are written in (Arabic, Hindi and Tamil have their own). */
const numbers = (text) => text.replace(/\p{Nd}/gu, (c) => { const at = c.codePointAt(0); return at - [0xbe6, 0x966, 0x6f0, 0x660, 0x30].find((zero) => at >= zero); }).match(/\d+(?:[.,:]\d+)*/g)?.join(", ") ?? "no number";

async function press(a, v) {
  if (a === "again") { kept.place = location.hash; keep(); return location.reload(); }
  if (a === "retry") return start();
  if (a === "signout") { forget(); return location.assign(`/cdn-cgi/access/logout?returnTo=${encodeURIComponent(`${location.origin}/staff`)}`); }
  if (a === "rename") { Object.assign(s, { naming: true, menu: false, taken: "" }); repaint(); return document.getElementById("name").focus(); }
  if (a === "keepname") { s.naming = false; repaint(); return root.querySelector('[data-a="rename"]')?.focus(); }
  if (a === "theme") {
    document.documentElement.dataset.theme = dark() ? "light" : "dark";
    try { localStorage.setItem("theme", document.documentElement.dataset.theme); } catch { /* kept for this page only */ }
    return repaint();
  }
  if (a === "view") return goto(v);
  if (a === "sel") { await goto(`inbox/${v}`); return narrow.matches ? home(".chat") : undefined; }
  if (a === "list") { const was = s.open; await goto("inbox"); return root.querySelector(`[data-a="sel"][data-v="${CSS.escape(was)}"]`)?.focus(); }
  if (a === "appt") {
    const [ref, start] = v.split("|");
    Object.assign(s, { ref, slots: null, sure: false, note: null, date: local(config.business.zone, Number(start)).date });
    s.today = s.date === today();
    await (wide.matches ? load() : goto("diary"));
    showPanel();
    return focus(".panel") || home(".dia");
  }
  if (a === "sday") { Object.assign(s, { date: v, today: v === today(), ref: "", slots: null, sure: false, note: null }); return load(); }
  if (a === "open1") { Object.assign(s, { ref: s.ref === v ? "" : v, slots: null, sure: false, note: null }); repaint(); return s.ref ? showPanel() : undefined; }
  if (a === "smv") {
    const ref = s.ref;
    try { const { slots } = await staffCall(`times?ref=${encodeURIComponent(ref)}`); if (s.ref === ref) s.slots = slots; } // late times are not offered under another appointment
    catch (e) { if (e.status === 401) s.out = true; else s.note = { where: "diary", bad: true, text: e.message || "The times couldn't load. Check your connection and try again." }; }
    repaint();
    return focus(".panel button.blk") || focus(".panel");
  }
  if (a === "st") {
    const [staff, start] = v.split("|"), ref = s.ref, hears = hearsOf(booking());
    await act("diary", "change", { tool: "staff_move", args: { moves: [{ ref, staff, start: Number(start) }] } }, { said: `Moved.${hears}`, after: (out) => {
      s.slots = null;
      if (out?.ok) { s.date = local(config.business.zone, Number(start)).date; s.today = s.date === today(); s.ref = ""; }
    } });
    return home(".dia");
  }
  if (a === "scx" || a === "scn") { s.sure = a === "scx"; repaint(); return focus(s.sure ? '.panel [data-a="scn"]' : '.panel [data-a="scx"]'); }
  if (a === "scy") { const ref = s.ref, hears = hearsOf(booking()); await act("diary", "change", { tool: "staff_cancel", args: { ref } }, { said: `Canceled.${hears}`, after: (out) => { s.sure = false; if (out?.ok) s.ref = ""; } }); return home(".dia"); }
  if (a === "clear" || a === "react") { await act("diary", "change", { tool: "record_patch_test", args: { ref: s.ref, result: a === "clear" ? "clear" : "reaction" } }, { said: "Patch test result recorded." }); return focus(".panel") || home(".dia"); }
  if (a === "remind") { await act("diary", "reminders", {}, { said: (out) => (out.sent ? `${out.sent} ${out.sent === 1 ? "reminder" : "reminders"} sent.` : "No reminder is due now.") }); return focus(".rem"); }
  const id = s.chat?.id;
  // A redraw waits while a button is down, so the chat on the screen can be another than the newest read: then nothing is done to either.
  if (["take", "return", "ccx", "close", "resend"].includes(a) && onScreen() !== id) return;
  if (a === "take") {
    await act("chat", "take", { chat: id });
    const box = document.getElementById(`rep-${id}`);
    if (!box) return home(".chat");
    box.focus({ preventScroll: true });
    return box.setSelectionRange(box.value.length, box.value.length); // typing goes on after the greeting
  }
  if (a === "ccx" || a === "ccn") { s.closing = a === "ccx" ? id : ""; repaint(); return focus(s.closing ? '.back [data-a="ccn"]' : '.back [data-a="ccx"]'); }
  if (a === "close" && s.closing !== id) return; // handed back or closed by a colleague meanwhile
  if (a === "close" && v !== reaches(s.chat)) { repaint(); tell(root.querySelector("#closing").textContent); return focus('.back [data-a="ccn"]'); } // the words were out of date: read them first
  if (a === "return" || a === "close") { s.warning = null; await act("chat", a, { chat: id }, { after: () => { s.closing = ""; } }); return home(".chat"); }
  if (a === "resend") { const m = s.chat.messages.find((x) => String(x.seq) === v); if (m) await reply(id, m.english ?? m.text); return back(); }
  if (a === "anyway") { await reply(s.warning.chat, s.warning.text, s.warning.translated); return back(); }
  if (a === "yes" || a === "no") {
    const r = s.inbox.requests.find((x) => x.change === v), hears = told(r?.name, (s.inbox.chats.find((c) => c.id === r?.chat)?.status ?? "closed") === "closed" ? "later" : "now");
    await act("chat", "answer", { change: v, agree: a === "yes" }, { said: `${a === "yes" ? "Approved. The diary is changed." : "Declined. The appointment stays."}${hears}` });
    return home(".chat");
  }
}
const onScreen = () => root.querySelector(".talk")?.dataset.key;
/** An opened appointment is said above the day; on a long page that is out of sight. */
const showPanel = () => root.querySelector(".panel")?.scrollIntoView({ block: "nearest" });

async function reply(chat, text, anyway) {
  s.closing = ""; // still talking
  if (kept.tries[chat]?.text !== text) { kept.tries[chat] = { text, id: crypto.randomUUID() }; keep(); }
  const { id } = kept.tries[chat];
  const out = await act("chat", "reply", { chat, text, id, ...(anyway ? { anyway } : {}) }, { done: () => s.chat?.messages.some((m) => m.id === id) });
  if (!out) return;
  if (out.sent) return went(chat, text);
  s.warning = out.warning === "numbers" ? { chat, text, translated: out.translated } : null;
  if (out.warning === "outside_window") s.note = { where: "chat", chat, bad: true, text: "Not sent. WhatsApp allows a free reply only within 24 hours of the customer's last message." };
  if (out.warning === "not_with_staff") s.note = { where: "chat", chat, bad: true, text: "Not sent. Take over the chat first." };
  repaint();
  if (s.note) tell(s.note.text);
}
/** It arrived: the box is empty again, unless more was typed meanwhile. */
function went(chat, text) {
  Object.assign(s, { warning: null, note: null });
  delete kept.tries[chat];
  s.greeted.add(chat);
  const box = document.getElementById(`rep-${chat}`);
  if ((box?.value ?? kept.drafts[chat] ?? "").trim() === text) { if (box) box.value = box.defaultValue = ""; delete kept.drafts[chat]; }
  keep();
  repaint();
  tell("Sent.");
}

async function rename(name) {
  if (s.busy || !name) return;
  s.busy = true;
  repaint();
  try { s.me = await staffCall("name", { name }); Object.assign(s, { naming: false, taken: "", busy: false }); await load(); home(".chat"); }
  catch (e) { s.busy = false; if (e.status === 401) s.out = true; s.taken = e.status ? e.message : "Not saved. Check your connection and try again."; repaint(); document.getElementById("name")?.focus(); }
}

// ---------------------------------------------------------------- the chats

const time = (utc) => (local(config.business.zone, utc).date === today() ? clock(p.english, utc) : shortDay(p.english, local(config.business.zone, utc).date).split(",")[0]);
const inTongue = (c) => (c.language && c.language !== "en" ? `, ${tongues.of(c.language)}` : "");
const wish = (r) => `Wants to ${r.kind === "move" ? "move" : "cancel"}, needs your yes`;
const has = (c) => (c.takenBy === s.me.name ? "You have" : c.takenBy ? `${c.takenBy} has` : "Staff have");
function lastWords(m) {
  if (!m) return "";
  return m.out ? `Assistant: ${p.plain(m.out, p.english)}` : m.by ? `${m.by}: ${m.english || m.text}` : m.input ? tapLabel(m.input, p.english) : m.english || m.text;
}
function row(c) {
  const asks = requestsOf(c.id)[0], on = c.id === s.chatId && chatShown();
  const why = asks ? wish(asks) : c.status === "waiting" ? `${REASON[c.reason] ?? "Needs a person"}${inTongue(c)}` : c.status === "staff" ? `${has(c)} it${inTongue(c)}` : "";
  return html`<li${waits(c) ? html` class="wants"` : ""}><button data-a="sel" data-v="${c.id}"${on ? html` aria-current="true"` : ""}><b>${c.name}</b>${c.gone ? "" : html`<time class="num">${time(waits(c) ? c.since : c.lastAt)}</time>`}${why ? html`<span>${why}</span>` : html`<span class="last">${lastWords(c.last)}</span>`}${c.unread && !on ? html`<b class="n num">${c.unread}<span class="sr"> new</span></b>` : ""}</button></li>`;
}
function list() {
  const all = rows(), rest = all.filter((c) => !waits(c)), staff = rest.filter((c) => c.status === "staff");
  const groups = [["Waiting for staff", all.filter(waits)], ["With staff", [...staff.filter((c) => c.takenBy === s.me.name), ...staff.filter((c) => c.takenBy !== s.me.name)]], ["With the assistant", rest.filter((c) => c.status === "assistant")], ["Closed", rest.filter((c) => c.status === "closed")]];
  return html`<section class="list" aria-label="Chats" data-scroll="list">${groups.map(([title, chats]) => (chats.length ? html`<h2>${title}</h2><ul>${chats.map(row)}</ul>` : ""))}</section>`;
}

const noted = (where) => (s.note?.where === where && (where !== "chat" || s.note.chat === s.chatId) ? html`<p class="${s.note.bad ? "failed" : "saved"}"${s.note.bad ? html` role="alert"` : ""}>${s.note.bad ? icon("warn") : ""}<span>${s.note.text}</span></p>` : "");
const signedOut = () => html`<div class="stop" role="alert"><h3>You're signed out</h3><p>Sign in again to go on. What you typed is kept.</p><button class="go" data-a="again">Sign in again</button></div>`;
const off = () => (s.busy || s.out ? html` disabled` : "");

function answer(chat, asks) {
  const mine = chat.takenBy === s.me.name;
  if (chat.status !== "staff") return html`${s.out ? signedOut() : ""}${noted("chat")}${chat.status === "closed" ? html`<p class="soft">This chat is closed. If ${chat.name} writes again, a new chat opens with the assistant.</p>` : html`<button class="${asks.length ? "plain" : "go"} full" data-a="take"${off()}>Take over</button>`}`;
  const greet = mine && !s.greeted.has(chat.id) && !chat.messages.some((m) => m.who === "staff" && m.by === s.me.name) ? `Hello, this is ${s.me.name}. How can I help?` : "";
  return html`${s.out ? signedOut() : ""}
    ${s.warning?.chat === chat.id ? html`<div class="req" role="alert"><h3>Check the numbers</h3><p>You wrote ${numbers(s.warning.text)}. The translation says ${numbers(s.warning.translated)}. Change your reply, or send this anyway:</p><p dir="auto">${s.warning.translated}</p><div class="two"><button class="plain" data-a="anyway"${off()}>Send anyway</button></div></div>` : ""}
    ${noted("chat")}${mine ? "" : html`<p class="soft whose">${chat.takenBy || "A colleague"} is answering. You can write too.</p>`}
    <form class="say" data-f="reply"><label class="sr" for="rep-${chat.id}">Reply to ${chat.name}</label><textarea id="rep-${chat.id}" autocomplete="off" maxlength="1000" rows="1" placeholder="Write a reply">${kept.drafts[chat.id] ?? greet}</textarea><button aria-label="Send"${off()}>${icon("send")}</button></form>
    ${chat.language === "en" ? "" : html`<p class="sample">${chat.name} reads it in ${tongues.of(chat.language)}.</p>`}
    ${s.closing === chat.id ? html`<div class="back" role="group" aria-labelledby="closing"><p id="closing">Close this chat? ${chat.name} ${reaches(chat) === "now" ? "is told at once." : "won't be told: their last message is more than 24 hours old."}</p><div class="two"><button class="plain" data-a="close" data-v="${reaches(chat)}"${off()}>Yes, close</button><button class="plain" data-a="ccn"${off()}>Keep it open</button></div></div>`
    : html`<div class="two back"><button class="plain" data-a="return"${off()}>Return to assistant</button><button class="plain" data-a="ccx"${off()}>Close</button></div>`}`;
}
/** The same words were sent again since: pressing once more would send the customer a second copy. */
const again = (m, chat) => chat.messages.some((x) => x.seq > m.seq && x.who === "staff" && (x.english ?? x.text) === (m.english ?? m.text));
/** One of the customer's appointments: pressed, it opens in the diary. */
function about(x) {
  const date = local(config.business.zone, x.start).date, day = date === today() ? "today" : date === addDays(today(), 1) ? "tomorrow" : shortDay(p.english, date);
  return html`<button class="blk ${colorOf(config.business, x.staff)}" data-a="appt" data-v="${x.ref}|${x.start}"><span>${serviceName(p.english, x.service)}, ${day}, ${clock(p.english, x.start)}, with ${staffName(p.english, x.staff)}</span></button>`;
}
function chat() {
  const c = rows().find((x) => x.id === s.chatId);
  if (!c) return html`<section class="chat all" aria-label="Chat"><div class="none"><h2 data-home tabindex="-1">No chats yet</h2><p>Messages to your WhatsApp number appear here. The assistant answers first, and calls you when a person is needed.</p></div></section>`;
  const asks = requestsOf(c.id), full = s.chat?.id === c.id ? s.chat : null;
  const state = asks.length ? "Needs your yes" : c.status === "waiting" ? REASON[c.reason] ?? "Needs a person" : c.status === "staff" ? `${has(c)} this chat` : c.status === "closed" ? "Closed" : "With the assistant";
  return html`<section class="chat" aria-label="Chat with ${c.name}"><div class="talkhead"><button class="x backto" data-a="list" aria-label="Back to the chats">${icon("prev")}</button><h2 data-home tabindex="-1">${c.name}</h2><p class="soft">${state}</p></div>
    ${full?.bookings.length ? html`<div class="about" role="group" aria-label="Appointments">${full.bookings.map(about)}</div>` : ""}
    ${asks.map((r) => p.request(r, s.busy || s.out))}
    ${full ? html`<div class="talk" data-end tabindex="0" role="region" data-key="${full.id}" aria-label="Messages with ${full.name}">${full.messages.map((m) => html`<div>${p.said(m, full, m.by || "Staff")}${m.undelivered ? html`<p class="failed">${icon("warn")}<span>${UNSENT[m.undelivered]}</span>${m.undelivered === "failed" && c.status === "staff" && m.who === "staff" && !again(m, full) ? html`<button class="link" data-a="resend" data-v="${m.seq}"${off()}>Try again</button>` : ""}</p>` : ""}</div>`)}</div><div class="answer">${answer({ ...full, status: c.status, takenBy: c.takenBy }, asks)}</div>`
      : c.gone ? html`<p class="soft">The messages of this chat are no longer kept.</p>${noted("chat")}` : html`<p class="soft">${s.out ? "Sign in again to see the messages." : s.lost ? "The messages couldn't load." : "Loading the messages"}</p>`}</section>`;
}

// ---------------------------------------------------------------- the diary and the list of who did what

function diary() {
  const d = s.diary, date = d?.date ?? s.date, e = p.english, b = config.business;
  if (!d) return html`<section class="dia" aria-label="Diary"><p class="soft">${s.out ? "Sign in again to see the diary." : s.lost ? "The diary couldn't load." : "Loading the diary"}</p></section>`;
  const hours = d.open ?? ["10:00", "19:00"], from = minutesOf(hours[0]), to = minutesOf(hours[1]), pos = (m) => ((m - from) / (to - from)) * 100;
  const marks = Array.from({ length: Math.floor((to - from) / 60) + 1 }, (_, i) => from + i * 60);
  const minute = minuteOfDay(b.zone, now()), line = d.open && date === today() && minute >= from && minute <= to ? minute : null, x = booking();
  return html`<section class="dia" aria-label="Diary" data-scroll="diary"><div class="when">
      <button class="x" id="day-before" data-a="sday" data-v="${addDays(date, -1)}" aria-label="Day before"${date <= addDays(today(), -LOOK_BACK) ? html` disabled` : ""}>${icon("prev")}</button>
      <h2 data-home tabindex="-1"><span class="lg">${date === today() ? "Today, " : ""}${longDay(e, date)}</span><span class="sm">${date === today() ? shortDay(e, date).replace(/^[^,]+/, "Today") : shortDay(e, date)}</span></h2>
      <button class="x" id="day-after" data-a="sday" data-v="${addDays(date, 1)}" aria-label="Day after"${date >= addDays(today(), b.aheadDays) ? html` disabled` : ""}>${icon("next")}</button>
      <button class="plain rem" data-a="remind"${off()}>Send reminders due</button></div>
    ${noted("diary")}${x ? p.panel(x, { slots: s.slots, date, off: s.busy || s.out, sure: s.sure && `Cancel this appointment?${hearsOf(x)}` }) : ""}
    <div class="day"><span></span>${d.staff.map((y) => html`<h3><span class="key ${colorOf(b, y.id)}"></span>${y.name}</h3>`)}
      <div class="hrs num">${marks.map((m) => (line !== null && Math.abs(m - line) < 22 ? "" : html`<span data-y="${pos(m)}">${hourLabel(m)}</span>`))}${line === null ? "" : html`<span class="now" data-y="${pos(line)}">${clock(e, now())}</span>`}</div>
      ${d.staff.map((y) => html`<div class="col">${y.off ? html`<div class="off"><span>${d.open ? "Day off" : "Closed"}</span></div>` : marks.map((m) => html`<i data-y="${pos(m)}"></i>`)}
        ${y.bookings.map((z) => appointment(z, y.id, p.block(from, to, z.start, z.end)))}${line === null || y.off ? "" : html`<span class="now" data-y="${pos(line)}"></span>`}</div>`)}</div></section>`;
}
function appointment(x, staff, at) {
  const service = serviceName(p.english, x.service).toLowerCase(), when = clock(p.english, x.start), note = x.flagged ? "Reaction: cancel this" : x.needsResult ? "Needs patch test result" : "";
  const size = at.minutes < 30 ? " tiny" : at.minutes < 45 ? " short" : "";
  const words = x.fresh
    ? html`<span class="newly"><b>${x.name},</b> <b>new</b></span>${size ? html`<span class="sr"> ${when}</span>` : html` ${when}`}<span class="${size ? "sr" : "lg"}">, ${service}</span>`
    : html`<b>${x.name}</b> ${service}<span class="sr">, ${when}</span>`;
  const more = note ? html`<span class="${size ? "sr" : "what"}"> ${note}</span>` : "";
  return html`<button class="ap ${colorOf(config.business, staff)}${x.fresh ? " mine" : ""}${size}" data-y="${at.y}" data-h="${at.h}" data-a="open1" data-v="${x.ref}" aria-expanded="${s.ref === x.ref}">${x.fresh ? html`<span>${words}${more}</span>` : [words, more]}</button>`;
}
function activity() {
  const all = s.activity?.rows ?? [], people = [...new Set(all.map((r) => r.chat).filter(Boolean))], zone = config.business.zone;
  const days = new Map();
  for (const r of all.filter((x) => !s.who || x.chat === s.who)) { const d = local(zone, r.at).date; days.set(d, [...(days.get(d) ?? []), r]); }
  return html`<div class="work one"><section data-scroll="acts" aria-label="Activity"><div class="when"><h2 data-home tabindex="-1">Activity</h2><label class="lang"><span>Chat</span> ${dropdown("who", html`<option value="">All</option>${people.map((n) => html`<option value="${n}"${n === s.who ? html` selected` : ""}>${n}</option>`)}`)}</label></div>
    <p class="hint">Who did what, newest first. Nobody can edit this list.</p>
    ${days.size ? [...days].map(([d, acts]) => html`${d === today() ? "" : html`<h3 class="on">${longDay(p.english, d)}</h3>`}<ol class="acts">${acts.map((r) => html`<li><time class="num">${clock(p.english, r.at)}</time><b>${r.who}</b><span>${r.what}</span><span class="for">${r.chat}</span></li>`)}</ol>`) : html`<p>${s.activity ? "Nothing has happened yet." : s.out ? "Sign in again to see the list." : s.lost ? "The list couldn't load." : "Loading the list"}</p>`}</section></div>`;
}

// ---------------------------------------------------------------- the page

function top() {
  const n = rows().filter(waits).length, count = n ? html`<b class="n">${n}<span class="sr"> waiting</span></b>` : "";
  const tab = (cls, view, name, on, sign, more = "") => html`<button${cls ? html` class="${cls}"` : ""} data-a="view" data-v="${view}" aria-pressed="${on}">${icon(sign)}${name}${more}</button>`;
  return html`<header class="top"><h1>${config.business.name}</h1>
    <nav class="tabs" aria-label="Staff screens">${tab("wide", "inbox", "Inbox and diary", s.view !== "activity", "chat", count)}${tab("small", "inbox", "Inbox", s.view === "inbox", "chat", count)}${tab("small", "diary", "Diary", s.view === "diary", "cal")}${tab("", "activity", "Activity", s.view === "activity", "list")}</nav>
    <details class="me"${s.menu || !narrow.matches ? html` open` : ""}><summary aria-label="${s.me.name}, menu">${icon("person")}${s.me.name}</summary><div><p><b>${s.me.name}</b><br><span class="soft">${s.me.email}</span></p><button data-a="rename" title="Change your name">${icon("person")}<span class="bar1">${s.me.name}</span><span class="menu1">Change name</span></button><button data-a="theme" aria-label="Switch to ${dark() ? "light" : "dark"} colors">${icon(dark() ? "sun" : "moon")}<span class="menu1">${dark() ? "Light" : "Dark"} colors</span></button><button data-a="signout">${icon("out")}Sign out</button></div></details></header>`;
}
const plainTop = () => html`<header class="top"><h1>${config?.business.name ?? "Staff page"}</h1></header>`;
const naming = () => html`${plainTop()}<div class="first"><form data-f="name"><h2>What should we call you?</h2><p>Your name goes in your first reply to a customer, and beside what you do here, so colleagues know who has a chat.</p>
  <label for="name">Your name</label><input id="name" autocomplete="given-name" maxlength="40" required value="${s.me.name}"${s.taken ? html` aria-invalid="true" aria-describedby="bad"` : ""}>${s.taken ? html`<p class="bad" id="bad" role="alert">${icon("warn")}<span>${s.taken}</span></p>` : ""}
  <button class="go"${s.busy ? html` disabled` : ""}>Save name</button>${s.me.name ? html`<button type="button" class="plain" data-a="keepname">Cancel</button>` : ""}
  <p class="soft">Signed in as ${s.me.email}. <button type="button" class="link" data-a="signout">Sign out</button></p></form></div>`;
/** Nothing could be shown yet: signed out, or out of reach. */
const shut = () => html`${plainTop()}<div class="first"><div>${s.out ? html`<h2>You're signed out</h2><p>Sign in again to go on.</p><button class="go" data-a="again">Sign in again</button>` : html`<h2>The page couldn't load</h2><p>${s.lost === "No connection." ? "Check your connection and try again." : s.lost}</p><button class="go" data-a="retry">Try again</button>`}</div></div>`;

function repaint() {
  if (!config || !s.me) { if (s.out || s.lost) paint(root, shut()); return; }
  if (s.naming || !s.me.name) { document.title = `${config.business.name}, staff`; return paint(root, naming()); }
  if (!s.inbox) return s.out || s.lost ? paint(root, shut()) : undefined;
  const n = rows().filter(waits).length, inChat = chatShown() && s.chat?.id === s.chatId;
  document.title = `${n ? `(${n}) ` : ""}${config.business.name}, staff`;
  // Said where the reply is typed when a chat is open, and under the top line otherwise.
  const line = s.out ? (inChat ? "" : html`<p class="line" role="alert">${icon("warn")}<span>You're signed out.</span><button class="link" data-a="again">Sign in again</button></p>`)
    : s.lost ? html`<p class="line" role="status">${icon("warn")}<span>${s.lost} This is how things stood at ${clock(p.english, s.at)}.</span></p>` : "";
  root.toggleAttribute("data-line", !!line);
  paint(root, html`${top()}${line}${s.view === "activity" ? activity() : html`<div class="work" data-view="${s.view}"${rows().some((c) => c.id === s.open) || !rows().length ? html` data-in` : ""}>${rows().length ? list() : ""}${chat()}${diary()}</div>`}`);
  under(root.querySelector(".talk"));
}

function read() {
  const [view, id = ""] = location.hash.slice(1).split("/");
  s.view = view === "diary" || view === "activity" ? view : "inbox";
  try { s.open = view === "inbox" ? decodeURIComponent(id) : ""; } catch { s.open = ""; } // a broken link opens the list
}
function goto(where) {
  if (location.hash.slice(1) !== where) history.pushState(null, "", where === "inbox" ? location.pathname : `#${where}`);
  return route();
}
async function route() {
  const was = s.chatId;
  read();
  if (s.open) s.chatId = s.open;
  if (s.chatId !== was) Object.assign(s, { chat: null, warning: null, note: null, sure: false });
  Object.assign(s, { menu: false, closing: "" });
  repaint();
  await load();
}

addEventListener("click", (e) => {
  const button = e.target.closest("button[data-a]");
  if (twice(e)) return;
  if (button && !button.disabled) return void press(button.dataset.a, button.dataset.v);
  if (e.target.closest("summary")) s.menu = !e.target.closest("details").open;
  else if (s.menu && !e.target.closest(".me")) { s.menu = false; repaint(); }
});
// Enter sends; Shift and Enter start a new line. A phone's keyboard has no such pair, so there Enter starts a line and the arrow sends. A word still being composed (Hindi, Japanese) keeps its Enter.
addEventListener("keydown", (e) => { if (e.key === "Enter" && !touch.matches && !e.shiftKey && !e.isComposing && e.target.matches?.(".say textarea")) { e.preventDefault(); if (!e.repeat) e.target.form.requestSubmit(); } });
addEventListener("keydown", (e) => { if (e.key === "Escape" && s.menu) { s.menu = false; repaint(); root.querySelector(".me summary")?.focus(); } });
for (const kind of ["pointerdown", "keydown"]) addEventListener(kind, (e) => { if (e.target.matches?.("select")) s.listAt = Date.now(); }, true);
addEventListener("input", (e) => {
  if (!e.target.id?.startsWith("rep-")) return;
  kept.drafts[e.target.id.slice(4)] = e.target.value;
  keep();
  const talk = root.querySelector(".talk"); // the box grew over it: a chat read at its end stays there
  if (talk && !scrolledBack.has(talk)) talk.scrollTop = talk.scrollHeight;
});
const scrolledBack = new WeakSet();
/** Messages that have scrolled away under what stands above them get a line there. */
const under = (talk) => talk?.toggleAttribute("data-under", talk.scrollTop > 0);
addEventListener("scroll", ({ target: e }) => {
  if (!e.matches?.(".talk")) return;
  scrolledBack[e.scrollHeight - e.scrollTop - e.clientHeight > 8 ? "add" : "delete"](e);
  under(e);
}, true);
addEventListener("change", (e) => { if (e.target.id === "who") { s.who = e.target.value; repaint(); } });
addEventListener("submit", (e) => {
  e.preventDefault();
  const text = e.target.querySelector("input, textarea").value.trim();
  if (e.target.dataset.f === "name") return void rename(text);
  if (text && !s.out && onScreen() === s.chat?.id) reply(s.chat.id, text);
});

let started = false;
async function start() {
  try {
    [config, s.me] = await Promise.all([config ?? call("config"), staffCall("me")]);
  } catch (e) {
    Object.assign(s, { out: e.status === 401, lost: e.status ? "The salon's system didn't answer. Try again in a minute." : "No connection." });
    return repaint();
  }
  staffCall.email = s.me.email;
  p = parts(config, 3);
  Object.assign(s, { out: false, lost: "" });
  recall(s.me.email);
  if (kept.place && !location.hash) history.replaceState(null, "", kept.place);
  kept.place = "";
  keep();
  read();
  s.chatId = s.open;
  if (!s.me.name) { repaint(); document.getElementById("name")?.focus(); }
  await load();
  if (started) return;
  started = true;
  for (const kind of ["popstate", "hashchange"]) addEventListener(kind, route);
  darker.addEventListener("change", repaint);
  for (const m of [wide, narrow]) m.addEventListener("change", () => { repaint(); load(); });
  // Every 10 seconds, every 30 in the background: the tab's title still counts who waits.
  let looked = Date.now();
  const look = () => { if (s.busy || s.naming || !s.me.name) return; looked = Date.now(); load({ quiet: true }); };
  setInterval(() => { if (document.visibilityState === "visible" || Date.now() - looked >= 29_000) look(); }, 10_000);
  for (const [on, kind] of [[document, "visibilitychange"], [globalThis, "online"]]) on.addEventListener(kind, () => { if (document.visibilityState === "visible") look(); });
}
start();
