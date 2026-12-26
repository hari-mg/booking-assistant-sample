// The salon's own staff page in every state, at six widths, light and dark (SPEC 4.11), with the answers of one made-up afternoon.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { measure, NOT_OURS, ONE_EACH, ROOMY, roomy, SHOTS, WIDTHS } from "./measure.ts";
import { afternoon, play, taken, type Afternoon } from "./salon.ts";

const press = (p: Page, name: string | RegExp) => p.getByRole("button", { name }).filter({ visible: true }).first().click();
const box = (p: Page) => p.getByRole("textbox", { name: /^Reply to/ });
interface State { hash?: string; world?: (w: Afternoon) => void; then?: (p: Page, w: Afternoon) => Promise<void> }
const long = (w: Afternoon) => {
  const name = "Maximiliana Featherstonehaugh-Wolverhampton";
  w.chats = Array.from({ length: 24 }, (_, i) => ({ ...w.chats[1]!, id: `c${i}`, name: i % 3 ? `Customer ${i}` : name, unread: i % 4 ? 0 : 120, status: ["waiting", "staff", "assistant", "closed"][Math.floor(i / 6)]!, takenBy: "Christopher-Alexander Montgomery-Smith", last: { text: "Could you tell me whether my usual stylist is in on Saturday, and whether the two of us can come together?" } }));
  w.requests = [];
  for (const c of w.chats) w.talks[c.id] = { bookings: [...w.talks.priya.bookings, { ref: "X", service: "full_color", staff: "arjun", start: w.day.midnight + 60 * 3600 }], messages: Array.from({ length: 12 }, () => w.talks.priya.messages[0]) };
  for (const s of w.day.staff) for (const b of s.bookings) b.name = name;
};
const STATES: Record<string, State> = {
  name: { world: (w) => { w.me.name = ""; } },
  taken: { world: (w) => { w.me.name = ""; w.answers.name = { status: 409, json: { error: "That name is taken. Add an initial or a last name." } }; }, then: async (p) => { await p.getByRole("textbox").fill("Dana"); await press(p, "Save name"); await expect(p.getByRole("alert")).toBeVisible(); } },
  rename: { then: async (p) => { const m = p.locator(".me summary"); if (await m.isVisible()) await m.click(); await press(p, /^(Dana|Change name)$/); await expect(p.getByRole("button", { name: "Cancel" })).toBeVisible(); } },
  waiting: { hash: "#inbox/priya" },
  mine: { hash: "#inbox/priya", world: taken },
  first: { hash: "#inbox/priya", world: (w) => { taken(w); w.talks.priya.messages.pop(); } },
  colleague: { hash: "#inbox/ada" },
  yes: { hash: "#inbox/omar" },
  move: { hash: "#inbox/omar", world: (w) => { const r = w.requests[0]!; Object.assign(r, { kind: "move", to: [{ ...r.items[0], staff: "arjun", start: r.items[0].start + 7200 }] }); } },
  closing: { hash: "#inbox/priya", world: taken, then: async (p) => { await p.getByRole("button", { name: "Close", exact: true }).click(); await expect(p.getByRole("button", { name: "Keep it open" })).toBeFocused(); } },
  closinglate: { hash: "#inbox/priya", world: (w) => { taken(w); w.chats[1].name = "Maximiliana Featherstonehaugh-Wolverhampton"; w.talks.priya.heard = w.chats[1].lastAt - 90_000; }, then: async (p) => { await p.getByRole("button", { name: "Close", exact: true }).click(); await expect(p.getByRole("button", { name: "Keep it open" })).toBeFocused(); } },
  closed: { hash: "#inbox/leo" },
  empty: { world: (w) => { w.chats = []; w.requests = []; } },
  signedout: { hash: "#inbox/priya", world: taken, then: async (p, w) => { await box(p).fill("Shall I book both for you?"); w.status = 401; await press(p, "Send"); await expect(p.getByText("You're signed out")).toBeVisible(); } },
  signedlist: { hash: "#activity", then: async (p, w) => { w.status = 401; await press(p, /^Diary|^Inbox and/); await expect(p.getByRole("button", { name: "Sign in again" })).toBeVisible(); } },
  offline: { hash: "#inbox/priya", world: taken, then: async (p, w) => { await box(p).fill("Shall I book both for you?"); w.status = 0; await press(p, "Send"); await expect(p.getByText("Not sent.", { exact: false }).first()).toBeVisible(); await expect(p.getByText("No connection.", { exact: false })).toBeVisible(); } },
  unloaded: { world: (w) => { w.status = 500; } },
  numbers: { hash: "#inbox/priya", world: (w) => { taken(w); w.answers.reply = { sent: false, warning: "numbers", translated: "क्या मैं आप दोनों को 5 बजे बुक कर दूँ?" }; }, then: async (p) => { await box(p).fill("Shall I book you both at 4?"); await press(p, "Send"); await expect(p.getByText("Check the numbers")).toBeVisible(); } },
  undelivered: { hash: "#inbox/priya", world: (w) => { taken(w); w.talks.priya.messages.at(-1).undelivered = "failed"; } },
  list: {},
  diary: { hash: "#diary" },
  panel: { hash: "#diary", then: async (p) => { await p.getByRole("button", { name: /^Priya, new/ }).click(); await press(p, "Move"); await expect(p.locator(".panel button.blk").first()).toBeVisible(); } },
  sure: { hash: "#diary", then: async (p) => { await p.getByRole("button", { name: /^Priya, new/ }).click(); await press(p, "Cancel appointment"); await expect(p.getByRole("button", { name: "Keep it" })).toBeFocused(); } },
  longreply: { hash: "#inbox/priya", world: taken, then: async (p) => { await box(p).fill("Yes, that works. Arjun is free at 4:30 pm too, so the two of you can sit side by side. Please come ten minutes early, and bring a picture of the style you want. If you would rather have the color done as well, tell me today, because the patch test must be 48 hours before."); expect(await box(p).evaluate((e) => { const line = parseFloat(getComputedStyle(e).lineHeight); return Math.abs(e.clientHeight / line - Math.round(e.clientHeight / line)) < 0.1; })).toBe(true); } }, // no line cut in half
  patchtest: { hash: "#diary", world: (w) => { Object.assign(w.day.staff[0].bookings[1], { service: "patch_test" }); }, then: async (p) => { await p.getByRole("button", { name: /^Nora/ }).click(); await expect(p.getByRole("button", { name: "Reaction" })).toBeVisible(); } },
  reminded: { hash: "#diary", world: (w) => { w.answers.reminders = { sent: 2 }; }, then: async (p) => { await press(p, "Send reminders due"); await expect(p.locator(".saved")).toHaveText("2 reminders sent."); } },
  dayoff: { hash: "#diary", world: (w) => { w.day.open = null; for (const s of w.day.staff) Object.assign(s, { off: true, bookings: [] }); } },
  activity: { hash: "#activity", world: (w) => { w.acts.push({ ...w.acts[1], seq: 1, at: w.acts[1].at - 86_400 }); } },
  menu: { then: async (p) => { const m = p.locator(".me summary"); if (await m.isVisible()) { await m.click(); await expect(p.getByRole("button", { name: "Sign out" })).toBeVisible(); } } },
  many: { hash: "#inbox/c0", world: long },
};
/** Words cut off inside an appointment: the name must be readable. */
const cut = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".ap b, .panel p, .list b, .list span:not(.last,.sr)")].filter((e) => (e as HTMLElement).checkVisibility({ visibilityProperty: true })).flatMap((e) => {
  const r = e.getBoundingClientRect(), q = (e.closest(".ap") ?? e).getBoundingClientRect();
  return r.right > q.right + 1 || r.bottom > q.bottom + 1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline" ? [e.textContent!.slice(0, 24)] : [];
}));

