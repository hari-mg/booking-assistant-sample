// To try the salon's own staff page (SPEC 4.11) on this computer without an account: a stand-in for Cloudflare Access in front of the app, and for Meta behind it.
//   node scripts/local-sign-in.mjs [--port 8800] [--customers] [--model <address> <name>]
// It starts the app itself on the next port, with its own empty database and secrets made for this run. Then, in a browser:
//   /staff   the staff page: sign in with any address ending in example.com
//   /local   write to the salon as a made-up customer, and see what it sends back
// --customers: five made-up customers have written already. Nothing here leaves this computer, and it is no sign-in for anything real.
import { spawn, spawnSync } from "node:child_process";
import { createHmac, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { rmSync } from "node:fs";
import http from "node:http";

const at = (name) => process.argv.indexOf(name), PORT = at("--port") > 0 ? Number(process.argv[at("--port") + 1]) : 8800, HERE = `http://127.0.0.1:${PORT}`, APP = PORT + 1;
const FOLDER = `.wrangler/staff-${PORT}`, AUD = "local-stand-in", COOKIE = "local_sign_in", secret = randomBytes(24).toString("hex"), PHONE = "local-number";
const model = at("--model") > 0 ? { CHAT_BASE_URL: process.argv[at("--model") + 1], CHAT_MODEL: process.argv[at("--model") + 2] } : {};
const vars = { SITE: HERE, ACCESS_TEAM_DOMAIN: HERE, ACCESS_AUD: AUD, WA_GRAPH: HERE, WA_APP_SECRET: secret, WA_TOKEN: "local", WA_PHONE_NUMBER_ID: PHONE, VISITOR_SECRET: randomBytes(24).toString("hex"), WA_SENDER_DAILY: "1000", WA_DAILY: "10000", DEMO_DAILY_NEURONS: "100000", ...model };

// ---------------------------------------------------------------- Cloudflare Access: its keys, its token, its two addresses
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), kid = randomUUID();
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
function token(email) {
  const now = Math.floor(Date.now() / 1000), said = `${b64({ alg: "RS256", kid, typ: "JWT" })}.${b64({ aud: [AUD], email, iss: HERE, type: "app", sub: email, iat: now, nbf: now, exp: now + 86_400 })}`;
  return `${said}.${sign("RSA-SHA256", Buffer.from(said), privateKey).toString("base64url")}`;
}
const cookieOf = (req) => { const m = new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(req.headers.cookie ?? ""); return m ? decodeURIComponent(m[1]) : ""; };

// ---------------------------------------------------------------- Meta: what customers write goes to the webhook, what the salon sends is kept to look at
const sent = [], people = new Map(); // id -> name
const inSalon = (method, path, body, headers = {}) => fetch(`http://127.0.0.1:${APP}${path}`, { method, body, headers });
/** `answers`: false when staff have the chat, so no reply is waited for. */
async function write(from, name, message, answers = true) {
  people.set(from, name);
  if (message.type === "text") sent.push({ to: from, mine: true, text: message.text.body });
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "local", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: PHONE }, contacts: [{ profile: { name }, user_id: from }], messages: [{ from_user_id: from, id: `wamid.${randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), ...message }] } }] }] });
  const before = sent.length, r = await inSalon("POST", "/webhook/whatsapp", body, { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` });
  if (!r.ok) throw new Error(`the webhook answered ${r.status}`);
  // The webhook answers at once and the salon works on: its reply is in once nothing new has come for a second. Past 40 seconds, there is none.
  for (let n = before, still = 0, i = 0; i < 400 && (n === before || still < 10); i++) { await new Promise((d) => setTimeout(d, 100)); still = sent.length === n ? still + 1 : 0; n = sent.length; if (!answers && i > 15) break; }
  return sent.slice(before);
}
const say = (text) => ({ type: "text", text: { body: text } }), tap = (id, title = "x") => ({ type: "interactive", interactive: { type: "button_reply", button_reply: { id, title } } });
const buttonsOf = (m) => m?.interactive?.action.buttons?.map((b) => b.reply) ?? m?.interactive?.action.sections?.flatMap((s) => s.rows) ?? [];

