// What the two fresh reviews of the screens found, one test each. The server rules behind them are in test/worker/screens.test.ts.
import { expect, test, type Page } from "@playwright/test";
import { bookOne, chat, demo, staff, toCard, view } from "./helpers.ts";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 1000, "one laptop-sized engine is enough for these");

const phone = (page: Page) => page.getByRole("region", { name: "Phone" });
const toPhone = (page: Page) => page.getByRole("group", { name: "Where the customer writes" }).getByRole("button", { name: "WhatsApp" }).click();
const picker = (page: Page) => page.getByRole("combobox", { name: "Customer's language" });
const row = (page: Page, name: string) => staff(page).getByRole("list", { name: "Chats" }).getByRole("button", { name: new RegExp(`^${name}`) });
/** The next post to `path` reaches the server, and its reply is lost on the way back. */
async function loseReply(page: Page, path: string): Promise<void> {
  let lost = false;
  await page.route(`**/api/${path}`, async (route) => {
    if (lost || route.request().method() !== "POST") return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
}
/** Posts to `path` are answered late. */
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" })); // a held request must not fail the next test
async function slow(page: Page, path: string, ms: number): Promise<void> {
  await page.route(`**/api/${path}`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const real = await route.fetch();
    await new Promise((r) => setTimeout(r, ms));
    await route.fulfill({ response: real });
  });
}

test("a reply lost on the way is not called unsent", async ({ page }) => {
  await demo(page);
  await toCard(page);
  await loseReply(page, "chat");
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("Booked.")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("a WhatsApp booking lands in the diary on screen", async ({ page }) => {
  await demo(page);
  await toPhone(page);
  await phone(page).getByRole("textbox").press("Enter");
  await phone(page).locator(".wb button").first().click();
  await phone(page).getByRole("button", { name: "Confirm" }).click();
  await expect(staff(page).locator("button.ap.mine")).toBeVisible();
});

test("offline, the diary keeps the day its bookings are for, and says so", async ({ page }) => {
  await demo(page);
  const day = staff(page).locator(".when h3");
  await expect(day).not.toBeEmpty();
  const before = await day.textContent();
  await page.route("**/api/staff/**", (route) => route.abort());
  await staff(page).getByRole("button", { name: "Day after" }).click();
  await expect(staff(page).getByText("couldn't load", { exact: false })).toBeVisible();
  await expect(day).toHaveText(before!);
});

test("a time given to someone else stops showing as being chosen", async ({ page }) => {
  await demo(page);
  await toCard(page);
  await staff(page).getByRole("button", { name: "Let another customer take this time" }).click();
  await expect(staff(page).getByText("Nina is choosing", { exact: false })).toHaveCount(0);
});

test("the salon page's free times follow what was just booked", async ({ page }) => {
  await demo(page);
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  const slot = chat(page).locator("button.blk").first();
  const time = (await slot.locator("b").textContent())!, who = (await slot.locator("span").textContent())!.replace("with ", "");
  await slot.click();
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("Booked.")).toBeVisible();
  await page.getByRole("button", { name: "Close chat" }).click();
  await expect(page.getByRole("list", { name: "Stylists" }).getByRole("listitem").filter({ hasText: who })).not.toContainText(time);
});

test("the picker changes the language of the chat on screen, the phone's too", async ({ page }) => {
  await demo(page);
  await toPhone(page);
  await phone(page).getByRole("textbox").press("Enter");
  await expect(phone(page).locator(".wb button").first()).toBeVisible();
  await picker(page).selectOption("ar");
  await expect(phone(page).getByRole("log")).toContainText(/[؀-ۿ]{3}/);
  await expect(picker(page)).toHaveValue("ar");
});

test("a language picked while a reply is on its way is kept", async ({ page }) => {
  await demo(page);
  await slow(page, "chat", 800);
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await picker(page).selectOption("ta");
  await expect(chat(page).getByRole("button", { name: "ஒருவரிடம் பேச" })).toBeVisible();
  await page.waitForTimeout(2000);
  await expect(picker(page)).toHaveValue("ta");
});

test("the widget: a language picker, no made-up message, clear about staff, and see-through on a dark device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`http://127.0.0.1:${Number(process.env.E2E_PORT) + 2}/`);
  const inside = page.frameLocator("iframe[title='Booking chat']");
  await expect(inside.getByRole("button", { name: "Book or ask" })).toBeVisible();
  expect(await inside.locator("html").evaluate((e) => getComputedStyle(e).colorScheme)).toBe("normal");
  await inside.getByRole("button", { name: "Book or ask" }).click();
  await expect(inside.getByRole("combobox", { name: "Customer's language" })).toBeVisible();
  await expect(inside.getByRole("textbox")).toHaveValue("");
  await inside.getByRole("button", { name: "Talk to a person" }).click();
  await expect(inside.getByText("no staff see chats from this window", { exact: false })).toBeVisible();
});

test("from the phone, the inbox opens on the WhatsApp chat", async ({ page }) => {
  await demo(page);
  await chat(page).getByRole("button", { name: "Ask a question" }).click();
  await view(page, "Inbox");
  await expect(row(page, "Nina")).toBeVisible();
  await toPhone(page);
  await phone(page).getByRole("textbox").fill("Talk to a person");
  await phone(page).getByRole("textbox").press("Enter");
  await phone(page).getByRole("button", { name: /Open the inbox/ }).click();
  await expect(staff(page).locator(".chats [aria-current]")).toContainText("WhatsApp");
});

test("a reply half typed stays with its own chat", async ({ page }) => {
  await demo(page, "#staff/inbox");
  await row(page, "Kavya").click();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await staff(page).getByRole("textbox", { name: "Reply to Kavya" }).fill("only for Kavya");
  await chat(page).getByRole("button", { name: "Talk to a person" }).click();
  await row(page, "Nina").click();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await expect(staff(page).getByRole("textbox", { name: "Reply to Nina" })).not.toHaveValue("only for Kavya");
});

test("the diary reaches as far as booking does", async ({ page }) => {
  await demo(page);
  const next = staff(page).getByRole("button", { name: "Day after" }), day = staff(page).locator(".when h3");
  for (let i = 0; i < 16; i++) {
    const was = await day.textContent();
    await next.click();
    await expect(day).not.toHaveText(was!);
  }
  await expect(next).toBeEnabled();
});

test("Start again while the phone is answering brings nothing back", async ({ page }) => {
  await demo(page);
  await toPhone(page);
  await slow(page, "phone", 1500);
  await phone(page).getByRole("textbox").fill("Haircut please");
  await phone(page).getByRole("textbox").press("Enter");
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Start again" }).click();
  await page.waitForTimeout(2500);
  await expect(phone(page).getByText("Haircut please")).toHaveCount(0);
});

test("the staff side follows a booking made in another tab", async ({ page, context }) => {
  await demo(page);
  const other = await context.newPage();
  await demo(other, "#staff/diary");
  await bookOne(page);
  await expect(staff(other).locator("button.ap.mine")).toBeVisible({ timeout: 10_000 });
});

test("while staff have the chat, no button there does nothing", async ({ page }) => {
  await demo(page);
  await chat(page).getByRole("button", { name: "Talk to a person" }).click();
  await view(page, "Inbox");
  await row(page, "Nina").click();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await staff(page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(chat(page).getByText("Dana:")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Ask a question" })).toHaveCount(0);
});

test("the keyboard's place is kept after a staff button that disappears, and the note stays off the customer's side", async ({ page }) => {
  await demo(page);
  await chat(page).getByRole("button", { name: "Talk to a person" }).click();
  await view(page, "Inbox");
  await row(page, "Nina").click();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await staff(page).getByRole("button", { name: "Return to assistant" }).click();
  await expect(page.locator(".note")).toBeVisible();
  // Read in one go: the screen may redraw between two looks.
  expect(await page.evaluate(() => document.querySelector(".note")!.getBoundingClientRect().left - document.querySelector(".cust")!.getBoundingClientRect().right)).toBeGreaterThanOrEqual(0);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
});

test("an open card keeps its Confirm after a question", async ({ page }) => {
  await demo(page);
  await toCard(page);
  const box = chat(page).getByRole("textbox", { name: "Type a message" });
  await box.fill("do you need a patch test?");
  await box.press("Enter");
  await expect(chat(page).locator("blockquote")).toBeVisible();
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("Booked.")).toBeVisible();
});

test("the appointment's block is whole on a small laptop, with its panel open", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await demo(page);
  await bookOne(page);
  const mine = staff(page).locator("button.ap.mine");
  await mine.click();
  await expect(staff(page).getByRole("region", { name: "Appointment" })).toBeVisible();
  expect(await mine.evaluate((b) => b.querySelector("span")!.getBoundingClientRect().height - b.clientHeight)).toBeLessThanOrEqual(0);
});

test("Back works while the first answers are still on their way", async ({ page }) => {
  await demo(page, "#report");
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "How it works" }).click();
  await page.route("**/api/staff/**", async (route) => { await new Promise((r) => setTimeout(r, 4000)); await route.continue(); });
  await page.route("**/api/free", async (route) => { await new Promise((r) => setTimeout(r, 4000)); await route.continue(); });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "Test report" }).click();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Test report" })).toHaveCount(0);
});

