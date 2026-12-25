// One line on a client's site: <script src="https://…/embed.js"></script>. It adds one frame, and only that frame talks to us.
(() => {
  const origin = new URL(document.currentScript.src).origin;
  const frame = document.createElement("iframe");
  frame.title = "Booking chat";
  frame.src = `${origin}/widget`;
  const set = (rules) => { for (const [name, value] of Object.entries(rules)) frame.style.setProperty(name, value); };
  const size = (open, width) => set(open ? { width: "min(400px, calc(100vw - 16px))", height: "min(640px, calc(100vh - 16px))" }
    : { width: `${Math.min(Math.max(Number(width) || 190, 120), 340)}px`, height: "64px" }); // as wide as the button's words in the customer's language
  set({ position: "fixed", right: "8px", bottom: "8px", border: "0", "z-index": "2147483000", "color-scheme": "normal" });
  size(false);
  addEventListener("message", (e) => {
    if (e.source === frame.contentWindow && e.origin === origin && (e.data?.booking === "open" || e.data?.booking === "shut")) size(e.data.booking === "open", e.data.width);
  });
  const add = () => document.body.append(frame);
  if (document.body) add(); else addEventListener("DOMContentLoaded", add);
})();
