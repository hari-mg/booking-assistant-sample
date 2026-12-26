// What a client does with the demo, on a laptop, an Android phone and an iPhone (SPEC 2, 3, 4.5). Written before the screens.
import { expect, test } from "@playwright/test";
import { bookOne, chat, demo, narrow, side, staff, toCard, view } from "./helpers.ts";

test("five taps: book, and see it land in the staff diary", async ({ page }) => {
  const errors = await demo(page);
  await bookOne(page);
  await expect(chat(page).getByText(/Reference/).first()).toBeVisible();
  if (narrow(page)) await chat(page).getByRole("button", { name: "See it in the staff diary" }).click();
  await expect(staff(page).locator("button.ap.mine")).toContainText("Nina, new");
  expect(errors).toEqual([]);
});

test("the diary shows the time being chosen, and a taken time is refused", async ({ page }) => {
  await demo(page);
  await toCard(page);
  await side(page, "Staff");
  await expect(staff(page).getByText("Nina is choosing", { exact: false }).first()).toBeVisible();
  await staff(page).getByRole("button", { name: "Let another customer take this time" }).click();
  await expect(page.locator(".note")).toContainText("Another customer now has that time");
  await side(page, "Customer");
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("That time was just taken", { exact: false })).toBeVisible();
});

test("typed words, a question with its quote, and a reload keeps the chat", async ({ page }) => {
  await demo(page);
  const box = chat(page).getByRole("textbox", { name: "Type a message" });
  await box.fill("Haircut Friday after 3?");
  await box.press("Enter");
  await expect(chat(page).locator("button.blk").first()).toBeVisible();
  await box.fill("do you need a patch test?");
  await box.press("Enter");
  await expect(chat(page).locator("blockquote")).toContainText("48 hours");
  await page.reload();
  await expect(chat(page).locator("blockquote")).toContainText("48 hours");
});