test.describe("a visitor in another time zone", () => {
  test.use({ timezoneId: "Asia/Kolkata" });
  test("sees their own time and the rule on the card", async ({ page }) => {
    await demo(page);
    await toCard(page);
    await expect(chat(page).locator(".card")).toContainText("your time");
    await expect(chat(page).getByText("Move or cancel free until 24 hours before.")).toBeVisible();
  });
});

// 200%: browser zoom on a 1280x800 laptop, a phone held sideways, and the browser's text size doubled.
for (const [width, height] of [[640, 400], [844, 390]] as const)
  test(`the chat stays usable on a short screen (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await demo(page);
    const tall = (selector: string) => page.locator(selector).evaluate((e) => Math.round(e.getBoundingClientRect().height));
    await expect.poll(() => tall("[role=log]")).toBeGreaterThanOrEqual(150);
    await bookOne(page);
    await expect.poll(() => tall("[role=log]")).toBeGreaterThanOrEqual(150);
    await page.getByRole("button", { name: "WhatsApp" }).click();
    await expect.poll(() => tall("[role=log]")).toBeGreaterThanOrEqual(150);
  });

for (const size of [32, 24]) test(`with the browser's text size at ${size}px, nothing overlaps or runs off the side`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.enable");
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: size } });
  await demo(page);
  await page.screenshot({ path: `review-shots/app/bigtext${size}-start.png` });
  const found = () => page.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>("#app button, #app select, #app .menu a, #app h1, #app h2")].filter((e) => !e.closest(".sr") && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 2);
    const boxes = controls.map((e) => [e, e.getBoundingClientRect()] as const);
    const over = boxes.flatMap(([a, r], i) => boxes.slice(i + 1).filter(([b, q]) => !a.contains(b) && !b.contains(a) && Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2 && !a.closest(".head, .log") && !b.closest(".head, .log")).map(([b]) => `${a.textContent!.trim().slice(0, 14)} / ${b.textContent!.trim().slice(0, 14)}`));
    const spilled = controls.filter((e) => e.tagName !== "SELECT" && !e.matches(".ap") && e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent!.trim().slice(0, 14));
    return { wide: document.documentElement.scrollWidth > innerWidth, over: over.slice(0, 4), spilled: spilled.slice(0, 6) };
  });
  expect(await found()).toEqual({ wide: false, over: [], spilled: [] });
  if (await page.getByRole("region", { name: "Chat" }).isVisible()) await bookOne(page);
  await page.screenshot({ path: `review-shots/app/bigtext${size}-booked.png` });
  expect(await found()).toEqual({ wide: false, over: [], spilled: [] });
});

