// A stand-in for Cloudflare Access in the tests: its keys, and the token it adds to a request once someone has signed in.
import { createHmac } from "node:crypto";
import { handle } from "../../src/app.ts";
import { SITE, VARS, world, type Answer, type World } from "./app.ts";

const b64 = (b: ArrayBuffer | Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export interface Key { kid: string; pair: CryptoKeyPair; jwk: JsonWebKey & { kid: string } }
export async function newKey(kid = crypto.randomUUID()): Promise<Key> {
  const pair = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return { kid, pair, jwk: { ...((await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey), kid } };
}
export async function signed(key: Key, claims: object, header: object = {}): Promise<string> {
  const said = `${b64(JSON.stringify({ alg: "RS256", kid: key.kid, typ: "JWT", ...header }))}.${b64(JSON.stringify(claims))}`;
  return `${said}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key.pair.privateKey, new TextEncoder().encode(said)))}`;
}

export const AUD = "a".repeat(64);
let salons = 0;
/** A salon whose staff sign in: its own diary, its own Access team, and that team's keys. */
export interface Salon extends World { key: Key; keys: Key[]; team: string; desk: string; down: boolean; claims(email: string, more?: object): object; asked4keys(): number }
const shared = await newKey();
export function salon(vars: Partial<Record<string, string>> = {}): Salon {
  const team = `https://team-${++salons}-${crypto.randomUUID().slice(0, 8)}.cloudflareaccess.com`, desk = `business-${crypto.randomUUID()}`;
  const s = world({ ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: AUD, WA_DESK: desk, ...vars }) as Salon, meta = s.outside;
  Object.assign(s, { key: shared, keys: [shared], team, desk, down: false });
  s.outside = (url) => (url === `${team}/cdn-cgi/access/certs` ? (s.down ? new Response("down", { status: 500 }) : Response.json({ keys: s.keys.map((k) => k.jwk) })) : meta(url));
  s.claims = (email, more = {}) => ({ aud: [AUD], email, exp: s.app.now + 3600, iat: s.app.now - 60, nbf: s.app.now - 60, iss: team, type: "app", sub: "person", ...more });
  s.asked4keys = () => s.sent.filter((x) => x.url.endsWith("/cdn-cgi/access/certs")).length;
  return s;
}

export async function ask(s: World, token: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  const res = await handle(new Request(SITE + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { ...(method === "POST" ? { origin: SITE, "content-type": "application/json" } : {}), ...(token ? { "cf-access-jwt-assertion": token } : {}), ...headers } }), s.app);
  return { status: res.status, body: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : await res.text(), headers: res.headers };
}
export interface StaffBrowser { token: string; get(path: string): Promise<Answer>; post(path: string, body?: unknown, headers?: Record<string, string>): Promise<Answer> }
/** Someone who has signed in. `name` null: they haven't said what they are called yet. */
export async function staffMember(s: Salon, email: string, name: string | null = "Dana"): Promise<StaffBrowser> {
  const b: StaffBrowser = { token: await signed(s.key, s.claims(email)), get: (path) => ask(s, b.token, "GET", `/staff/api/${path}`), post: (path, body = {}, headers) => ask(s, b.token, "POST", `/staff/api/${path}`, body, headers) };
  if (name) { const r = await b.post("name", { name }); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); }
  return b;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let n = 0;
export const from = () => `US.${crypto.randomUUID().replaceAll("-", "")}`;
/** A customer writes to the connected number. */
export async function writes(s: Salon, who: string, more: object | null, name = "Priya", value: object = {}): Promise<any[]> {
  const before = s.sent.length;
  const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "W", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "P1" }, ...(more ? { contacts: [{ profile: { name }, user_id: who }], messages: [{ from_user_id: who, id: `wamid.${++n}-${crypto.randomUUID()}`, timestamp: String(s.app.now), ...more }] } : {}), ...value } }] }] });
  const r = await handle(new Request(`${SITE}/webhook/whatsapp`, { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", VARS.WA_APP_SECRET!).update(body).digest("hex")}` } }), s.app);
  if (r.status !== 200) throw new Error(`the webhook answered ${r.status}`);
  await s.flush();
  return s.sent.slice(before).map((x) => x.body);
}
export const text = (body: string) => ({ type: "text", text: { body } });
export const press = (id: string) => ({ type: "interactive", interactive: { type: "button_reply", button_reply: { id, title: "x" } } });
export const ids = (sent: any[]): string[] => sent.flatMap((p) => p?.interactive?.action.buttons?.map((x: any) => x.reply.id) ?? p?.interactive?.action.sections?.flatMap((x: any) => x.rows.map((r: any) => r.id)) ?? []);