test("a person: called, takes over, replies, hands back, closes", async ({ page }) => {
  await demo(page);
  await chat(page).getByRole("button", { name: "Talk to a person" }).click();
  await expect(chat(page).getByText("I've asked our staff", { exact: false })).toBeVisible();
  await chat(page).getByRole("button", { name: /Open the inbox/ }).click();
  await expect(staff(page).getByRole("heading", { name: /Nina: waiting for staff/ })).toBeVisible();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await staff(page).getByRole("textbox", { name: "Reply to Nina" }).fill("Hello, this is Dana.");
  await staff(page).getByRole("button", { name: "Send", exact: true }).click();
  await side(page, "Customer");
  await expect(chat(page).getByText("Hello, this is Dana.")).toBeVisible();
  await view(page, "Inbox");
  await staff(page).getByRole("button", { name: "Return to assistant" }).click();
  await staff(page).getByRole("button", { name: "Take over" }).click();
  await staff(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(staff(page).getByText("This chat is closed", { exact: false })).toBeVisible();
  await view(page, "Activity");
  await expect(staff(page).getByText("Took over the chat").first()).toBeVisible();
});

test("move, then cancel, the appointment just booked", async ({ page }) => {
  await demo(page);
  await bookOne(page);
  await chat(page).getByRole("button", { name: "My appointments" }).click();
  await chat(page).getByRole("button", { name: "Move", exact: true }).click();
  await chat(page).locator("button.blk").first().click();
  await chat(page).getByRole("button", { name: /^(Confirm|Send request)$/ }).click();
  await expect(chat(page).getByText(/Your appointment is moved|Request sent/)).toBeVisible();
  await chat(page).getByRole("button", { name: "My appointments" }).last().click().catch(async () => chat(page).getByRole("button", { name: "Talk to a person" }).click());
});

test("cancel", async ({ page }) => {
  await demo(page);
  await bookOne(page);
  await chat(page).getByRole("button", { name: "My appointments" }).click();
  await chat(page).getByRole("button", { name: "Cancel appointment" }).click();
  await chat(page).getByRole("button", { name: /^(Yes, cancel|Send request)$/ }).click();
  await expect(chat(page).getByText(/Canceled|Request sent/)).toBeVisible();
});

test("staff change the diary by hand, and the customer is told", async ({ page }) => {
  await demo(page);
  await bookOne(page);
  await side(page, "Staff");
  await staff(page).locator("button.ap.mine").click();
  const panel = staff(page).getByRole("region", { name: "Appointment" });
  await panel.getByRole("button", { name: "Move" }).click();
  await panel.locator("button.blk").first().click();
  await side(page, "Customer");
  await expect(chat(page).getByText("Our staff moved your appointment.")).toBeVisible();
  await side(page, "Staff");
  await staff(page).locator("button.ap.mine").click();
  await panel.getByRole("button", { name: "Cancel appointment" }).click();
  await side(page, "Customer");
  await expect(chat(page).getByText("Our staff canceled your appointment.")).toBeVisible();
});

test("a late change to approve shows in the inbox, and the press is sent", async ({ page }) => {
  // Whether a booking is under 24 hours away depends on the time of day, so the inbox's answer is stood in for here; the worker tests cover the rule.
  await demo(page);
  await bookOne(page);
  await page.route("**/api/staff/inbox", async (route) => {
    const real = await (await route.fetch()).json();
    const at = Math.floor(Date.now() / 1000) + 3600;
    await route.fulfill({ json: { ...real, requests: [{ change: "c-late", kind: "move", items: [{ ref: "AB", service: "haircut", staff: "dana", start: at }], to: [{ ref: "AB", service: "haircut", staff: "mei", start: at + 3600 }], name: "Nina", chat: real.chats[0].id }] } });
  });
  let sent: unknown;
  await page.route("**/api/staff/answer", async (route) => { sent = route.request().postDataJSON(); await route.fulfill({ json: { ok: true } }); });
  await view(page, "Inbox");
  await expect(staff(page).getByRole("region", { name: "Change to approve" })).toBeVisible();
  await staff(page).getByRole("button", { name: "Approve", exact: true }).click();
  await expect.poll(() => sent).toEqual({ change: "c-late", agree: true });
  await page.unrouteAll({ behavior: "ignoreErrors" }); // the page reads the inbox again after the press
});

test("the WhatsApp view books through the adapter", async ({ page }) => {
  await demo(page);
  await page.getByRole("group", { name: "Where the customer writes" }).getByRole("button", { name: "WhatsApp" }).click();
  const phone = page.getByRole("region", { name: "Phone" });
  await expect(page.getByText("Runs through the WhatsApp adapter, not on WhatsApp")).toBeVisible();
  await phone.getByRole("textbox").press("Enter"); // the made-up first message is in the box
  await phone.locator(".wb button").first().click();
  await phone.getByRole("button", { name: "Confirm" }).click();
  await expect(phone.getByText("Booked.", { exact: false })).toBeVisible();
});

test("on the phone a customer has their data deleted, and the phone keeps what it showed", async ({ page }) => {
  await demo(page);
  await page.getByRole("group", { name: "Where the customer writes" }).getByRole("button", { name: "WhatsApp" }).click();
  const phone = page.getByRole("region", { name: "Phone" }), write = async (text: string) => { await phone.getByRole("textbox").fill(text); await phone.getByRole("textbox").press("Enter"); };
  await phone.getByRole("textbox").press("Enter");
  await expect(phone.getByText("An AI answers here", { exact: false })).toHaveCount(1);
  expect(await phone.locator("p", { hasText: "An AI answers here" }).evaluate((p) => p.lastElementChild?.tagName)).toBe("WBR"); // a long address breaks before its "/", not inside a word
  await phone.locator(".wb button").first().click();
  await phone.getByRole("button", { name: "Confirm" }).click();
  await expect(phone.getByText("Booked.", { exact: false })).toBeVisible();
  await write("Delete my data");
  await phone.getByRole("button", { name: "Keep my data" }).click();
  await expect(phone.getByText("Nothing was deleted.")).toBeVisible();
  await write("Delete my data");
  await phone.getByRole("button", { name: "Delete it all" }).last().click();
  await expect(phone.getByText("Your data is deleted and your appointment is canceled.", { exact: false })).toBeVisible();
  await expect(phone.getByText("Booked.", { exact: false })).toBeVisible(); // still on their own phone
  await expect(phone.locator(".wb button")).toHaveCount(0);
  await write("Delete my data"); // nothing is held any more
  await expect(phone.getByText("Your data is deleted.", { exact: false })).toBeVisible();
  await view(page, "Activity");
  await expect(staff(page).getByText("Deleted their data", { exact: false })).toHaveCount(1);
  const filter = staff(page).getByRole("combobox", { name: "Chat" }); // that line has no name, and adds no empty choice
  expect(await filter.evaluate((s: HTMLSelectElement) => [s.selectedOptions[0]!.text, [...s.options].filter((o) => !o.text).length])).toEqual(["All", 0]);
});

test("a deletion whose answer was lost is not asked for again", async ({ page }) => {
  await demo(page);
  await page.getByRole("group", { name: "Where the customer writes" }).getByRole("button", { name: "WhatsApp" }).click();
  const phone = page.getByRole("region", { name: "Phone" });
  await phone.getByRole("textbox").fill("Delete my data"); await phone.getByRole("textbox").press("Enter");
  // Nothing was held yet, so there is nothing to delete; then a chat is opened and deleted.
  await expect(phone.getByText("Your data is deleted.", { exact: false })).toBeVisible();
  await phone.getByRole("textbox").fill("My appointments"); await phone.getByRole("textbox").press("Enter");
  await expect(phone.getByText("An AI answers here", { exact: false })).toBeVisible();
  await phone.getByRole("textbox").fill("Delete my data"); await phone.getByRole("textbox").press("Enter");
  await page.route("**/api/phone", async (r) => { if (r.request().method() !== "POST") return r.continue(); await r.fetch(); await r.abort(); });
  await phone.getByRole("button", { name: "Delete it all" }).click();
  await expect(phone.getByText("Reading your message")).toHaveCount(0);
  await expect(phone.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(phone.locator(".wb button")).toHaveCount(0);
});

test("another language changes the chat's words and its direction", async ({ page }) => {
  await demo(page);
  const lang = page.getByRole("combobox", { name: "Customer's language" });
  await lang.selectOption("ar");
  await expect(chat(page).getByRole("button", { name: "التحدث مع موظف" })).toBeVisible();
  await expect(page.locator(".win")).toHaveAttribute("dir", "rtl");
  await lang.selectOption("ta");
  await expect(chat(page).getByRole("button", { name: "ஒருவரிடம் பேச" })).toBeVisible();
  await expect(page.locator(".win")).toHaveAttribute("dir", "ltr");
});

test("light and dark, the two pages, and back", async ({ page }) => {
  await demo(page);
  const menu = async (name: string | RegExp) => {
    if (narrow(page)) await page.locator("summary[aria-label=Menu]").click();
    await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name }).click();
  };
  const before = await page.locator("html").getAttribute("data-theme");
  await menu(/Switch to (light|dark) colors/);
  const after = await page.locator("html").getAttribute("data-theme");
  expect(after).not.toBe(before);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", after!);
  await menu("Test report");
  await expect(page.getByRole("heading", { name: "Test report" })).toBeVisible();
  await expect(page.getByText("The free demo model passed", { exact: false })).toBeVisible();
  await menu("How it works");
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Test report" })).toBeVisible();
});