// ---------------------------------------------------------------- pages of the stand-in: plain on purpose, so nobody takes them for the product
const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font:16px/1.5 system-ui;max-width:34rem;margin:8vh auto;padding:0 16px}input,button,select{font:inherit;padding:10px 12px;margin:4px 4px 4px 0;min-height:44px}p.s{background:#eee;padding:8px 12px}p.m{text-align:right}</style>${body}</html>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const signInPage = (back, bad) => page("Sign in, stand-in", `<h1>Sign in</h1><p>A stand-in for Cloudflare's own page, on this computer only. The real one sends a code to an address the salon has listed.</p>${bad ? "<p><b>Use an address ending in example.com.</b></p>" : ""}<form method="post" action="/local/sign-in"><input type="hidden" name="back" value="${esc(back)}"><label>Email<br><input name="email" type="email" required value="dana@example.com"></label><br><button>Sign in</button></form>`);
function customers(who) {
  const list = [...people], mine = sent.filter((m) => m.to === who), last = mine.at(-1);
  return page("Customers, stand-in", `<h1>Write as a customer</h1><p>A stand-in for WhatsApp, on this computer only. <a href="/staff">Staff page</a></p>
    <p>${list.map(([id, name]) => (id === who ? `<b>${esc(name)}</b>` : `<a href="/local?who=${encodeURIComponent(id)}">${esc(name)}</a>`)).join(" | ")}</p>
    ${mine.map((m) => `<p dir="auto" class="${m.mine ? "m" : "s"}">${esc(m.mine ? m.text : m.text?.body ?? m.interactive?.body.text ?? `Template: ${m.template?.name}`)}</p>`).join("")}
    <form method="post" action="/local/write">${who ? `<input type="hidden" name="from" value="${esc(who)}"><input type="hidden" name="name" value="${esc(people.get(who) ?? "")}">${buttonsOf(last).map((b) => `<button name="tap" value="${esc(b.id)}" formnovalidate>${esc(b.title)}</button>`).join("")}<br>` : '<label>A new customer\'s name<br><input name="name" required maxlength="40"></label><br>'}<label>Message<br><input name="text" ${who ? "" : "required"} size="34"></label> <button>Send</button></form>${who ? '<p><a href="/local">Someone new</a></p>' : ""}`);
}

const bodyOf = (req) => new Promise((done, no) => { const all = []; req.on("data", (d) => all.push(d)).on("end", () => done(Buffer.concat(all))).on("error", no); });
const local = (path) => (/^\/(?!\/)[\w/?=&.#%-]*$/.test(path) ? path : "/staff"); // back to a page of this app only
http.createServer(async (req, res) => {
  const url = new URL(req.url, HERE), path = url.pathname, email = cookieOf(req), staff = path === "/staff" || path.startsWith("/staff/");
  const answer = (status, body, headers = {}) => res.writeHead(status, { "content-type": typeof body === "string" ? "text/html; charset=utf-8" : "application/json", "cache-control": "no-store", ...headers }).end(typeof body === "string" ? body : JSON.stringify(body));
  try {
    if (path === "/cdn-cgi/access/certs") return answer(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }] });
    if (path === "/cdn-cgi/access/logout") { const back = url.searchParams.get("returnTo") ?? "/staff"; return answer(302, "", { location: back.startsWith(`${HERE}/`) ? back : "/staff", "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` }); }
    if (req.method === "POST" && /^\/v[\d.]+\/local-number\/messages$/.test(path)) { const m = JSON.parse(await bodyOf(req)); sent.push({ ...m, to: m.recipient ?? m.to }); return answer(200, { messages: [{ id: `wamid.${randomUUID()}` }] }); }
    if (path === "/local/sign-in" && req.method === "POST") {
      const f = new URLSearchParams((await bodyOf(req)).toString()), who = (f.get("email") ?? "").trim().toLowerCase(), back = local(f.get("back") ?? "");
      if (!/^[\w.+-]+@example\.com$/.test(who)) return answer(400, signInPage(back, true));
      return answer(303, "", { location: back, "set-cookie": `${COOKIE}=${encodeURIComponent(who)}; Path=/; HttpOnly; SameSite=Lax` });
    }
    if (path === "/local" && req.method === "GET") return answer(200, customers(url.searchParams.get("who") ?? ""));
    if (path === "/local/write" && req.method === "POST") {
      const f = new URLSearchParams((await bodyOf(req)).toString()), from = f.get("from") || `US.${randomUUID().replaceAll("-", "")}`, asJson = req.headers.accept === "application/json";
      const said = f.get("tap") ? tap(f.get("tap")) : say(f.get("text") || "Hello"), got = await write(from, f.get("name") || "Priya", said, f.get("quiet") !== "1");
      return asJson ? answer(200, { from, got }) : answer(303, "", { location: `/local?who=${encodeURIComponent(from)}` });
    }
    // A signed-out request gets Access's page, or a plain 401 when the page asked for that.
    if (staff && !email) return req.headers["x-requested-with"] === "XMLHttpRequest" ? answer(401, { error: "unauthorized" }) : answer(200, signInPage(local(req.url)));
    const headers = { ...req.headers, host: `127.0.0.1:${APP}` };
    delete headers["cf-access-jwt-assertion"]; // only the sign-in may say who someone is
    if (staff) headers["cf-access-jwt-assertion"] = token(email);
    req.pipe(http.request({ host: "127.0.0.1", port: APP, method: req.method, path: req.url, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }).on("error", () => { if (!res.headersSent) answer(502, { error: "The app isn't up yet." }); }));
  } catch (e) { console.error(e); if (!res.headersSent) answer(500, { error: String(e.message ?? e) }); }
}).listen(PORT, "127.0.0.1");

// ---------------------------------------------------------------- the app itself, with an empty database
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }, wrangler = (...a) => ["--no-install", "wrangler", ...a];
rmSync(FOLDER, { recursive: true, force: true });
const made = spawnSync("npx", wrangler("d1", "migrations", "apply", "booking-assistant-local", "--local", "--persist-to", FOLDER), { env, encoding: "utf8" });
if (made.status) { console.error(made.stdout, made.stderr); process.exit(1); }
const app = spawn("npx", wrangler("dev", "--ip", "127.0.0.1", "--port", String(APP), "--inspector-port", "0", "--persist-to", FOLDER, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`]), "--show-interactive-dev-session=false"), { env, stdio: ["ignore", "ignore", "inherit"] });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { app.kill(); process.exit(0); });
process.on("exit", () => app.kill());
app.on("exit", (code) => process.exit(code ?? 1));
for (let i = 0; i < 240; i++) { if (await inSalon("GET", "/api/config").then((r) => r.ok, () => false)) break; await new Promise((d) => setTimeout(d, 250)); }

if (process.argv.includes("--customers")) {
  const as = async (email, path, body) => { const r = await inSalon(body ? "POST" : "GET", `/staff/api/${path}`, body && JSON.stringify(body), { origin: HERE, "content-type": "application/json", "cf-access-jwt-assertion": token(email) }), out = await r.json(); if (!r.ok) throw new Error(`${path}: ${JSON.stringify(out)}`); return out; };
  const mei = (path, body) => as("mei@example.com", path, body), chatOf = async (name) => (await mei("inbox")).chats.find((c) => c.name === name)?.id, id = (n) => `US.${n}${randomBytes(12).toString("hex")}`;
  const book = async (who, name) => {
    const times = await write(who, name, tap("book|haircut")), time = times.flatMap(buttonsOf).find((b) => b.id.startsWith("time|")), card = await write(who, name, tap(time.id)), yes = card.flatMap(buttonsOf).find((b) => b.id.startsWith("confirm|"));
    await write(who, name, tap(yes.id));
    return time;
  };
  try {
    await mei("name", { name: "Mei" });
    const leo = id(1), ada = id(2), tess = id(3), omar = id(4), priya = id(5);
    await write(leo, "Leo", tap("person")); await mei("take", { chat: await chatOf("Leo") }); await mei("reply", { chat: await chatOf("Leo"), text: "Hello, this is Mei. Your scarf is at the front desk." }); await mei("close", { chat: await chatOf("Leo") });
    await write(ada, "Ada", say("Can I bring my own hair color?")); await write(ada, "Ada", tap("person")); await mei("take", { chat: await chatOf("Ada") }); await mei("reply", { chat: await chatOf("Ada"), text: "Hello, this is Mei. We only use our own, so the patch test counts." });
    await write(tess, "Tess", say("Is there parking near the salon?"));
    // Omar's appointment is moved to within the next 24 hours, so his cancel needs a yes. When the salon is closed for all of them, it doesn't.
    await book(omar, "Omar"); const his = (await mei(`chat?id=${encodeURIComponent(await chatOf("Omar"))}`)).bookings[0], hour = Math.ceil(Date.now() / 3_600_000) * 3600;
    for (let h = 22; h > 1; h--) if ((await mei("change", { tool: "staff_move", args: { moves: [{ ref: his.ref, staff: his.staff, start: hour + h * 3600 }] } })).ok) break;
    if ((await write(omar, "Omar", tap(`cancel|${his.ref}`))).flatMap(buttonsOf).some((b) => b.id === "send")) await write(omar, "Omar", tap("send"));
    await book(priya, "Priya"); await write(priya, "Priya", say("मेरी सगाई है। क्या दो लोग एक ही समय पर बाल बनवा सकते हैं?")); await write(priya, "Priya", tap("person"));
  } catch (e) { console.error("The made-up customers stopped early:", e.message); }
}
console.log(`Ready. Staff page: ${HERE}/staff   Write as a customer: ${HERE}/local`);
