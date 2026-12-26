// Talking to the server. The desk's key stays in this browser and travels in a header, never in a cookie or an address.
const KEY = "booking-desk";
let held = "";
/** Read from the browser each time, so a desk opened or started afresh in another tab is the one this tab uses. */
const kept = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return held; } };
export const desk = {
  get: kept,
  set(token) { held = token; try { localStorage.setItem(KEY, token); } catch { /* kept for this page only */ } },
  clear() { held = ""; try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } },
};
/** `message` is the server's own sentence, when there is one. No `status` means the request never got an answer. */
export class Problem extends Error { constructor(message, status) { super(message); this.status = status; } }

async function send(url, body, headers, signal) {
  let res;
  try {
    res = await fetch(url, {
      method: body === undefined ? "GET" : "POST", redirect: "manual", signal,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new Problem("", 0); }
  return res;
}
async function answerOf(res) {
  if (!res.ok) throw new Problem((await res.json().catch(() => ({}))).error ?? "", res.status);
  return (res.headers.get("content-type") ?? "").includes("json") ? res.json() : res.blob();
}

export async function call(path, body) {
  const key = desk.get(), res = await send(`/api/${path}`, body, key ? { authorization: `Bearer ${key}` } : {});
  if (res.status === 410 && desk.get() === key) desk.clear(); // the demo was cleared: the next press opens a new one
  return answerOf(res);
}
/** The salon's own staff page. The header asks the sign-in in front of it for a plain 401 instead of its own page; a redirect there means the same. */
export async function staffCall(path, body) {
  // No answer in 30 seconds counts as none, so the page never waits without end. A press also says whose page this is: someone else may have signed in since.
  const res = await send(`/staff/api/${path}`, body, { "x-requested-with": "XMLHttpRequest", ...(body && staffCall.email ? { "x-staff": encodeURIComponent(staffCall.email) } : {}) }, AbortSignal.timeout(30_000));
  if (res.type === "opaqueredirect") throw new Problem("", 401);
  return answerOf(res);
}

/** The bot check's token, when the server asks for one (SPEC 4.7). */
async function botToken(sitekey) {
  if (!sitekey) return undefined;
  if (!window.turnstile) await new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.onload = resolve; s.onerror = () => reject(new Problem("The check that you are a person couldn't load. Reload the page.", 403));
    document.head.append(s);
  });
  const box = document.body.appendChild(document.createElement("div"));
  box.className = "botbox";
  try {
    return await new Promise((resolve, reject) => window.turnstile.render(box, { sitekey, callback: resolve, "error-callback": () => { reject(new Problem("The check that you are a person didn't pass. Reload the page.", 403)); return true; } }));
  } finally { box.remove(); }
}

let opening = null;
/** Nothing is written for a visitor who only looks: the demo opens at their first press. */
export function open(config, language) {
  if (desk.get()) return Promise.resolve(false);
  opening ??= (async () => {
    const r = await call("open", { language, bot: await botToken(config.botCheck) });
    desk.set(r.token);
    return true;
  })().finally(() => { opening = null; });
  return opening;
}