// ---------------------------------------------------------------- what the recheck of those fixes found

const toStaff = (page: Page) => chat(page).getByRole("button", { name: "Talk to a person" }).click();
const takeOverNina = async (page: Page) => { await view(page, "Inbox"); await row(page, "Nina").click(); await staff(page).getByRole("button", { name: "Take over" }).click(); };

test("the phone drops 'Try again' once the message turns up", async ({ page }) => {
  await demo(page);
  await toPhone(page);
  await phone(page).getByRole("textbox").press("Enter");
  await expect(phone(page).locator(".wb button").first()).toBeVisible();
  let lost = 0;
  await page.route("**/api/phone*", async (route) => {
    if (lost >= 3) return route.continue();
    lost++;
    if (route.request().method() === "POST") await route.fetch(); // it arrives, and both the reply and the looks after it are lost
    await route.abort();
  });
  await phone(page).getByRole("textbox").fill("Talk to a person");
  await phone(page).getByRole("textbox").press("Enter");
  await expect(phone(page).getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(phone(page).getByRole("button", { name: "Try again" })).toHaveCount(0, { timeout: 15_000 });
});

test("a staff reply whose answer is lost is not offered for sending twice", async ({ page }) => {
  await demo(page);
  await toStaff(page);
  await takeOverNina(page);
  await loseReply(page, "staff/reply");
  const box = staff(page).getByRole("textbox", { name: "Reply to Nina" });
  await box.fill("Come in at three");
  await box.press("Enter");
  await expect(box).toHaveValue("");
  await expect(staff(page).locator(".pair").getByText("Come in at three")).toHaveCount(1);
  await expect(page.locator("#told")).not.toContainText("didn't go");
});

test("a staff press whose answer is lost is not called undone", async ({ page }) => {
  await demo(page);
  await bookOne(page);
  await view(page, "Diary");
  await staff(page).locator("button.ap.mine").click();
  await loseReply(page, "staff/change");
  await staff(page).getByRole("button", { name: "Cancel appointment" }).click();
  await expect(staff(page).locator("button.ap.mine")).toHaveCount(0);
  await expect(page.locator("#told")).toContainText("No answer came back");
});

test("picking a language after a message failed keeps the customer's words", async ({ page }) => {
  await demo(page);
  await chat(page).getByRole("button", { name: "Ask a question" }).click();
  await expect(chat(page).getByText("What would you like to know?")).toBeVisible();
  let failed = false;
  await page.route("**/api/chat", async (route) => {
    if (failed || route.request().method() !== "POST") return route.continue();
    failed = true;
    await new Promise((r) => setTimeout(r, 800));
    await route.abort();
  });
  await chat(page).getByRole("textbox").fill("Where can I park?");
  await chat(page).getByRole("textbox").press("Enter");
  await picker(page).selectOption("es");
  await expect(chat(page).locator("[data-a=retry]")).toBeVisible();
  await expect(chat(page).getByText("Where can I park?")).toBeVisible();
  await chat(page).locator("[data-a=retry]").click();
  await expect(chat(page).locator("p.me", { hasText: "Español" })).toBeVisible();
  await expect(chat(page).getByText("Where can I park?")).toBeVisible();
});

test("Start again while the demo is still opening sends nothing to the new one", async ({ page }) => {
  await demo(page);
  await slow(page, "open", 1500);
  await toStaff(page);
  await page.getByRole("button", { name: "Start again" }).click();
  await page.waitForTimeout(2500);
  await chat(page).getByRole("button", { name: "My appointments" }).click();
  await expect(chat(page).getByText("You have no appointments yet.")).toBeVisible();
  await expect(chat(page).locator("p.me", { hasText: "Talk to a person" })).toHaveCount(0);
});

test("Start again while the chat is being read again keeps the old one away", async ({ page }) => {
  await demo(page);
  await toCard(page);
  await page.route("**/api/chat?*", async (route) => {
    const real = await route.fetch();
    await new Promise((r) => setTimeout(r, 2000));
    await route.fulfill({ response: real });
  });
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("Booked.")).toBeVisible();
  await page.getByRole("button", { name: "Start again" }).click();
  await page.waitForTimeout(3000);
  await expect(chat(page).getByText("Booked.")).toHaveCount(0);
});

