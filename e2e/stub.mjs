// For browser tests: a stand-in for the model (OpenAI's shape, fixed answers, no network) and two made-up client sites that embed the chat.
import http from "node:http";

const PORT = Number(process.env.E2E_PORT ?? 8791), APP = `http://127.0.0.1:${PORT}`;
function reply(system, user) {
  if (system.startsWith("You read one customer message")) {
    const text = user.split("Customer message: ").pop().toLowerCase();
    const other = /cancel booking ([a-z0-9]{8})/.exec(text)?.[1]; // someone else's, for the picture of a refusal
    if (other) return JSON.stringify({ step: "cancel", service: "", staff: "", date: "", weekday: "", earliest: "", latest: "", reference: other.toUpperCase(), language: "en", english: text });
    const step = /patch|bring|park/.test(text) ? "answer" : /haircut|corte/.test(text) ? "find_times" : "other";
    return JSON.stringify({ step, service: step === "find_times" ? "haircut" : "", staff: "", date: "", weekday: "", earliest: "", latest: "", reference: "", language: "en", english: text });
  }
  if (system.startsWith("You answer questions")) {
    const m = /\[(C\d+)\][^\n]*\n((?:(?!\[C\d+\])[\s\S])*?A full color needs a clear patch test at least 48 hours before)/.exec(user);
    return m ? JSON.stringify({ status: "answered", parts: [{ text: "Yes, at least 48 hours before.", citations: [{ chunk_id: m[1], quote: "A full color needs a clear patch test at least 48 hours before" }] }] }) : JSON.stringify({ status: "not_in_documents", parts: [] });
  }
  return user; // a translation: the words as they came
}
http.createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    if (req.method !== "POST") { res.writeHead(200).end("stub"); return; }
    const { messages } = JSON.parse(raw), system = messages.find((m) => m.role === "system")?.content ?? "", user = messages.filter((m) => m.role === "user").pop()?.content ?? "";
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: reply(system, user) }, finish_reason: "stop" }], usage: { prompt_tokens: 900, completion_tokens: 100 } }));
  });
}).listen(PORT + 1, "127.0.0.1");
// The first is on the allowed list, the second is not (playwright.config.ts).
for (const port of [PORT + 2, PORT + 3]) http.createServer((_q, res) => res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>A client's site</title><style>body{margin:40px;font:18px/1.5 system-ui;color:#222;background:#fff}</style><h1>A client's own page</h1><p style="max-width:380px">Everything here is the client's. The chat came with one line of script.</p><script src="${APP}/embed.js"></script>`)).listen(port, "127.0.0.1");
