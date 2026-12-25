// The pages and the few requests the screens add (SPEC 4.7, 5; DESIGN.md). Written before the screens.
import { describe, expect, it } from "vitest";
import { handle } from "../../src/app.ts";
import { browser, book, chi, last, opened, slotValue, tap, world } from "./app.ts";

const page = (w = world()) => browser(w);

describe("the pages", () => {
  it("serves the demo and the widget, each with a policy that lets only our own files run", async () => {
    const b = page();
    const home = await b.get("/");
    expect(home.status).toBe(200);
    expect(home.headers.get("content-type")).toContain("text/html");
    expect(home.body).toContain('id="app"');
    const csp = home.headers.get("content-security-policy")!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("style-src 'self'; font-src 'self';");
    expect(home.headers.get("cache-control")).toContain("no-transform"); // or Cloudflare adds its own script to the page
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
    const widget = await b.get("/widget");
    expect(widget.status).toBe(200);
    expect(widget.headers.get("content-security-policy")).toContain("frame-ancestors 'self' https://client.test");
  });
  it("serves the styles, scripts and the one-line embed script", async () => {
    const b = page();
    for (const [path, type] of [["/salon.css", "text/css"], ["/embed.js", "javascript"], ["/js/main.js", "javascript"], ["/js/words.js", "javascript"], ["/js/widget.js", "javascript"]] as const) {
      const r = await b.get(path);
      expect([path, r.status]).toEqual([path, 200]);
      expect(r.headers.get("content-type")).toContain(type);
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
  it("has nothing else", async () => {
    const b = page();
    for (const path of ["/nope", "/js/", "/../wrangler.jsonc", "/index.html.bak"]) expect([path, (await b.get(path)).status]).toEqual([path, 404]);
  });
  it("writes no script, style or handler into a page, which the policy would block", async () => {
    for (const path of ["/", "/widget"]) {
      const html = (await page().get(path)).body as string;
      expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
      expect(html).not.toMatch(/<style[\s>]|\sstyle=|\son[a-z]+=/i);
    }
  });
});

describe("what the screens ask for", () => {
  it("the fixed wording in every set, and the business's own words", async () => {
    const c = (await page().get("/api/config")).body;
    expect(Object.keys(c.words).sort()).toEqual(["ar", "en", "es", "hi", "hi-latin", "ta", "ta-latin"]);
    for (const set of Object.values(c.words) as { web: Record<string, string> }[]) expect(Object.values(set.web).every((v) => v.length > 0)).toBe(true);
    expect(c.names.ta.haircut).toBeTruthy();
    expect(c.business.patchTest).toBe("patch_test");
  });
  it("says which chat the messages belong to", async () => {
    const b = await opened(world());
    const r = await b.get("/api/chat?after=0");
    expect(typeof r.body.chat).toBe("string");
  });
  it("free times to move an appointment to by hand, never its own", async () => {
    const w = world(), b = await opened(w), booked = await book(b);
    const r = await b.get(`/api/staff/times?ref=${booked.ref}`);
    expect(r.status).toBe(200);
    expect(r.body.slots.length).toBeGreaterThan(0);
    expect(r.body.slots.length).toBeLessThanOrEqual(3);
    expect(r.body.slots).not.toContainEqual({ staff: booked.staff, start: booked.start });
    const moved = await b.post("/api/staff/change", { tool: "staff_move", args: { moves: [{ ref: booked.ref, ...r.body.slots[0] }] } });
    expect(moved.body.ok).toBe(true);
    expect((await b.get("/api/staff/times?ref=NOSUCHREF")).status).toBe(404);
  });
  it("who is off on the day shown", async () => {
    const b = await opened(world());
    const friday = (await b.get("/api/staff/diary?date=2027-01-15")).body;
    expect(friday.staff.map((s: { off: boolean }) => s.off)).toEqual([false, false, false, true]);
  });
  it("the activity list in plain words, each step with its chat", async () => {
    const w = world(), b = await opened(w);
    await book(b);
    await tap(b, "person");
    const chat = (await b.get("/api/chat?after=0")).body.chat;
    await b.post("/api/staff/take", { chat });
    await b.post("/api/staff/reply", { chat, text: "Hello, this is Dana." });
    await b.post("/api/staff/return", { chat });
    await b.post("/api/staff/close", { chat });
    const rows = (await b.get("/api/staff/activity")).body.rows as { at: number; who: string; what: string; chat: string }[];
    const said = rows.map((r) => `${r.who}: ${r.what}`);
    for (const wanted of ["Took over the chat", "Replied", "Returned the chat to the assistant", "Closed the chat", "Asked for a person"]) expect(said.join(" | ")).toContain(wanted);
    expect(said.join(" | ")).toContain("Haircut with");
    expect(said.join(" | ")).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(rows.filter((r) => !["Kavya", "Leo"].includes(r.chat)).every((r) => r.chat === "Nina")).toBe(true);
    expect(rows[0]!.at).toBeGreaterThanOrEqual(rows.at(-1)!.at);
    expect(chi(14, "14:00")).toBeLessThanOrEqual(rows[0]!.at);
  });
  it("keeps the staff requests behind the demo's switch", async () => {
    const w = world(), b = await opened(w);
    w.app.cfg.staffOpen = false;
    for (const path of ["/api/staff/activity", "/api/staff/times?ref=AB"]) expect((await b.get(path)).status).toBe(403);
  });
});

describe("what the reviews found", () => {
  it("gives every stylist a free time of their own, Sofia too", async () => {
    const free = (await page().get("/api/free")).body;
    expect(free.times.map((t: { staff: string }) => t.staff).sort()).toEqual(["arjun", "dana", "mei", "sofia"]);
  });
  it("offers the pressed stylist's own times, the one on the salon's page first", async () => {
    const b = await opened(world()), free = (await b.get("/api/free")).body.times;
    for (const who of ["dana", "mei", "arjun"]) {
      const { slots } = last(await tap(b, "book", `haircut|${who}`), "times");
      expect([who, slots[0].start]).toEqual([who, free.find((t: { staff: string }) => t.staff === who).start]);
      expect(new Set(slots.map((s: { staff: string }) => s.staff))).toEqual(new Set([who]));
    }
  });
  it("offers anyone's times when the stylist named doesn't do that service or isn't there", async () => {
    const b = await opened(world()), usual = last(await tap(b, "book", "haircut"), "times").slots;
    for (const who of ["sofia", "nobody", ""]) expect(last(await tap(b, "book", `haircut|${who}`), "times").slots).toEqual(usual);
  });
  it("drops an offered time from the diary once someone else holds it", async () => {
    const b = await opened(world());
    await tap(b, "book", "haircut");
    const times = last(await tap(b, "day", "2027-01-16"), "days");
    const slot = times.slots[0];
    last(await tap(b, "time", slotValue(slot)), "card");
    await b.post("/api/staff/change", { tool: "take_time", args: { ref: "WALKIN22", service: "haircut", staff: slot.staff, start: slot.start } });
    const d = (await b.get("/api/staff/diary?date=2027-01-16")).body;
    const theirs = d.staff.find((s: { id: string }) => s.id === slot.staff).offered;
    expect(theirs.filter((o: { start: number }) => o.start === slot.start)).toEqual([]);
  });
  it("says which WhatsApp chat the phone shows, its language and its newest message", async () => {
    const b = await opened(world());
    await b.post("/api/phone", { text: "Talk to a person" });
    const r = (await b.get("/api/phone?after=0")).body;
    expect([typeof r.chat, r.language, r.last?.kind]).toEqual(["string", "en", "say"]);
  });
  it("has two made-up chats waiting in the inbox from the first look, and staff can take one over", async () => {
    const w = world(), before = (await browser(w).get("/api/staff/inbox")).body.chats;
    expect(before.map((c: { id: string; name: string; status: string }) => [c.id, c.name, c.status])).toEqual([["kavya", "Kavya", "waiting"], ["leo", "Leo", "closed"]]);
    expect((await browser(w).get("/api/staff/chat?id=kavya")).body.messages.length).toBeGreaterThan(1);
    expect((await browser(w).get("/api/staff/activity")).body.rows.map((r: { chat: string }) => r.chat)).toContain("Leo");
    const b = await opened(w);
    expect((await b.post("/api/staff/take", { chat: "kavya" })).status).toBe(200);
    const after = (await b.get("/api/staff/inbox")).body.chats;
    expect(after.find((c: { id: string }) => c.id === "kavya").status).toBe("staff");
    expect((await b.get("/api/staff/chat?id=kavya")).body.letters).toBe("own");
    const rows = (await b.get("/api/staff/activity")).body.rows.map((r: { chat: string; what: string }) => `${r.chat}: ${r.what}`).join(" | ");
    expect(rows).toContain("Kavya: Took over the chat");
    expect(rows).toContain("Kavya: Called a person");
  });
  it("marks a customer's message it could not translate", async () => {
    const w = world({ DEMO_DAILY_NEURONS: "200" }), b = await opened(w);
    await b.post("/api/open", { language: "es" });
    await tap(b, "language", "es");
    await tap(b, "person");
    const chat = (await b.get("/api/chat?after=0")).body.chat;
    await b.post("/api/staff/take", { chat });
    await b.post("/api/chat", { text: "¿Puedo llegar tarde?" });
    const m = (await b.get(`/api/staff/chat?id=${chat}`)).body.messages.at(-1);
    expect([m.who, m.untranslated]).toEqual(["customer", "budget"]);
  });
  it("tells the screens how far ahead the diary books", async () => {
    expect((await page().get("/api/config")).body.business.aheadDays).toBe(60);
  });
});

it("sends every font file its styles name, from here, to be kept for a year, with their licence", async () => {
  const b = browser(world()), css = (await b.get("/salon.css")).body as string, files = [...css.matchAll(/url\((\/fonts\/[\w-]+\.woff2)\)/g)].map((m) => m[1]!);
  expect(files.length).toBe(11); expect(css + (await b.get("/")).body + (await b.get("/widget")).body).not.toMatch(/googleapis|gstatic/);
  for (const f of files) { const r = await b.get(f); expect([f, r.status, r.headers.get("cache-control")]).toEqual([f, 200, "public, max-age=31536000, immutable"]); }
  expect((await b.get("/fonts/OFL.txt")).body).toContain("SIL OPEN FONT LICENSE");
});
it("answers HEAD for a page, as link checkers ask, with no body", async () => {
  const r = await handle(new Request("https://booking.test/", { method: "HEAD" }), world().app); expect([r.status, await r.text()]).toEqual([200, ""]);
  expect((await handle(new Request("https://booking.test/nothing", { method: "HEAD" }), world().app)).status).toBe(404);
});
it("names every script a page needs in the page itself, so they load together and not one after another", async () => {
  const b = browser(world()), text = async (path: string) => (await b.get(path)).body as string;
  for (const [page, first] of [["/", "main"], ["/widget", "widget"]] as const) {
    const needed = new Set<string>(), look = async (name: string): Promise<void> => { for (const [, d] of (await text(`/js/${name}.js`)).matchAll(/from "\.\/([\w-]+)\.js"/g)) if (!needed.has(d!)) { needed.add(d!); await look(d!); } };
    await look(first);
    expect([...(await text(page)).matchAll(/rel="modulepreload" href="\/js\/([\w-]+)\.js"/g)].map((m) => m[1]).sort()).toEqual([...needed].sort());
  }
});