test("on the phone an open card keeps its Confirm after a question", async ({ page }) => {
  await demo(page);
  await toPhone(page);
  await phone(page).getByRole("textbox").press("Enter");
  await phone(page).locator(".wb button").first().click();
  await expect(phone(page).getByRole("button", { name: "Confirm" })).toBeVisible();
  await phone(page).getByRole("textbox").fill("Where can I park?");
  await phone(page).getByRole("textbox").press("Enter");
  await expect(phone(page).getByText("Our pages don't say", { exact: false })).toBeVisible();
  await phone(page).getByRole("button", { name: "Confirm" }).click();
  await expect(phone(page).getByText("Booked.", { exact: false })).toBeVisible();
});

test("on the phone too, no 'Ask a question' while staff have the chat", async ({ page }) => {
  await demo(page);
  await toPhone(page);
  await phone(page).getByRole("textbox").fill("Talk to a person");
  await phone(page).getByRole("textbox").press("Enter");
  await view(page, "Inbox");
  await row(page, "Nina").filter({ hasText: "WhatsApp" }).click();
  await expect(staff(page).getByRole("heading", { name: /Nina/ })).toBeVisible();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await expect(phone(page).getByRole("button", { name: "Ask a question" })).toHaveCount(0, { timeout: 8000 });
});

