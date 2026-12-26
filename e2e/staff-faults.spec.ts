// What a review found on the salon's own staff page, each held by a test: replies across a reload, another person in the same browser, notes, links and looking for news.
import { expect, test, type Page } from "@playwright/test";
import { afternoon, customer, got, member, play, SALON, signIn, someone, taken, type Afternoon } from "./salon.ts";

const button = (p: Page, name: string | RegExp) => p.getByRole("button", { name }).filter({ visible: true }).first();
const box = (p: Page) => p.getByRole("textbox", { name: /^Reply to/ });
const row = (p: Page, name: string) => p.locator(".list button", { hasText: name });
const address = (name: string) => `${name.toLowerCase().replace(/\W/g, "")}@example.com`;
async function having(page: Page, name = someone("Dana")) {
  const who = customer(someone("Priya")); await who.writes("Hello"); await who.taps("person"); await member(page, name); await row(page, who.name).click();
  await button(page, "Take over").click(); await expect(box(page)).toBeFocused(); return who;
}
const looks = (page: Page) => { const seen: number[] = []; page.on("request", (r) => { if (r.url().endsWith("/staff/api/inbox")) seen.push(Date.now()); }); return seen; };
/** One afternoon whose clock moves when told to. */
async function moving(page: Page, w: Afternoon, hash = "") { await page.clock.install(); await play(page, w, hash); }

