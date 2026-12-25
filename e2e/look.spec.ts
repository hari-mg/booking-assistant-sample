// Every state at six widths, light and dark: nothing runs off the side, every control can be tapped, and a screen reader's checks pass (SPEC 10 B, J).
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { bookOne, chat, demo, staff, toCard, view } from "./helpers.ts";
import { nativeArrows, tight, type Least } from "./room.ts";

const SHOTS = process.env.SHOTS ?? "review-shots/app";
/** Room inside every control is a strict rule. Sides, then top and bottom, in px as seen. */
const ROOM: Least = [
  ["select", 12, 6], [".n", 4, 4], [".tiny", 3, 1], [".ap", 5, 4], [".days button", 4, 6],
  ["button, summary", 8, 6], [".card, .pair, .me, .out, .pl2 p.it, .turn.dana p, blockquote, .paused, .req, .panel, .note, .team li, .lanes li, .off span", 8, 6],
];
const roomy = async (page: Page, path: string) => {
  await page.mouse.move(0, 0); // no button looks different because the mouse is on it
  return { native: await nativeArrows(page), tight: await tight(page, () => page.screenshot({ path }), ROOM) };
};
const ROOMY = { native: [], tight: [] };

const WIDTHS = [[390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]] as const;
/** In Safari's engine one width for each of the three layouts, to keep the run short. All six passed there on 2026-12-25. */
const ONE_EACH = new Set<number>([390, 1024, 1280]);
/** Puts a reply the server gives only when a budget runs out under the chat that is there. */
async function told(page: Page, key: string, hours = 0): Promise<void> {
  await page.route("**/api/chat*", async (route) => {
    const reply = await route.fetch(), body = await reply.json();
    const seq = (body.messages.at(-1)?.seq ?? 0) + 1;
    body.messages.push({ seq, who: "assistant", at: Math.floor(Date.now() / 1000), out: { kind: "say", key, hours } });
    await route.fulfill({ response: reply, json: body });
  });
  await chat(page).getByRole("textbox").fill("Hello");
  await chat(page).getByRole("textbox").press("Enter");
}
/** Nina's own chat in the inbox, waiting for staff. */
async function toNina(p: Page): Promise<void> {
  await chat(p).getByRole("button", { name: "Talk to a person" }).click();
  await expect(chat(p).getByText("I've asked our staff", { exact: false })).toBeVisible();
  await view(p, "Inbox");
  await staff(p).locator(".chats button", { hasText: "Nina" }).click();
  await expect(staff(p).getByRole("heading", { name: /^Nina/ })).toBeVisible();
}
const STATES: Record<string, (page: Page) => Promise<void>> = {
  start: async () => {},
  shut: async (p) => { await p.getByRole("button", { name: "Close chat" }).click(); },
  times: async (p) => { await chat(p).getByRole("button", { name: "Book a haircut" }).click(); await expect(chat(p).locator("button.blk").first()).toBeVisible(); },
  card: toCard,
  booked: bookOne,
  mine: async (p) => { await bookOne(p); await chat(p).getByRole("button", { name: "My appointments" }).click(); await expect(chat(p).getByRole("button", { name: "Cancel appointment" })).toBeVisible(); },
  whatsapp: async (p) => { await p.getByRole("button", { name: "WhatsApp" }).click(); await p.getByRole("region", { name: "Phone" }).getByRole("textbox").press("Enter"); await expect(p.locator(".wb button").first()).toBeVisible(); },
  choosing: async (p) => { await toCard(p); await view(p, "Diary"); await expect(staff(p).locator(".choosing")).toBeVisible(); },
  diary: async (p) => { await bookOne(p); await view(p, "Diary"); await expect(staff(p).locator("button.ap.mine")).toBeVisible(); },
  asked: toNina,
  moretimes: async (p) => { await chat(p).getByRole("button", { name: "Book a haircut" }).click(); await chat(p).getByRole("button", { name: "More times" }).click(); await expect(chat(p).locator(".days button").first()).toBeVisible(); },
  inbox: async (p) => { await toNina(p); await staff(p).getByRole("button", { name: "Take over" }).click(); await expect(staff(p).getByRole("textbox")).toBeVisible(); },
  activity: async (p) => { await bookOne(p); await view(p, "Activity"); },
  answer: async (p) => { await chat(p).getByRole("button", { name: "Ask a question" }).click(); await chat(p).getByRole("button", { name: /patch test/i }).click(); await expect(chat(p).locator("blockquote")).toBeVisible(); },
  failed: async (p) => { await p.route("**/api/chat", (r) => (r.request().method() === "POST" ? r.abort() : r.continue())); await chat(p).getByRole("textbox").press("Enter"); await expect(chat(p).getByRole("button", { name: "Try again" })).toBeVisible(); await p.unroute("**/api/chat"); },
  panel: async (p) => { await bookOne(p); await view(p, "Diary"); await staff(p).locator("button.ap.mine").click(); await staff(p).getByRole("button", { name: "Move" }).click(); await expect(staff(p).locator(".panel button.blk").first()).toBeVisible(); },
  closed: async (p) => { await toNina(p); await staff(p).getByRole("button", { name: "Take over" }).click(); await expect(staff(p).getByRole("textbox")).toBeVisible(); await staff(p).getByRole("button", { name: "Close", exact: true }).click(); await expect(staff(p).getByText("This chat is closed", { exact: false })).toBeVisible(); },
  paused: async (p) => { await told(p, "paused", 5); await expect(chat(p).getByRole("textbox")).toBeDisabled(); },
  limit: async (p) => { await told(p, "typed_limit"); await expect(chat(p).getByText("You've used today's typed messages", { exact: false })).toBeVisible(); },
  reading: async (p) => { await p.route("**/api/chat", (r) => (r.request().method() === "POST" ? undefined : r.continue())); await chat(p).getByRole("textbox").press("Enter"); await expect(chat(p).getByText("Reading your message")).toBeVisible(); },
  closedday: async (p) => { await view(p, "Diary"); for (let i = 0; i < 8 && !(await staff(p).getByText("The salon is closed on this day.").isVisible()); i++) { const day = await staff(p).locator(".when h3").innerText(); await staff(p).getByRole("button", { name: "Day after" }).click(); await expect(staff(p).locator(".when h3")).not.toHaveText(day, { useInnerText: true }); } await p.waitForTimeout(1000); await expect(staff(p).getByText("The salon is closed on this day.")).toBeVisible(); },
  cancel: async (p) => { await bookOne(p); await chat(p).getByRole("button", { name: "My appointments" }).click(); await chat(p).getByRole("button", { name: "Cancel appointment" }).click(); await expect(chat(p).getByRole("button", { name: "Keep it" })).toBeVisible(); },
  phoneempty: async (p) => { await p.getByRole("button", { name: "WhatsApp" }).click(); await expect(p.getByText("On WhatsApp the customer writes first.", { exact: false })).toBeVisible(); },
  menu: async (p) => { const m = p.locator(".menu summary"); if (await m.isVisible()) { await m.click(); await expect(p.locator(".menu nav")).toBeVisible(); } },
  report: async (p) => { await p.goto("/#report"); },
  reportend: async (p) => { await p.goto("/#report"); await expect(p.locator(".missed")).toBeAttached(); await p.evaluate(() => [...document.querySelectorAll(".body > div")].at(-1)!.scrollIntoView({ block: "end" })); },
  how: async (p) => { await p.goto("/#how"); },
};

