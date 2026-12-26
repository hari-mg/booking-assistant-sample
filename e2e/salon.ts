// For the tests of the salon's own staff page: someone who signs in, customers who write, and one fixed afternoon for the pictures.
import { expect, type BrowserContext, type Page, type Route } from "@playwright/test";

export const SALON = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 8791) + 4}`;
export const signIn = (on: BrowserContext, email: string) => on.addCookies([{ name: "local_sign_in", value: encodeURIComponent(email), url: SALON }]);
/** Opens the page as someone new, called `name`. */
export async function member(page: Page, name: string): Promise<string[]> {
  const seen: string[] = [];
  page.on("pageerror", (e) => seen.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") seen.push(m.text()); });
  await signIn(page.context(), `${name.toLowerCase().replace(/\W/g, "")}@example.com`);
  await page.goto(`${SALON}/staff`);
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("navigation", { name: "Staff screens" })).toBeVisible();
  return seen;
}
/** A name nobody else has: tests share one salon, and run at the same time. */
export const someone = (name: string) => `${name} ${crypto.randomUUID().slice(0, 6)}`;
export interface Customer { id: string; name: string; writes(text: string, quiet?: boolean): Promise<string[]>; taps(id: string): Promise<{ id: string; title: string }[]> }
/** A customer on the connected number. What comes back is what they would see. */
export function customer(name = someone("Priya")): Customer {
  const send = async (form: Record<string, string>) => {
    const r = await fetch(`${SALON}/local/write`, { method: "POST", headers: { accept: "application/json" }, body: new URLSearchParams({ name, ...(c.id ? { from: c.id } : {}), ...form }) }), out = await r.json() as { from: string; got: any[] };
    expect(r.status).toBe(200);
    c.id = out.from;
    return out.got;
  };
  const c: Customer = {
    id: "", name,
    writes: async (text, quiet = false) => (await send({ text, ...(quiet ? { quiet: "1" } : {}) })).map((m) => m.text?.body ?? m.interactive?.body.text ?? ""),
    taps: async (id) => (await send({ tap: id })).flatMap((m) => m.interactive?.action.buttons?.map((b: any) => b.reply) ?? m.interactive?.action.sections?.flatMap((s: any) => s.rows) ?? []),
  };
  return c;
}
/** Everything the salon sent to a customer, oldest first. */
export async function got(c: Customer): Promise<string[]> {
  const page = await (await fetch(`${SALON}/local?who=${encodeURIComponent(c.id)}`)).text();
  return [...page.matchAll(/<p dir="auto" class="s">([\s\S]*?)<\/p>/g)].map((m) => m[1]!);
}

// ---------------------------------------------------------------- one Friday afternoon, 2:20 pm in Chicago

export const NOW = new Date("2027-01-15T20:20:00Z");
const at = (time: string, day = 15) => { const [h, m] = time.split(":").map(Number); return Date.UTC(2027, 0, day, h! + 6, m!) / 1000; };
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const said = (who: string, more: object, time = "14:16") => ({ who, at: at(time), ...more });
const call = { out: { kind: "say", key: "wait" } };
const row = (id: string, name: string, status: string, time: string, more: object = {}) => ({ id, name, channel: "wa", status, reason: "", takenBy: "", lastAt: at(time), since: at(time), language: "en", unread: 0, last: null, ...more });
const DAY: [string, string, [string, number, string, string, object?][] | null][] = [
  ["dana", "Dana", [["10:00", 120, "Tess", "full_color"], ["13:00", 45, "Nora", "haircut"], ["14:15", 30, "Lin", "blow_dry"], ["16:30", 120, "Ada", "full_color"]]],
  ["mei", "Mei", [["10:30", 45, "Jo", "haircut"], ["12:00", 120, "Ines", "full_color", { needsResult: true }], ["16:30", 45, "Priya", "haircut", { fresh: true, yours: true }], ["17:15", 30, "Ruth", "blow_dry"]]],
  ["arjun", "Arjun", [["11:00", 45, "Ben", "haircut"], ["12:30", 45, "Leo", "haircut"], ["14:00", 120, "Maya", "full_color"], ["18:00", 30, "Kit", "blow_dry"], ["18:30", 20, "Bea", "fringe_trim", { fresh: true, yours: true }]]],
  ["sofia", "Sofia", null],
];
const HINDI = "मेरी सगाई है। क्या दो लोग एक ही समय पर बाल बनवा सकते हैं?";
/** What the server would answer that afternoon. A state changes it before the page opens. */
export function afternoon() {
  const priya = row("priya", "Priya", "waiting", "14:16", { reason: "asked", language: "hi", unread: 2 }), omar = row("omar", "Omar", "assistant", "14:09", { last: call });
  const day = (): Any => ({ date: "2027-01-15", zone: "America/Chicago", open: ["10:00", "19:00"], midnight: at("00:00"), staff: DAY.map(([id, name, all]) => ({ id, name, off: !all, offered: [], bookings: (all ?? []).map(([time, minutes, who, service, more], i) => ({ told: more?.yours ? "now" : "", ref: `${id.slice(0, 3).toUpperCase()}H42H${i}`, service, staff: id, start: at(time), end: at(time) + minutes * 60, name: who, yours: false, fresh: false, needsResult: false, flagged: false, result: null, ...more })) })) });
  const w = {
    me: { email: "dana@example.com", name: "Dana" } as Any, mark: "1.0",
    chats: [omar, priya, row("ada", "Ada", "staff", "13:52", { reason: "asked", takenBy: "Mei", unread: 1 }), row("tess", "Tess", "assistant", "14:14", { last: { text: "Is there parking near the salon?" } }), row("mateo", "Mateo", "assistant", "12:40", { last: { text: "Great, see you on Saturday then, thank you" } }), row("leo", "Leo", "closed", "11:05", { last: { text: "Perfect, thank you" } })] as Any[],
    requests: [{ change: "c1", kind: "cancel", items: [{ ref: "OMARCUT1", service: "haircut", staff: "dana", start: at("13:00", 16) }], name: "Omar", chat: "omar" }] as Any[],
    talks: {
      priya: { bookings: [{ ref: "MEIH42H2", service: "haircut", staff: "mei", start: at("16:30") }], messages: [said("customer", { text: HINDI, english: "It's my engagement. Can two people have their hair done at the same time?" }), said("assistant", call)] },
      ada: { bookings: [{ ref: "DANH42H3", service: "full_color", staff: "dana", start: at("16:30") }], messages: [said("customer", { text: "Can I bring my own hair color?" }), said("assistant", call), said("staff", { by: "Mei", text: "Hello, this is Mei. We only use our own, so the patch test counts." }), said("customer", { text: "That makes sense, thank you." })] },
      omar: { bookings: [], messages: [said("customer", { text: "Cancel my haircut" }), said("assistant", { out: { kind: "say", key: "sent" } })] },
      tess: { bookings: [], messages: [said("customer", { text: "Is there parking near the salon?" })] }, mateo: { bookings: [], messages: [] }, leo: { bookings: [], messages: [said("customer", { text: "Perfect, thank you" })] },
    } as Any,
    day: day(), slots: [{ staff: "mei", start: at("17:45") }, { staff: "arjun", start: at("16:30") }, { staff: "dana", start: at("11:00", 16) }],
    acts: ([["14:19", "Dana", "Replied", "Priya"], ["14:18", "Dana", "Took over the chat", "Priya"], ["14:16", "Assistant", "Called a person", "Priya"], ["14:14", "Customer", "Confirmed: Haircut with Mei, Fri, January 15, 4:30 pm", "Priya"], ["14:09", "Customer", "Asked to confirm: cancel Haircut with Dana, Sat, January 16, 1:00 pm", "Omar"], ["13:52", "Mei", "Replied", "Ada"], ["13:50", "Mei", "Took over the chat", "Ada"], ["11:05", "Dana", "Closed the chat", "Leo"]] as const).map(([t, who, what, chat], i) => ({ seq: 90 - i, at: at(t), who, what, chat })) as Any[],
    status: 200, posts: [] as Any[], answers: {} as Record<string, Any>,
  };
  return w;
}
export type Afternoon = ReturnType<typeof afternoon>;
/** Priya's chat once Dana has it. */
export function taken(w: Afternoon) {
  Object.assign(w.chats[1], { status: "staff", takenBy: "Dana", unread: 0, lastAt: at("14:19"), since: at("14:19") });
  w.talks.priya.messages.push(said("staff", { by: "Dana", english: "Hello, this is Dana. Yes, Arjun is free at 4:30 pm too, so we can book you both.", text: "नमस्ते, मैं Dana हूँ। हाँ, शाम 4:30 बजे Arjun भी ख़ाली हैं, तो आप दोनों की बुकिंग हो सकती है।" }, "14:19"));
}
export async function play(page: Page, w: Afternoon, hash = ""): Promise<void> {
  await signIn(page.context(), "dana@example.com");
  await page.clock.setFixedTime(NOW);
  await page.route("**/staff/api/**", async (route: Route) => {
    const url = new URL(route.request().url()), path = url.pathname.split("/api/")[1]!;
    if (w.status === 0) return route.abort();
    if (w.status !== 200) return route.fulfill({ status: w.status, json: { error: "" } });
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Any, a = w.answers[path];
      w.posts.push([path, body]);
      if (path === "seen") for (const c of w.chats) if (c.id === body.chat) c.unread = 0;
      return route.fulfill({ status: a?.status ?? 200, json: a?.json ?? a ?? { ok: true } });
    }
    const id = url.searchParams.get("id")!, c = w.chats.find((x) => x.id === id);
    const json = path === "me" ? w.me : path === "inbox" ? { chats: w.chats, requests: w.requests, me: w.me, mark: w.mark } : path === "diary" ? { ...w.day, date: url.searchParams.get("date") } : path === "times" ? { slots: w.slots } : path === "activity" ? { rows: w.acts, zone: "America/Chicago" }
      : { ...c, letters: "native", heard: c!.lastAt, ...w.talks[id], messages: w.talks[id].messages.map((m: Any, i: number) => ({ seq: i + 1, ...m })) };
    await route.fulfill({ json });
  });
  await page.goto(`${SALON}/staff${hash}`);
  await expect(page.locator("#team > :not(.loading)").first()).toBeVisible();
}
