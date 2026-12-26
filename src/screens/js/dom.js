// Writing the page: markup with every value escaped, the icons, and a repaint that keeps what was typed and where the keyboard was.

class Markup { constructor(text) { this.text = text; } toString() { return this.text; } }
const escaped = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const out = (v) => (v instanceof Markup ? v.text : Array.isArray(v) ? v.map(out).join("") : v === false || v === null || v === undefined ? "" : escaped(v));
/** A line never breaks inside "10 am" or "Dec 25". Only in text on the page: a value or an id in an attribute stays as it is. */
const tied = (s) => s.replace(/(\d) (?=[ap]m\b)/g, "$1\u00a0").replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)([a-z]*) (?=\d)/g, "$1$2\u00a0");
const text = (v) => (v instanceof Markup ? v.text : Array.isArray(v) ? v.map(text).join("") : tied(out(v)));
/** aria-pressed="false" says so in words; left empty, it says nothing. */
const attribute = (v) => (typeof v === "boolean" ? String(v) : out(v));
/** html`<p>${anything}</p>`: anything is escaped unless it is itself markup. */
export const html = (parts, ...values) => new Markup(parts.reduce((a, p, i) => a + p + (i < values.length ? (p.endsWith('="') ? attribute : text)(values[i]) : ""), ""));

const ICON = {
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 4-6 8-6s8 2 8 6", send: "M5 12h14M13 6l6 6-6 6", cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", chat: "M4 5h16v11H10l-5 4v-4H4z",
  reset: "M5 12a7 7 0 1 0 2-5M5 4v4h4", shut: "M6 6l12 12M18 6 6 18", list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01", prev: "m15 5-7 7 7 7", next: "m9 5 7 7-7 7", down: "m6 9.5 6 6 6-6", out: "M14 4H5v16h9M10 12h11M17 8l4 4-4 4", menu: "M4 7h16M4 12h16M4 17h16",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2", warn: "M12 4 2.5 20h19zM12 10v4M12 17h.01", moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z", wait: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2",
};
export const icon = (name) => new Markup(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[name]}"/></svg>`);

/** A dropdown with our own arrow: the browser's sits against the edge whatever the padding (DESIGN.md, Components). */
export const dropdown = (id, options) => html`<span class="sel"><select id="${id}">${options}</select>${icon("down")}</span>`;

/** Each stylist keeps one colour everywhere (DESIGN.md). */
export const colorOf = (business, staff) => ["rose", "honey", "lilac"][business.staff.findIndex((s) => s.id === staff)] ?? "away";

const TYPED = "input[id], textarea[id]";
const keyOf = (e) => e.dataset.key ?? e.getAttribute("aria-label"); // which chat a list of messages is
const mark = (e) => (e && e !== document.body ? [e.id, e.dataset.a, e.dataset.v] : null);
// A click needs the mouse down and up on the same button. A redraw replaces every button, so while one is held it waits.
let held = null;
const waiting = new Map();
function release() {
  clearTimeout(held);
  held = null;
  setTimeout(() => { // after the click itself
    if (held) return;
    for (const [root, content] of waiting) draw(root, content);
    waiting.clear();
  });
}
globalThis.addEventListener?.("pointerdown", (e) => {
  if (!e.target.closest?.("button, summary")) return;
  clearTimeout(held);
  held = setTimeout(release, 1500); // the screen never stays held: an up that never comes is given up on
}, true);
for (const kind of ["pointerup", "pointercancel"]) globalThis.addEventListener?.(kind, () => held && release(), true);

/** Draws `content` into `root`. What is half typed in a box stays, and so does the keyboard's place. */
export function paint(root, content) {
  if (held) return void waiting.set(root, content);
  waiting.delete(root);
  draw(root, content);
}