test("a reply that arrived without an answer is not sent again after a reload", async ({ page }) => {
  const who = await having(page); await page.route("**/staff/api/reply", async (r) => { await r.fetch(); await r.abort(); }); await page.route("**/staff/api/inbox", (r) => r.abort());
  await box(page).fill("Only once"); await page.keyboard.press("Enter"); await expect(page.locator(".line")).toContainText("No connection."); await expect(box(page)).toHaveValue("Only once");
  await page.unrouteAll(); await page.reload(); await expect(page.locator(".talk").getByText("Only once")).toBeVisible(); await expect(box(page)).toHaveValue("");
  // And pressed again before the page had found it, it goes under the same id.
  const ids: string[] = []; await page.route("**/staff/api/reply", async (r) => { ids.push(r.request().postDataJSON().id); await r.abort(); });
  await box(page).fill("Twice pressed"); await page.keyboard.press("Enter"); await expect(page.locator(".chat .failed")).toContainText("Not sent."); await page.reload(); await expect(box(page)).toHaveValue("Twice pressed"); await box(page).press("Enter");
  await expect.poll(() => ids.length).toBe(2); expect(ids[0]).toBe(ids[1]); expect((await got(who)).filter((t) => t === "Only once").length).toBe(1);
});
test("a reply that arrived without an answer is not sent again after writing in another chat", async ({ page }) => {
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); let lost = true;
  await page.route("**/staff/api/reply", (r) => { const b = r.request().postDataJSON(); w.posts.push(["reply", b]); if (!lost) return r.fulfill({ json: { sent: true } }); w.talks[b.chat].messages.push({ who: "staff", by: "Dana", text: b.text, id: b.id, at: 1800044400 }); w.status = 0; return r.abort(); });
  await box(page).fill("Only once"); await page.keyboard.press("Enter"); await expect(page.locator(".chat .failed")).toContainText("Not sent."); lost = false;
  await row(page, "Ada").click(); await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible(); w.status = 200; await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.getByRole("textbox", { name: "Reply to Ada" })).toBeVisible(); await box(page).fill("For Ada"); await page.keyboard.press("Enter"); await expect(box(page)).toHaveValue("");
  await row(page, "Priya").click(); await expect(page.locator(".talk").getByText("Only once")).toBeVisible(); await expect(page.getByRole("textbox", { name: "Reply to Priya" })).toHaveValue("");
});
test("someone else signing in, in another tab, never sees or sends what this person typed", async ({ page }) => {
  const who = await having(page), mei = someone("Mei"); await box(page).fill("Dana's words");
  await signIn(page.context(), address(mei)); // as another tab would
  await box(page).press("Enter"); await expect(page.getByRole("textbox", { name: "Your name" })).toBeVisible(); await expect(page.getByText("Dana's words")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Your name" }).fill(mei); await button(page, "Save name").click(); await row(page, who.name).click(); await expect(box(page)).toHaveValue("");
  expect((await got(who)).join()).not.toContain("Dana's words");
});
test("the ready greeting is not offered again when only the look after it failed", async ({ page }) => {
  const w = afternoon(); taken(w); w.talks.priya.messages.pop(); await play(page, w, "#inbox/priya"); await expect(box(page)).toHaveValue("Hello, this is Dana. How can I help?");
  await page.route("**/staff/api/reply", async (r) => { w.status = 0; await r.fulfill({ json: { sent: true } }); });
  await box(page).press("Enter"); await expect(page.locator(".line")).toContainText("No connection."); await expect(box(page)).toHaveValue("");
});
test("how a reply went is said in its own chat only", async ({ page }) => {
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); let go = () => {}; const held = new Promise<void>((r) => { go = r; });
  await page.route("**/staff/api/reply", async (r) => { await held; await r.fulfill({ status: 500, json: { error: "It broke." } }); });
  await box(page).fill("Hello"); await page.keyboard.press("Enter"); await row(page, "Tess").click(); await expect(page.getByRole("heading", { name: "Tess" })).toBeVisible(); go();
  await expect(button(page, "Take over")).toBeEnabled(); await expect(page.locator(".chat .failed")).toHaveCount(0); await row(page, "Priya").click(); await expect(box(page)).toHaveValue("Hello");
});
test("the page keeps looking for news while the list of names has the keyboard", async ({ page }) => {
  const w = afternoon(); await moving(page, w, "#activity"); await page.locator("#who").focus(); const seen = looks(page);
  await page.clock.setFixedTime(new Date("2027-01-15T20:21:00Z")); await page.clock.runFor(21_000); await expect.poll(() => seen.length).toBeGreaterThan(0);
});
test("a reply WhatsApp never answered is given up after half a minute, and kept", async ({ page }) => {
  test.setTimeout(75_000);
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); await page.route("**/staff/api/reply", () => {}); // never answered
  await box(page).fill("Are you there?"); await page.keyboard.press("Enter"); await expect(page.locator(".chat .failed")).toContainText("Not sent.", { timeout: 40_000 }); await expect(box(page)).toHaveValue("Are you there?"); await expect(button(page, "Send")).toBeEnabled();
});
test("a broken link opens the list, and so does a link to a chat no longer kept", async ({ page }) => {
  await play(page, afternoon(), "#inbox/%"); await expect(row(page, "Priya")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${SALON}/staff?x#inbox/long-gone`); await expect(row(page, "Priya")).toBeVisible(); await expect(page.getByText("No chats yet")).toBeHidden();
});

// ---------------------------------------------------------------- what the second look at the page found

const LONG = "Yes, that works. Arjun is free at 4:30 pm too, so the two of you can sit side by side. Please come ten minutes early, and bring a picture of the style you want. If you would rather have the color done as well, tell me today.";
const left = (page: Page) => page.locator(".talk").evaluate((e) => Math.round(e.scrollHeight - e.scrollTop - e.clientHeight));
test("a reply box that grows never covers the last message, and leaves a chat scrolled back alone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const w = afternoon(); taken(w); w.talks.priya.messages.unshift(...Array.from({ length: 6 }, () => w.talks.priya.messages[0])); await play(page, w, "#inbox/priya");
  expect(await left(page)).toBeLessThanOrEqual(1); await box(page).fill(LONG); await expect.poll(() => left(page)).toBeLessThanOrEqual(1);
  await box(page).fill(""); await page.locator(".talk").evaluate((e) => { e.scrollTop = 0; }); await page.waitForTimeout(100); await box(page).fill(LONG); await page.waitForTimeout(100); expect(await page.locator(".talk").evaluate((e) => e.scrollTop)).toBe(0);
});
test("\"Try again\" goes once the same words were sent again, and the keyboard is back in the reply box", async ({ page }) => {
  const w = afternoon(); taken(w); const last = w.talks.priya.messages.at(-1); last.undelivered = "failed"; await play(page, w, "#inbox/priya");
  await page.route("**/staff/api/reply", (r) => { w.talks.priya.messages.push({ ...last, undelivered: undefined, id: r.request().postDataJSON().id }); return r.fulfill({ json: { sent: true } }); });
  await button(page, "Try again").focus(); await page.keyboard.press("Enter"); await expect(page.locator(".talk .pair.st")).toHaveCount(2);
  await expect(button(page, "Try again")).toHaveCount(0); await expect(page.locator(".talk .failed")).toHaveCount(1); await expect(box(page)).toBeFocused();
});
test("canceling says so when nobody will be told, and its two answers have one width", async ({ page }) => {
  await play(page, afternoon(), "#diary"); await page.locator(".dia").getByRole("button", { name: /^Kit/ }).click(); await button(page, "Cancel appointment").click();
  await expect(page.locator(".panel")).toContainText("Cancel this appointment? Kit won't be told. Call or write to them.");
  const [a, b] = await Promise.all(["Yes, cancel", "Keep it"].map(async (n) => (await button(page, n).boundingBox())!.width)); expect(Math.abs(a! - b!)).toBeLessThanOrEqual(1);
});
test("a late request stands right over the messages it is about", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height }); await play(page, afternoon(), "#inbox/omar");
    await expect.poll(() => page.evaluate(() => { const at = (q: string) => document.querySelector(q)?.getBoundingClientRect(), card = at(".chat .req"), first = at(".talk .pair"); return card?.height && first?.height ? first.top - card.bottom : 999; })).toBeLessThanOrEqual(24);
  }
});
test("numbers that differ after translating are named, whichever digits the translation uses", async ({ page }) => {
  const w = afternoon(); taken(w); w.answers.reply = { sent: false, warning: "numbers", translated: "क्या मैं आप दोनों को ५ बजे बुक कर दूँ?" }; await play(page, w, "#inbox/priya");
  await box(page).fill("Shall I book you both at 4?"); await page.keyboard.press("Enter"); await expect(page.locator(".req")).toContainText("You wrote 4. The translation says 5."); await expect(box(page)).toBeFocused();
});
test.describe("on a phone's own keyboard", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("Enter starts a line, and the arrow sends", async ({ page }) => {
    const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); await box(page).fill("One"); await box(page).press("Enter"); await page.keyboard.type("two"); await expect(box(page)).toHaveValue("One\ntwo");
    expect(w.posts.filter(([p]) => p === "reply")).toEqual([]); await button(page, "Send").tap(); await expect.poll(() => w.posts.filter(([p]) => p === "reply").map(([, b]) => b.text)).toEqual(["One\ntwo"]);
  });
});