test("staff buttons come back even when the clock's look overtakes the press's", async ({ page }) => {
  await demo(page);
  await toStaff(page);
  await view(page, "Diary");
  await expect(chat(page).getByRole("button", { name: /Open the inbox/ })).toBeVisible();
  let pressed = false, held = false;
  await page.route("**/api/staff/**", async (route) => {
    if (route.request().method() === "POST") { pressed = true; return route.continue(); }
    if (pressed && !held) { held = true; await new Promise((r) => setTimeout(r, 8000)); }
    await route.continue();
  });
  const button = staff(page).getByRole("button", { name: "Send reminders now" });
  await button.click();
  await page.waitForTimeout(9000);
  await expect(button).toBeEnabled({ timeout: 1000 });
});

test("another tab's news leaves the typing place and the reading place alone", async ({ page, context }) => {
  await demo(page);
  await toStaff(page);
  await takeOverNina(page);
  const box = staff(page).getByRole("textbox", { name: "Reply to Nina" });
  await expect(box).toBeFocused(); // the take-over's last redraw is done: a box from before it is no longer on the page
  await box.fill("Hello there");
  await page.evaluate(() => (document.activeElement as HTMLInputElement).setSelectionRange(5, 5));
  const other = await context.newPage();
  await demo(other);
  await chat(other).getByRole("textbox").fill("Where can I park?");
  await chat(other).getByRole("textbox").press("Enter");
  await expect(staff(page).getByText("Where can I park?")).toBeVisible({ timeout: 10_000 });
  expect(await box.evaluate((e: HTMLInputElement) => [e.value, e.selectionStart])).toEqual(["Hello there", 5]);
});