function draw(root, content) {
  // The newest message in the chat holds the keyboard after a press; the one drawn in its place holds it next.
  const newestHeld = root.contains(document.activeElement) && document.activeElement.matches("[data-now]");
  const active = root.contains(document.activeElement) && !newestHeld ? mark(document.activeElement) : null;
  const inMenu = root.contains(document.activeElement) && !!document.activeElement.closest(".menu");
  const typed = new Map([...root.querySelectorAll(TYPED)].filter((i) => i.value !== i.defaultValue).map((i) => [i.id, i.value]));
  const box = root.contains(document.activeElement) && document.activeElement.matches(TYPED) ? document.activeElement : null;
  const caret = box && [box.selectionStart, box.selectionEnd];
  const scrolled = new Map([...root.querySelectorAll("[data-scroll]")].map((e) => [e.dataset.scroll, e.scrollTop]));
  // A chat that was read at its end follows the end; one scrolled back stays where it was.
  const readingBack = new Map([...root.querySelectorAll("[data-end]")].filter((e) => e.dataset.end !== "unseen" && e.scrollHeight - e.scrollTop - e.clientHeight > 8).map((e) => [keyOf(e), [e.scrollTop, e.childElementCount]]));
  // One read to its end stays there too, unless it is a new list of times.
  const list = (e) => e.querySelector("[data-now]:has(.days, .rows)");
  const atEnd = new Map([...root.querySelectorAll("[data-end]")].filter((e) => e.dataset.end !== "unseen" && e.clientHeight && !readingBack.has(keyOf(e))).map((e) => [keyOf(e), list(e)?.textContent]));
  root.innerHTML = String(content);
  // Places are set here, not in style attributes, which the page's policy blocks.
  for (const e of root.querySelectorAll("[data-y]")) e.style.setProperty("--y", `${e.dataset.y}%`);
  for (const e of root.querySelectorAll("[data-h]")) e.style.setProperty("--h", `${e.dataset.h}%`);
  for (const [id, value] of typed) { const i = root.querySelector(`#${CSS.escape(id)}`); if (i) i.value = value; }
  for (const e of root.querySelectorAll("[data-scroll]")) e.scrollTop = scrolled.get(e.dataset.scroll) ?? 0;
  for (const e of root.querySelectorAll("[data-end]")) {
    const was = readingBack.get(keyOf(e));
    // Drawn while its side is hidden (a phone), it has no place to keep: shown again, it opens at its end.
    if (!e.clientHeight) { e.dataset.end = "unseen"; continue; }
    e.scrollTop = was && was[1] === e.childElementCount ? was[0] : e.childElementCount > 1 ? e.scrollHeight : 0;
    // A list of times too long for the window is read from its top, where its heading and day buttons are. Anything else ends at its buttons.
    const newest = list(e), now = (was && was[1] === e.childElementCount) || (newest && atEnd.get(keyOf(e)) === newest.textContent) ? null : newest;
    if (now && now.offsetHeight > e.clientHeight - 24) {
      e.scrollTop += now.getBoundingClientRect().top - e.getBoundingClientRect().top - 12;
      // The window's edge cuts through a time, so it shows that more follow.
      const edge = e.getBoundingClientRect().bottom, times = [...now.querySelectorAll(".blk, .rows button")].map((x) => x.getBoundingClientRect());
      if (times.at(-1)?.bottom > edge && !times.some((x) => x.top < edge - 8 && x.bottom > edge + 4)) e.scrollTop += 12;
    }
  }
  if (newestHeld) root.querySelector("[data-now]")?.focus({ preventScroll: true });
  if (active) {
    const [id, a, v] = active;
    const same = id ? root.querySelector(`#${CSS.escape(id)}`) : [...root.querySelectorAll("[data-a]")].find((e) => e.dataset.a === a && e.dataset.v === v && e.checkVisibility()) ?? (inMenu ? root.querySelector(".menu summary") : null); // the menu has shut over it
    same?.focus({ preventScroll: true });
    if (caret && same?.matches(TYPED)) same.setSelectionRange(...caret);
  }
}
// In a chat, and on the salon's own staff page, the next question's button can appear right under the pointer. The second press of a double-click never answers it,
// wherever the first one was. By the place on the screen: the widget's frame grows when its chat opens. A day only shows its times, so quick presses there count.
let last = { at: -1000, x: 0, y: 0 };
export function twice(e) {
  const button = e.target.closest("button");
  const again = e.detail > 0 && button?.closest(".win, .ph, #team") && !["day", "sday"].includes(button.dataset.a) && e.timeStamp - last.at < 500 && Math.hypot(e.screenX - last.x, e.screenY - last.y) < 8;
  if (!again) last = { at: e.timeStamp, x: e.screenX, y: e.screenY };
  else e.preventDefault(); // the arrow would send what is in the box
  return again;
}

/** Words that didn't go, when something else is pressed instead of Try again: they go back to their box, before what has been typed since. */
export function giveBack(box, text) {
  if (!box || !text) return;
  const typed = box.value === box.defaultValue ? "" : box.value.trim(), all = typed ? `${text} ${typed}` : text;
  if (all.length <= box.maxLength) box.value = all;
}

/** Read out to a screen reader, and shown for a moment when `show` is set. */
let hide;
export function tell(text, show = false) {
  const p = document.getElementById("told");
  p.textContent = text;
  p.className = show ? "note" : "sr";
  // On the staff side's line of explanation or its heading, where that covers nothing staff can press; otherwise, and on the customer's side, at the foot.
  const y = show && document.querySelector(".staff .hint, .staff .date")?.getBoundingClientRect();
  if (y?.height && y.top >= 0 && y.top < innerHeight - 60) {
    p.style.setProperty("--y", `${y.top}px`);
    const n = p.getBoundingClientRect();
    if ([...document.querySelectorAll(".staff button, .staff input, .staff select")].map((e) => e.getBoundingClientRect()).some((r) => r.width && n.left < r.right && n.right > r.left && n.top < r.bottom && n.bottom > r.top)) p.classList.add("low");
  } else p.classList.add("low");
  clearTimeout(hide);
  if (show) hide = setTimeout(() => { p.className = "sr"; p.textContent = ""; }, 4000);
}
