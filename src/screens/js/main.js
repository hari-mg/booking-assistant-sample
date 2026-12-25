// The demo page: the customer on the left, staff on the right, and the two pages about it. The address keeps your place.
import { call, desk } from "./api.js";
import { createChat } from "./chat.js";
import { colorOf, dropdown, html, icon, paint, tell, twice } from "./dom.js";
import { how, report } from "./pages.js";
import { createPhone } from "./phone.js";
import { createStaff } from "./staff.js";
import { clock, local, longDay, money, shortDay } from "./words.js";

const CASE_STUDY = "https://hariharanmohan.com/samples/booking-assistant/"; // about this sample, on its maker's site
const root = document.getElementById("app");
const narrow = matchMedia("(max-width: 56.25em)"), darker = matchMedia("(prefers-color-scheme: dark)");
const ui = { page: "demo", side: "customer", channel: "web", open: true, free: null, menu: false, news: false };
let config, chat, phone, staff;

const dark = () => (document.documentElement.dataset.theme ?? (darker.matches ? "dark" : "light")) === "dark";

function read() {
  const [first = "", view, id] = location.hash.slice(1).split("/");
  ui.page = first === "report" || first === "how" ? first : "demo";
  ui.side = first === "staff" ? "staff" : "customer";
  if (first === "staff" && ["diary", "inbox", "activity"].includes(view)) { staff.state.view = view; if (id) staff.state.chatId = id; }
}
function goto(where) {
  const next = where ? `#${where}` : location.pathname;
  if (where ? location.hash === next : !location.hash) return route();
  history.pushState(null, "", next);
  return route();
}
async function route() {
  read();
  ui.menu = false;
  if (ui.side === "staff") ui.news = false;
  repaint();
  if (ui.page === "demo") await staff.load();
}

/** Something the customer or staff did: read both sides again. */
async function changed() {
  const last = chat.state.last.findLast((m) => m.who === "assistant")?.out ?? phone.state.fresh;
  chat.state.last = [];
  phone.state.fresh = null;
  const items = last?.kind === "done" || last?.kind === "card" ? last.items : last?.kind === "move_card" ? last.to : last?.kind === "times" || last?.kind === "days" ? last.slots : null;
  if (items?.length) { staff.state.date = local(config.business.zone, items[0].start).date; staff.state.ref = ""; }
  if (last?.kind === "done" && ui.side === "customer") ui.news = true;
  // A booking slides into its place in the diary, once (DESIGN.md).
  if (last?.kind === "done" && (last.what === "booked" || last.what === "moved")) staff.state.fresh = { ref: last.items[0].ref, at: Date.now() };
  // Offline, the next look brings these up to date; staff.load says when it can't.
  await Promise.all([free(), chat.state.busy ? null : chat.load().catch(() => {}), ui.channel === "wa" && !phone.state.busy ? phone.load().catch(() => {}) : null]);
  await staff.load();
}

function strip() {
  const pages = [["demo", "Demo"], ["report", "Test report"], ["how", "How it works"]];
  return html`<header class="strip"><h1>Booking assistant<span class="lg"> that hands over to your staff</span></h1><p class="sample">Sample project with <span class="nb">made-up</span> data, ready for WhatsApp</p>
    <details class="menu"${ui.menu || !narrow.matches ? html` open` : ""}><summary aria-label="Menu">${icon("menu")}</summary><nav aria-label="Pages">${pages.map(([k, n]) => html`<button data-a="page" data-v="${k}"${ui.page === k ? html` aria-current="page"` : ""}>${n}</button>`)}<a href="${CASE_STUDY}">Case study</a><button class="th" data-a="theme" aria-label="Switch to ${dark() ? "light" : "dark"} colors">${icon(dark() ? "sun" : "moon")}<span class="sm">${dark() ? "Light" : "Dark"} colors</span></button>${ui.page === "demo" ? html`<button class="re" data-a="again">${icon("reset")}Start again</button>` : ""}</nav></details></header>`;
}

