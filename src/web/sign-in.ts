// Who has signed in (SPEC 4.11). Cloudflare Access stands in front of /staff: it asks for a code sent by email, and adds a signed token to every
// request it lets through. The token is checked here each time, so a request that came round Access gets nothing. (`ctx.access`, Cloudflare's
// shortcut, does not reach a Worker that also serves files.) Adapted from an earlier project of ours; the checks follow OWASP ASVS 5.0, V9.
import type { App } from "../context.ts";
import { Say } from "./say.ts";

interface Jwk { kid?: string; kty?: string; n?: string; e?: string }
/** Each team's public keys, as last read. Cloudflare changes them every six weeks and keeps the old one good for a week more. */
const held = new Map<string, { at: number; keys: Jwk[] }>();
const FRESH = 3600, AGAIN = 60; // read again after an hour, and at most once a minute for a key we don't know
async function keyOf(app: App, team: string, kid: string): Promise<Jwk | undefined> {
  const last = held.get(team), age = last ? Math.abs(app.now - last.at) : Infinity, known = last?.keys.find((k) => k.kid === kid);
  if (age < (known ? FRESH : AGAIN)) return known;
  try {
    const r = await app.fetch(`${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`answered ${r.status}`);
    const { keys } = (await r.json()) as { keys?: Jwk[] };
    if (!Array.isArray(keys) || !keys.length) throw new Error("sent no keys");
    held.set(team, { at: app.now, keys });
    return keys.find((k) => k.kid === kid);
  } catch (e) {
    if (known && age < 86_400) return known;
    console.error("the sign-in's keys couldn't be read", String(e).slice(0, 200));
    throw new Say(503, "Your sign-in couldn't be checked just now. Try again in a minute.");
  }
}

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
function part(s: string): Record<string, unknown> | null {
  try { const v: unknown = JSON.parse(new TextDecoder().decode(bytes(s))); return v && typeof v === "object" ? (v as Record<string, unknown>) : null; } catch { return null; }
}
const MAX_TOKEN = 8192;

/** The email of whoever signed in, or null. Only Access's own header counts: a cookie or a key from the page does not. */
export async function signedIn(request: Request, app: App): Promise<string | null> {
  const { signIn } = app.cfg, token = request.headers.get("cf-access-jwt-assertion") ?? "";
  if (!signIn || !token || token.length > MAX_TOKEN || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  const [h, p, s] = token.split(".") as [string, string, string], header = part(h), said = part(p);
  if (!header || !said || header.alg !== "RS256" || typeof header.kid !== "string") return null;
  // The cheap checks first; none of them is believed until the signature is good.
  const audience = Array.isArray(said.aud) ? said.aud : [said.aud];
  if (!audience.includes(signIn.aud) || said.iss !== signIn.team || said.type !== "app") return null;
  if (typeof said.exp !== "number" || said.exp <= app.now || (said.nbf !== undefined && (typeof said.nbf !== "number" || said.nbf > app.now + 30))) return null;
  if (typeof said.email !== "string" || !/^\S+@\S+$/.test(said.email)) return null; // a program's token names no person
  const key = await keyOf(app, signIn.team, header.kid);
  if (!key) return null;
  try {
    const k = await crypto.subtle.importKey("jwk", { kty: "RSA", n: key.n, e: key.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", k, bytes(s), new TextEncoder().encode(`${h}.${p}`)))) return null;
  } catch { return null; }
  return said.email.toLowerCase();
}

// ---------------------------------------------------------------- what each one is called

export const nameOf = async (db: D1Database, desk: string, email: string): Promise<string> => (await db.prepare("SELECT name FROM staff WHERE desk = ? AND email = ?").bind(desk, email).first<{ name: string }>())?.name ?? "";
/** Words the activity list already uses for someone else. */
const TAKEN = ["staff", "assistant", "customer", "code"];
export async function setName(db: D1Database, desk: string, email: string, name: string, now: number): Promise<void> {
  const key = name.normalize("NFKC").toLowerCase(), was = await nameOf(db, desk, email);
  if (was === name) return;
  // A Cyrillic or Greek letter among Latin ones looks like another person's name and isn't it.
  if (/\p{Script=Latin}/u.test(name) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(name)) throw new Say(400, "Write your name in one alphabet.");
  const taken = new Say(409, "That name is taken. Add an initial or a last name.");
  if (TAKEN.includes(key) || (await db.prepare("SELECT 1 FROM staff_names WHERE desk = ? AND name_key = ? AND email <> ?").bind(desk, key, email).first())) throw taken;
  const log = db.prepare("INSERT INTO log (desk, time_utc, who, who_detail, what, sentence) VALUES (?, ?, 'staff', ?, 'staff', ?)");
  try {
    await db.batch([
      db.prepare("INSERT INTO staff (desk, email, name, name_key) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (desk, email) DO UPDATE SET name = ?3, name_key = ?4").bind(desk, email, name, key),
      db.prepare("INSERT OR IGNORE INTO staff_names (desk, name_key, email) VALUES (?, ?, ?)").bind(desk, key, email),
      ...(was ? [db.prepare("UPDATE chats SET taken_by = ? WHERE desk = ? AND taken_by = ?").bind(name, desk, was)] : []), // the chats they have stay theirs
      log.bind(desk, now, was || name, was ? `Changed their name to ${name}` : "Signed in for the first time"),
    ]);
  } catch (e) { if (/UNIQUE/i.test(String(e))) throw taken; throw e; } // two people at the same moment
}