for (const [name, state] of Object.entries(STATES))
  test(`staff page: ${name} at six widths, light and dark`, async ({ page, browserName }) => {
    test.setTimeout(120_000);
    const errors: string[] = [], safari = browserName === "webkit";
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    for (const [width, height] of safari ? WIDTHS.filter(([w]) => ONE_EACH.has(w)) : WIDTHS) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.goto("about:blank");
      await page.setViewportSize({ width, height });
      const w = afternoon();
      state.world?.(w);
      await play(page, w, state.hash);
      await page.evaluate(() => sessionStorage.clear());
      await page.waitForTimeout(150);
      await state.then?.(page, w);
      for (const theme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.waitForTimeout(100);
        expect.soft([width, theme, await roomy(page, `${SHOTS}/${safari ? "safari-" : ""}team-${name}-${width}-${theme}.png`)]).toEqual([width, theme, ROOMY]);
        expect.soft([width, theme, await measure(page)]).toEqual([width, theme, { wide: false, out: [], small: [], clipped: [] }]);
        if (name !== "many") expect.soft([width, theme, await cut(page)]).toEqual([width, theme, []]);
        if (width === 390 || width === 1440) expect.soft([width, theme, (await new AxeBuilder({ page }).options({ preload: false }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)]).toEqual([width, theme, []]);
      }
    }
    expect(errors.filter((e) => !(safari && NOT_OURS.test(e)))).toEqual([]);
  });