/** The salon's own page, with a free time per stylist. */
function shop() {
  const b = config.business, v = chat.voice(), english = { ...v, set: "en", words: config.words.en, names: config.names.en };
  const shown = ["haircut", "blow_dry", "full_color", b.patchTest].flatMap((id) => b.services.find((s) => s.id === id) ?? []);
  const lasts = (m) => (m < 120 ? `${m} minutes` : `${m / 60} hours`);
  // Only who does what this page lists. Pressing one asks the chat for that stylist's times.
  const team = b.staff.filter((s) => shown.some((x) => x.staff.includes(s.id)));
  const times = (ui.free?.times ?? []).filter((t) => team.some((s) => s.id === t.staff)), day = times.length ? local(b.zone, Math.min(...times.map((t) => t.start))).date : "";
  return html`<div class="shop" data-scroll="shop" tabindex="0" role="region" aria-label="Salon page"><div><h2>Hair and beauty in Chicago</h2><p class="hours">Open Tuesday to Sunday, <span class="nb">10&nbsp;am to 7&nbsp;pm</span></p></div>
    <dl>${shown.map((s) => html`<div><dt>${config.names.en[s.id]}</dt><dd class="long">${lasts(s.minutes)}</dd><dd class="num">${money(english, s.price)}</dd></div>`)}</dl>
    <div class="next"><p>${day ? `Free on ${longDay(english, day).split(",")[0]}, for example` : "Our stylists"}</p><ul class="team" aria-label="Stylists">${team.map((s) => {
      const t = times.find((x) => x.staff === s.id), date = t && local(b.zone, t.start).date;
      const first = b.services.find((x) => x.staff.includes(s.id)).id; // what the free time shown is for (src/web/api.ts, freeNow)
      return html`<li><button class="${colorOf(b, s.id)}" data-a="with" data-v="${first}|${s.id}"${chat.state.busy ? html` disabled` : ""}><span>${s.name}</span> <span>Book</span> <b class="num">${t ? `${date === day ? "" : `${shortDay(english, date).split(",")[0]} `}${clock(english, t.start)}` : ""}</b></button></li>`;
    })}</ul></div></div>`;
}

function customer() {
  const lang = ui.channel === "wa" ? phone.state.language ?? chat.state.language : chat.state.language;
  const site = ui.channel === "wa" ? phone.render() : html`${shop()}${ui.open ? chat.render() : html`<button class="launch" data-a="open">${icon("chat")}${chat.voice().words.web.open}</button>`}`;
  return html`<section class="cust" aria-label="What customers see"><div class="bar"><h2><span class="lg">Your customer </span>Nina sees</h2>
      <div class="chan" role="group" aria-label="Where the customer writes">${[["web", "Website"], ["wa", "WhatsApp"]].map(([k, n]) => html`<button data-a="channel" data-v="${k}" aria-pressed="${ui.channel === k}">${n}</button>`)}</div>
      <button class="again" data-a="again" title="Start again">${icon("reset")}<span>Start again</span></button>
      <label class="lang"><span class="sr">Customer's language</span>${dropdown("lang", Object.entries(config.languageNames).map(([k, name]) => html`<option value="${k}" lang="${k}"${k === lang ? html` selected` : ""}>${name}</option>`))}</label></div>
    <div class="site">${ui.channel === "wa" ? "" : html`<div class="name"><b>${config.business.name}</b></div>`}${site}</div></section>`;
}

function repaint() {
  if (!config) return;
  Object.assign(root.dataset, { side: ui.side, view: staff.state.view, ch: ui.channel, open: ui.open ? "1" : "0", page: ui.page });
  if (ui.page !== "demo") paint(root, html`${strip()}<div class="paper" data-scroll="paper-${ui.page}">${ui.page === "report" ? report(config) : how()}</div>`);
  else {
    const dot = ui.side !== "staff" && (staff.waiting() || ui.news);
    paint(root, html`${strip()}<div class="sides" role="group" aria-label="Whose side">${[["customer", "Customer"], ["staff", "Staff"]].map(([k, n]) => html`<button data-a="side" data-v="${k}" aria-pressed="${ui.side === k}">${n}${k === "staff" && dot ? html`<b class="dot"><span class="sr">, new</span></b>` : ""}</button>`)}</div>
      ${customer()}${config.staff ? html`<section class="staff" data-scroll="staff-${staff.state.view}" aria-label="What staff see">${staff.render()}</section>` : ""}`);
  }
  root.dataset.ready = "1";
}

async function free() {
  try { ui.free = await call("free"); } catch { ui.free = null; }
}
async function again() {
  ui.menu = false;
  if (desk.get()) { try { await call("reset", {}); } catch { /* cleared already, or unreachable: this browser starts afresh anyway */ } }
  desk.clear();
  chat.reset(); phone.reset(); staff.reset();
  Object.assign(ui, { open: true, news: false });
  await free();
  staff.state.date = ui.free?.times[0] ? local(config.business.zone, ui.free.times[0].start).date : "";
  await goto("");
  tell("The demo starts again.");
}