/** Safari's engine only: the style Playwright adds for its picture, which our policy refuses, and requests cut off because the test left the page. */
const NOT_OURS = /^(Refused to apply a stylesheet because its hash|Error$|TypeError: Load failed$)/;

async function measure(page: Page) {
  return page.evaluate(() => {
    const visible = (e: Element) => (e as HTMLElement).checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 2;
    const all = [...document.querySelectorAll("#app *")].filter((e) => !e.closest("svg,.sr") && visible(e));
    return {
      wide: document.documentElement.scrollWidth > innerWidth,
      out: all.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map((e) => `${e.tagName}.${e.className}`).slice(0, 4),
      small: all.filter((e) => e.matches("button,select,summary,input,.menu a") && !e.matches(".ap") && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).slice(0, 20)),
      clipped: all.filter((e) => e.matches("button,a,h1,h2,h3,h4,b,li,p") && !e.matches(".ap,.tiny,.short") && e.clientWidth && e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent!.slice(0, 24)),
    };
  });
}

// Rarely, Safari's engine shows no sign of a press the test made. A failed test prints what the page was sent, to tell a lost press from a slow reply.
const KINDS = ["pointerdown", "pointerup", "click", "keydown", "submit", "blur"];
test.beforeEach(({ page }) => page.addInitScript((kinds) => {
  const sent: string[] = ((window as any).sent = []);
  for (const k of kinds) window.addEventListener(k, (e) => { const on = e.target as Element; sent.push(`${Math.round(e.timeStamp)} ${k} ${on.closest?.("button, input, form")?.outerHTML.slice(0, 70) ?? on.nodeName ?? "window"}`); }, true);
}, KINDS));
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) console.log(`What the page was sent (${info.title}):\n${await page.evaluate(() => (window as any).sent.slice(-20).join("\n")).catch(String)}`);
});