test("a failed message stays on screen when the demo had been cleared", async ({ page }) => {
  await demo(page);
  await toStaff(page);
  await expect(chat(page).getByRole("button", { name: /Open the inbox/ })).toBeVisible();
  await page.route("**/api/chat*", (route) => (route.request().method() === "POST" ? route.abort() : route.fulfill({ status: 410, json: { error: "This demo was cleared." } })));
  await chat(page).getByRole("textbox").fill("Where can I park?");
  await chat(page).getByRole("textbox").press("Enter");
  await expect(chat(page).locator("[data-a=retry]")).toBeVisible();
  await expect(chat(page).getByText("Where can I park?")).toBeVisible();
});

test("a tab left alone for ten minutes stops asking for the staff side", async ({ page }) => {
  await page.clock.install();
  await demo(page);
  await toStaff(page);
  await view(page, "Diary");
  await page.clock.fastForward("11:00");
  await page.waitForTimeout(500);
  let asked = 0;
  page.on("request", (r) => { if (r.url().includes("/api/staff/")) asked++; });
  await page.clock.runFor(30_000);
  await page.waitForTimeout(500);
  expect(asked).toBe(0);
});

test("a press is not lost when the screen redraws under it", async ({ page }) => {
  await demo(page);
  let scheme: "dark" | "light" = "light";
  /** Mouse down, then a redraw (a change of the device's colors forces one), then mouse up. */
  const press = async (target: ReturnType<Page["getByRole"]>) => {
    await page.waitForTimeout(800); // the screen is at rest before the press starts
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.emulateMedia({ colorScheme: (scheme = scheme === "dark" ? "light" : "dark") });
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  await press(chat(page).getByRole("button", { name: "Book a haircut" }));
  await expect(chat(page).locator("button.blk").first()).toBeVisible();
  const activity = page.getByRole("group", { name: "Staff screens" }).getByRole("button", { name: /^Activity/ });
  await press(activity);
  await expect(activity).toHaveAttribute("aria-pressed", "true");
  await press(page.getByRole("button", { name: "Test report" }));
  await expect(page.getByRole("heading", { name: "Test report" })).toBeVisible();
});

/** A route that holds its requests until `open` is called. */
async function held(page: Page, url: RegExp): Promise<() => void> {
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  await page.route(url, async (route) => { await gate; await route.continue(); });
  return open;
}

test("an appointment opened while a move is still refreshing stays open", async ({ page }) => {
  await demo(page);
  await bookOne(page);
  const mine = staff(page).locator("button.ap.mine"), panel = staff(page).getByRole("region", { name: "Appointment" });
  await mine.click();
  await panel.getByRole("button", { name: "Move" }).click();
  const open = await held(page, /\/api\/chat\?/);
  await panel.locator("button.blk").first().click();
  await expect(page.locator(".note")).toContainText("Moved.");
  await expect(panel).toHaveCount(0);
  await mine.click();
  await expect(panel).toBeVisible();
  open();
  await page.waitForTimeout(1500);
  await expect(panel).toBeVisible();
});

test("times that arrive late are not offered under another appointment", async ({ page }) => {
  // A second appointment of the visitor's on the same day, stood in for: only the screen is under test.
  await page.route("**/api/staff/diary*", async (route) => {
    const real = await (await route.fetch()).json();
    for (const p of real.staff) for (const b of [...p.bookings]) if (b.yours) p.bookings.push({ ...b, ref: "SECOND", start: b.start + 7200, end: b.end + 7200 });
    await route.fulfill({ json: real });
  });
  await demo(page);
  await bookOne(page);
  const mine = staff(page).locator("button.ap.mine"), panel = staff(page).getByRole("region", { name: "Appointment" });
  await expect(mine).toHaveCount(2);
  await mine.first().click();
  const open = await held(page, /\/api\/staff\/times/);
  await panel.getByRole("button", { name: "Move" }).click();
  await mine.last().click();
  open();
  await page.waitForTimeout(1000);
  await expect(panel.getByRole("button", { name: "Move" })).toBeVisible();
  await expect(panel.locator("button.blk")).toHaveCount(0);
});