/** After a press in the chat, the keyboard goes to what came back. */
const focusChat = () => { if (document.activeElement === document.body) root.querySelector(".cust [data-now]")?.focus({ preventScroll: true }); };

async function press(button) {
  const { a, v } = button.dataset;
  if (a === "page") return goto(v === "demo" ? "" : v);
  if (a === "theme") {
    document.documentElement.dataset.theme = dark() ? "light" : "dark";
    try { localStorage.setItem("theme", document.documentElement.dataset.theme); } catch { /* kept for this page only */ }
    return repaint();
  }
  if (a === "side") return goto(v === "staff" ? `staff/${staff.state.view}` : "");
  if (a === "toinbox") {
    const id = ui.channel === "wa" ? phone.state.id : chat.state.id;
    return goto(id ? `staff/inbox/${id}` : "staff/inbox");
  }
  if (a === "todiary") return goto("staff/diary");
  if (button.closest(".staff")) {
    await staff.press(a, v);
    // A button that did its work may be gone; the keyboard stays on the staff side.
    if (document.activeElement === document.body) root.querySelector('.staff .views [aria-pressed="true"]')?.focus({ preventScroll: true });
    return;
  }
  if (a === "shut" || a === "open") { ui.open = a === "open"; repaint(); return root.querySelector(ui.open ? ".win .person" : ".launch")?.focus(); }
  if (a === "channel") { ui.channel = v; repaint(); if (v === "wa") await phone.load().catch(() => {}); return repaint(); }
  if (a === "again") return again();
  if (a === "with") {
    ui.open = true;
    const asked = chat.press("book", v);
    root.querySelector(".win [data-now]")?.focus({ preventScroll: true });
    await asked;
    return focusChat();
  }
  await (ui.channel === "wa" ? phone : chat).press(a, v);
  focusChat();
}

addEventListener("click", (e) => {
  const button = e.target.closest("button[data-a]");
  if (twice(e)) return;
  if (button && !button.disabled) press(button);
  else if (e.target.closest("summary")) ui.menu = !e.target.closest("details").open;
});
addEventListener("change", (e) => {
  if (e.target.id === "lang") (ui.channel === "wa" ? phone : chat).setLanguage(e.target.value);
  if (e.target.id === "who") { staff.state.who = e.target.value; repaint(); }
});
addEventListener("submit", (e) => {
  e.preventDefault();
  const input = e.target.querySelector("input");
  if (e.target.dataset.f === "reply") return staff.submit(input);
  (ui.channel === "wa" ? phone : chat).submit(input);
});

async function start() {
  [config] = await Promise.all([call("config"), free()]); // together: a visitor far from the server waits for every round trip
  chat = createChat(config, { repaint, changed, hints: config.staff });
  const hints = () => config.staff && staff.state.inbox.chats.some((c) => c.channel === "wa" && ["waiting", "staff"].includes(c.status));
  phone = createPhone(config, { repaint, changed, voice: chat.voice, hints });
  staff = createStaff(config, { repaint, changed, language: () => chat.state.language, goto });
  read();
  // From the start, so Back works while the first answers are still on their way.
  addEventListener("popstate", route);
  addEventListener("hashchange", route);
  await chat.load();
  if (ui.free?.times[0]) staff.state.date = local(config.business.zone, ui.free.times[0].start).date;
  repaint();
  if (ui.page === "demo" && config.staff) await staff.load();
  narrow.addEventListener("change", repaint);
  darker.addEventListener("change", repaint);
  // Staff may answer from another tab while the customer waits.
  // The staff side too follows what another tab did. A tab left alone for ten minutes stops looking, so an idle demo can still expire.
  let used = Date.now();
  for (const kind of ["pointerdown", "pointermove", "keydown", "focus"]) addEventListener(kind, () => { used = Date.now(); }, { passive: true });
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    chat.poll().catch(() => {});
    if (ui.page !== "demo" || !desk.get() || Date.now() - used > 600_000) return;
    if (ui.channel === "wa" && !phone.state.busy) {
      const now = () => `${phone.state.messages.at(-1)?.seq} ${phone.state.read}`, before = now();
      phone.load().then(() => { if (now() !== before) repaint(); }).catch(() => {});
    }
    if (config.staff && !staff.state.busy) staff.load({ quiet: true });
  }, 6000);
}
start().catch((e) => {
  console.error(e);
  root.innerHTML = '<p class="loading">The demo couldn\'t load. Check your connection and reload the page.</p>';
});