for (const [name, reach] of Object.entries(STATES))
  test(`${name} at six widths, light and dark`, async ({ page, browserName }) => {
    test.setTimeout(120_000);
    for (const [width, height] of browserName === "webkit" ? WIDTHS.filter(([w]) => ONE_EACH.has(w)) : WIDTHS) {
      await page.setViewportSize({ width, height });
      await page.context().clearCookies();
      await page.goto("/");
      await page.evaluate(() => localStorage.clear());
      const errors = await demo(page);
      await reach(page);
      for (const theme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.waitForTimeout(150);
        expect.soft([width, theme, await roomy(page, `${SHOTS}/${browserName === "webkit" ? "safari-" : ""}${name}-${width}-${theme}.png`)]).toEqual([width, theme, ROOMY]);
        expect([width, theme, await measure(page)]).toEqual([width, theme, { wide: false, out: [], small: [], clipped: [] }]);
        if (width === 390 || width === 1440) expect([width, theme, (await new AxeBuilder({ page }).options({ preload: false }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)]).toEqual([width, theme, []]);
      }
      expect(errors.filter((e) => !(name === "failed" && e.includes("ERR_FAILED")) && !(browserName === "webkit" && NOT_OURS.test(e)))).toEqual([]); // that state cuts a request off on purpose
    }
  });

test("Tamil and Arabic fit at phone and laptop widths", async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // not measured while the booking slides in
  for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const lang of ["ta", "ar", "es", "hi"]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await demo(page);
    await page.getByRole("combobox", { name: "Customer's language" }).selectOption(lang);
    await page.locator(".win .turn button.go").first().click();
    await expect(page.locator(".win button.blk").first()).toBeVisible();
    await page.locator(".win button.blk").first().click();
    await page.locator(".win button.go").click();
    await expect(page.locator(".win .card").last()).toBeVisible(); // a quick reply has already added the booked one
    await expect(page.locator('.win button[data-a="calendar"]')).toBeVisible();
    expect.soft([lang, width, await roomy(page, `${SHOTS}/${browserName === "webkit" ? "safari-" : ""}lang-${lang}-${width}.png`)]).toEqual([lang, width, ROOMY]);
    expect([lang, width, await measure(page)]).toEqual([lang, width, { wide: false, out: [], small: [], clipped: [] }]);
  }
});