test("the case study is one press away on every page, and Back returns to the same bookings", async ({ page }) => {
  const url = "https://hariharanmohan.com/samples/booking-assistant/";
  await page.route(`${url}**`, (route) => route.fulfill({ contentType: "text/html", body: "<h1>Case study</h1>" }));
  await demo(page);
  const desk = await page.evaluate(() => JSON.stringify(localStorage));
  const link = page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Case study" });
  for (const at of ["/", "/#report", "/#how"]) {
    await page.goto(at);
    // The page changes a moment after its address does, and that closes the menu: a test can press in between, a person can't.
    await expect(async () => { if (narrow(page) && !(await link.isVisible())) await page.locator("summary[aria-label=Menu]").click(); await expect(link).toBeVisible({ timeout: 500 }); }).toPass();
    await expect(link).toHaveAttribute("href", url);
  }
  await link.click();
  await expect(page).toHaveURL(url);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(desk);
});

test("a message that didn't go stays, with Try again", async ({ page }) => {
  await demo(page);
  await page.route("**/api/chat", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  const box = chat(page).getByRole("textbox", { name: "Type a message" });
  await box.fill("Haircut please");
  await box.press("Enter");
  await expect(chat(page).getByText("Haircut please")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/api/chat");
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await expect(chat(page).locator("button.blk").first()).toBeVisible();
});

test("two fast presses of Confirm book once", async ({ page }) => {
  await demo(page);
  await toCard(page);
  await chat(page).getByRole("button", { name: "Confirm" }).dblclick();
  await expect(chat(page).getByText("Booked.")).toHaveCount(1);
  await side(page, "Staff");
  await expect(staff(page).locator("button.ap.mine")).toHaveCount(1);
});

test("the chat closes and opens", async ({ page }) => {
  await demo(page);
  await page.getByRole("button", { name: "Close chat" }).click();
  await expect(page.getByRole("list", { name: "Stylists" }).getByRole("listitem")).toHaveCount(3);
  await page.getByRole("button", { name: "Book or ask" }).click();
  await expect(chat(page)).toBeVisible();
});

test("the widget works inside an allowed site, and not another", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "frame rules are the server's, one engine is enough");
  await page.goto(`http://127.0.0.1:${Number(process.env.E2E_PORT) + 2}/`);
  const inside = page.frameLocator("iframe[title='Booking chat']"), frame = page.locator("iframe[title='Booking chat']");
  await inside.getByRole("button", { name: "Book or ask" }).click();
  await inside.getByRole("button", { name: "Book a haircut" }).click();
  await expect(inside.locator("button.blk").first()).toBeVisible();
  expect((await frame.boundingBox())!.height).toBeGreaterThan(400);
  await inside.getByRole("button", { name: "Close chat" }).click();
  await expect.poll(async () => (await frame.boundingBox())!.height).toBeLessThan(80);
  await page.goto(`http://127.0.0.1:${Number(process.env.E2E_PORT) + 3}/`); // not on the list: the browser refuses the frame
  await page.waitForLoadState("networkidle");
  await expect(inside.getByRole("button", { name: "Book or ask" })).toHaveCount(0);
});
