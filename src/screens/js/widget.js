// The chat on a client's own site, inside the frame that /embed.js adds: a button, and the chat when it is pressed.
import { call } from "./api.js";
import { createChat } from "./chat.js";
import { html, icon, paint, twice } from "./dom.js";

const root = document.getElementById("app");
let config, chat, open = false;
// Says nothing but how big to be.
const size = () => parent.postMessage({ booking: open ? "open" : "shut", width: open ? 0 : (root.querySelector(".launch")?.offsetWidth ?? 0) + 16 }, "*");

function repaint() {
  root.dataset.open = open ? "1" : "0";
  paint(root, open ? chat.render({ picker: true, elsewhere: true, starter: false }) : html`<button class="launch" data-a="open">${icon("chat")}${chat.voice().words.web.open}</button>`);
  size();
}
addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-a]");
  if (twice(e) || !button || button.disabled) return;
  const { a, v } = button.dataset;
  if (a === "open" || a === "shut") { open = a === "open"; repaint(); return root.querySelector(open ? ".win .person" : ".launch")?.focus(); }
  await chat.press(a, v);
  if (document.activeElement === document.body) root.querySelector("[data-now]")?.focus({ preventScroll: true });
});
addEventListener("change", (e) => { if (e.target.id === "lang") chat.setLanguage(e.target.value); });
addEventListener("submit", (e) => { e.preventDefault(); chat.submit(e.target.querySelector("input")); });

call("config").then(async (c) => {
  config = c;
  chat = createChat(config, { repaint, hints: false });
  await chat.load();
  repaint();
  root.dataset.ready = "1";
  setInterval(() => { if (open && document.visibilityState === "visible") chat.poll().catch(() => {}); }, 6000);
}).catch((e) => { console.error(e); root.innerHTML = '<p class="loading">The chat couldn\'t load. Reload the page.</p>'; });
