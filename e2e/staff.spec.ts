// The salon's own staff page at work (SPEC 4.11): the real app behind a stand-in for the sign-in, customers on a stand-in for WhatsApp.
import { expect, test, type Page } from "@playwright/test";
import { afternoon, customer, got, member, NOW, play, SALON, signIn, someone, taken } from "./salon.ts";

const button = (p: Page, name: string | RegExp) => p.getByRole("button", { name }).filter({ visible: true }).first();
const box = (p: Page) => p.getByRole("textbox", { name: /^Reply to/ });
const row = (p: Page, name: string) => p.locator(".list button", { hasText: name });
const talk = (p: Page) => p.locator(".talk");
const NEWS = { timeout: 15_000 }; // the page looks every 10 seconds
/** A customer who asked for a person, and a signed-in member of staff who has their chat open. */
async function asked(page: Page, name: string) {
  const who = customer(someone("Priya"));
  await who.writes("Hello"); await who.taps("person");
  const errors = await member(page, name);
  await row(page, who.name).click();
  return { who, errors };
}
const takeOver = async (p: Page) => { await button(p, "Take over").click(); await expect(box(p)).toBeFocused(); };

test("from a customer's call for a person to a named reply on their phone, and back to the assistant", async ({ page }) => {
  const dana = someone("Dana"), errors = await member(page, dana), who = customer(someone("Priya"));
  await who.writes("Hello"); await who.taps("person");
  await expect(row(page, who.name)).toContainText("Asked for a person", NEWS); // it comes by itself
  await expect(page).toHaveTitle(/^\(\d+\) Osterlea Hair & Beauty, staff$/);
  await row(page, who.name).click();
  await takeOver(page);
  await expect(box(page)).toHaveValue(`Hello, this is ${dana}. How can I help?`);
  await page.keyboard.type(" Hi"); await expect(box(page)).toHaveValue(`Hello, this is ${dana}. How can I help? Hi`); // what is typed goes after the greeting, not before it
  await box(page).fill(`Hello, this is ${dana}. How can I help?`);
  await page.keyboard.press("Enter");
  await expect(talk(page).getByText(`${dana}: Hello, this is ${dana}.`, { exact: false })).toBeVisible();
  await expect(box(page)).toHaveValue("");
  expect((await got(who)).at(-1)).toBe(`Hello, this is ${dana}. How can I help?`);
  await expect(row(page, who.name)).toContainText("You have it");
  await who.writes("Do you do <b>beards</b>?", true);
  await expect(talk(page).getByText("Do you do <b>beards</b>?", { exact: false })).toBeVisible(NEWS); // as typed, never as markup
  await button(page, "Return to assistant").click();
  await expect(page.locator(".talkhead")).toContainText("With the assistant");
  await button(page, "Activity").click();
  await expect(page.locator(".acts li", { hasText: dana }).filter({ hasText: "Took over the chat" })).toBeVisible();
  expect(errors).toEqual([]);
});

const closes = (p: Page) => p.getByRole("button", { name: "Close", exact: true });
const question = (p: Page) => p.getByRole("group", { name: /^Close this chat\?/ });
test("closing a chat asks first, and only Yes tells the customer", async ({ page }) => {
  const { who, errors } = await asked(page, someone("Dana")); await takeOver(page);
  const before = await got(who);
  await closes(page).click();
  await expect(question(page)).toContainText(`Close this chat? ${who.name} is told at once.`); await expect(button(page, "Keep it open")).toBeFocused();
  await button(page, "Keep it open").click(); await expect(closes(page)).toBeFocused(); await expect(question(page)).toHaveCount(0);
  await closes(page).dblclick(); await expect(button(page, "Keep it open")).toBeVisible(); // a double-click answers nothing
  await page.waitForTimeout(600); expect(await got(who)).toEqual(before); await expect(page.locator(".talkhead")).toContainText("You have this chat");
  await button(page, "Yes, close").click();
  await expect(page.getByText("This chat is closed.", { exact: false })).toBeVisible(); await expect(page.getByRole("heading", { name: who.name })).toBeFocused();
  expect((await got(who)).slice(before.length)).toEqual(["Our staff closed this chat. Write again any time."]);
  expect(errors).toEqual([]);
});
test("the question before closing says when the customer won't be told", async ({ page }) => {
  const w = afternoon(); taken(w); w.talks.priya.heard = w.chats[1].lastAt - 86_400; await play(page, w, "#inbox/priya");
  await closes(page).click(); await expect(question(page)).toContainText("Close this chat? Priya won't be told: their last message is more than 24 hours old.");
});
test("the question before closing goes away with another chat, a reply, or a chat a colleague handed back", async ({ page }) => {
  await page.clock.install(); const w = afternoon(); taken(w); await play(page, w, "#inbox/priya");
  await closes(page).click(); await row(page, "Ada").click(); await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible(); await expect(question(page)).toHaveCount(0);
  await row(page, "Priya").click(); await expect(box(page)).toBeVisible(); await expect(question(page)).toHaveCount(0);
  await closes(page).click(); await box(page).fill("One more thing"); await page.keyboard.press("Enter"); await expect.poll(() => w.posts.filter(([p]) => p === "reply").length).toBe(1); await expect(question(page)).toHaveCount(0);
  await page.waitForTimeout(600); /* not a double-click */ await closes(page).click(); await expect(question(page)).toBeVisible();
  w.chats[1].status = "assistant"; w.mark = "2.0"; await page.clock.runFor(10_500); await expect(button(page, "Take over")).toBeVisible();
  w.chats[1].status = "staff"; w.mark = "3.0"; await page.clock.runFor(10_500); await expect(closes(page)).toBeVisible(); await expect(question(page)).toHaveCount(0);
  expect(w.posts.filter(([p]) => p === "close")).toEqual([]);
});
test("the question before closing never moves to another customer's chat", async ({ page }) => {
  await page.clock.install(); const w = afternoon(); taken(w); w.requests = []; await play(page, w, "#inbox/priya");
  await closes(page).click(); await expect(question(page)).toBeVisible();
  // Priya's data is deleted: her chat is gone, and the page opens the next one, which staff have too.
  w.chats = w.chats.filter((c) => c.id === "ada"); w.mark = "2.0"; await page.clock.runFor(10_500);
  await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible(); await expect(closes(page)).toBeVisible(); await expect(question(page)).toHaveCount(0);
});
/** The page looks for news now, not in ten seconds. */
const look = async (p: Page) => { const read = p.waitForResponse("**/staff/api/inbox"); await p.evaluate(() => dispatchEvent(new Event("online"))); await read; await p.waitForTimeout(200); };
/** The mouse goes down on a button, news comes while it is down (the page waits with its redraw), and it goes up. */
async function pressedAsNewsComes(p: Page, name: string, news: () => void) {
  const at = (await p.getByRole("button", { name, exact: true }).boundingBox())!;
  await p.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await p.mouse.down(); news(); await look(p); await p.mouse.up(); await p.waitForTimeout(300);
}
for (const [name, words] of [["Yes, close", ""], ["Return to assistant", ""], ["Send", "Only for Priya"]] as const)
  test(`"${name}" held down while its chat disappears does nothing to the next customer`, async ({ page }) => {
    const w = afternoon(); taken(w); w.requests = []; await play(page, w, "#inbox/priya");
    if (words) await box(page).fill(words); else if (name === "Yes, close") await closes(page).click();
    await page.waitForTimeout(600);
    await pressedAsNewsComes(page, name, () => { w.chats = w.chats.filter((c) => c.id === "ada"); w.mark = "2.0"; });
    await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
    expect(w.posts.filter(([p]) => p !== "seen")).toEqual([]);
  });
test("Yes, held down while a colleague hands the chat back, closes nothing", async ({ page }) => {
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); await closes(page).click(); await page.waitForTimeout(600);
  await pressedAsNewsComes(page, "Yes, close", () => { w.chats[1].status = "assistant"; w.mark = "2.0"; });
  await expect(button(page, "Take over")).toBeVisible(); expect(w.posts.filter(([p]) => p === "close")).toEqual([]);
});
test("the question before closing follows the clock: who is told changes at 24 hours", async ({ page }) => {
  const w = afternoon(), group = question(page); taken(w); w.talks.priya.heard = NOW.getTime() / 1000 - 86_395; await play(page, w, "#inbox/priya");
  await closes(page).click(); await expect(group).toContainText("Priya is told at once.");
  // The page was left open: the line changes by itself, and the keyboard stays.
  await page.clock.setFixedTime(new Date(NOW.getTime() + 10_000)); await look(page); await expect(group).toContainText("Priya won't be told"); await expect(button(page, "Keep it open")).toBeFocused();
  // Pressed before the line had changed: the new words are shown first, and nothing is closed.
  await page.clock.setFixedTime(NOW); await look(page); await expect(group).toContainText("Priya is told at once."); await page.clock.setFixedTime(new Date(NOW.getTime() + 10_000));
  await button(page, "Yes, close").click(); await expect(group).toContainText("Priya won't be told"); await expect(button(page, "Keep it open")).toBeFocused(); expect(w.posts.filter(([p]) => p === "close")).toEqual([]);
  await page.waitForTimeout(600); await button(page, "Yes, close").click(); await expect.poll(() => w.posts.filter(([p]) => p === "close")).toEqual([["close", { chat: "priya" }]]);
});
test("while a chat is being closed neither answer can be pressed, and a lost connection says so", async ({ page }) => {
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); let go = () => {}; const held = new Promise<void>((r) => { go = r; });
  await page.route("**/staff/api/close", async (r) => { await held; await r.abort(); });
  await closes(page).click(); await page.waitForTimeout(600); await button(page, "Yes, close").click();
  await expect(button(page, "Yes, close")).toBeDisabled(); await expect(button(page, "Keep it open")).toBeDisabled(); go();
  await expect(page.locator(".chat .failed")).toContainText("No answer came back."); await expect(question(page)).toHaveCount(0); await expect(closes(page)).toBeEnabled();
});
test("signed out with the question open: it can't be answered, and the keyboard is not lost", async ({ page }) => {
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); await closes(page).click(); await expect(button(page, "Keep it open")).toBeFocused();
  w.status = 401; await look(page); await expect(page.getByRole("heading", { name: "You're signed out" })).toBeVisible();
  await expect(button(page, "Yes, close")).toBeDisabled(); await expect(button(page, "Keep it open")).toBeDisabled(); await expect(page.getByRole("heading", { name: "Priya" })).toBeFocused();
});
test("on a phone, going back to the chats drops the question before closing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const w = afternoon(); taken(w); await play(page, w, "#inbox/priya");
  await closes(page).click(); await expect(question(page)).toBeVisible(); await button(page, "Back to the chats").click();
  await row(page, "Priya").click(); await expect(closes(page)).toBeVisible(); await expect(question(page)).toHaveCount(0);
});
test("a close that was refused says why, and asks again the next time", async ({ page }) => {
  const w = afternoon(); taken(w); await play(page, w, "#inbox/priya"); w.answers.close = { status: 409, json: { error: "This chat has already moved on. Reload to see it." } };
  await closes(page).click(); await button(page, "Yes, close").click();
  await expect(page.locator(".chat .failed")).toContainText("This chat has already moved on."); await expect(question(page)).toHaveCount(0); await expect(closes(page)).toBeVisible();
});

test("a colleague sees who has a chat, and can still write in it", async ({ page, browser }) => {
  const dana = someone("Dana"), mei = someone("Mei"), { who } = await asked(page, dana);
  const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await member(other, mei); await row(other, who.name).click();
  await expect(button(other, "Take over")).toBeVisible();
  await takeOver(page);
  // Too late: the press says who was first, and the page then shows how things stand.
  await button(other, "Take over").click();
  await expect(other.locator(".chat").getByText(`${dana} already has this chat.`)).toBeVisible();
  await expect(other.locator(".talkhead")).toContainText(`${dana} has this chat`);
  await expect(other.getByText(`${dana} is answering. You can write too.`)).toBeVisible();
  await box(other).fill("Mei here, one more thing."); await other.keyboard.press("Enter");
  await expect(talk(page).getByText(`${mei}: Mei here, one more thing.`)).toBeVisible(NEWS);
  // No two the same name; a changed one stays with the chat.
  await button(other, mei).click(); await other.getByRole("textbox", { name: "Your name" }).fill(dana.toUpperCase()); await button(other, "Save name").click();
  await expect(other.getByRole("alert")).toContainText("That name is taken.");
  await button(other, "Cancel").click(); await expect(button(other, mei)).toBeFocused();
  await button(page, dana).click(); await page.getByRole("textbox", { name: "Your name" }).fill(`${dana} K`); await button(page, "Save name").click();
  await expect(page.locator(".talkhead")).toContainText("You have this chat");
  await expect(other.locator(".talkhead")).toContainText(`${dana} K has this chat`, NEWS);
  await other.context().close();
});

test("a reply that got no answer is never lost and never sent twice", async ({ page }) => {
  const { who } = await asked(page, someone("Dana")); await takeOver(page);
  const count = async (text: string) => (await got(who)).filter((t) => t === text).length;
  // It never left: it stays in the box, and the same press sends it.
  await page.route("**/staff/api/reply", (r) => r.abort());
  await box(page).fill("One"); await page.keyboard.press("Enter");
  await expect(page.locator(".chat .failed")).toContainText("Not sent."); await expect(box(page)).toHaveValue("One"); expect(await count("One")).toBe(0);
  await page.unroute("**/staff/api/reply"); await button(page, "Send").click();
  await expect(box(page)).toHaveValue(""); expect(await count("One")).toBe(1);
  // It arrived and only the answer was lost: the page finds it.
  await page.route("**/staff/api/reply", async (r) => { await r.fetch(); await r.abort(); });
  await box(page).fill("Two"); await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue(""); await expect(page.locator(".chat .failed")).toHaveCount(0); expect(await count("Two")).toBe(1);
  // The same, and the connection stays away: pressed again later, it still arrives once.
  await page.route("**/staff/api/inbox", (r) => r.abort());
  await box(page).fill("Three"); await page.keyboard.press("Enter");
  await expect(page.locator(".line")).toContainText("No connection."); await expect(box(page)).toHaveValue("Three");
  await page.unrouteAll(); await page.waitForTimeout(600); /* the first Send was a moment ago, and a second press within half a second counts as a double-click */ await button(page, "Send").click();
  await expect(box(page)).toHaveValue(""); await expect(page.locator(".line")).toHaveCount(0); expect(await count("Three")).toBe(1);
});

test("signed out: what was typed is there after signing in again, and gone after signing out", async ({ page }) => {
  const name = someone("Dana"), { who } = await asked(page, name); await takeOver(page);
  await box(page).fill("Shall I book both for you?");
  await page.context().clearCookies(); await button(page, "Send").click();
  await expect(page.getByRole("heading", { name: "You're signed out" })).toBeVisible(); await expect(button(page, "Send")).toBeDisabled(); await expect(box(page)).toHaveValue("Shall I book both for you?");
  await button(page, "Sign in again").click();
  await page.getByRole("textbox", { name: "Email" }).fill(`${name.toLowerCase().replace(/\W/g, "")}@example.com`); await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: who.name })).toBeVisible(); await expect(box(page)).toHaveValue("Shall I book both for you?"); // the same chat, too
  await button(page, "Sign out").click(); await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});
test("what one person typed is not shown to the next one in the same tab", async ({ page }) => {
  const { who } = await asked(page, someone("Dana")); await takeOver(page); await box(page).fill("Only for Dana's eyes");
  const mei = someone("Mei"); await signIn(page.context(), `${mei.toLowerCase().replace(/\W/g, "")}@example.com`); await page.goto(`${SALON}/staff`);
  await page.getByRole("textbox", { name: "Your name" }).fill(mei); await button(page, "Save name").click(); await row(page, who.name).click();
  await expect(box(page)).toHaveValue("");
});

test("each chat keeps its own half-typed reply", async ({ page }) => {
  const { who } = await asked(page, someone("Dana")), other = customer(someone("Omar")); await other.writes("Hello"); await other.taps("person");
  await takeOver(page); await box(page).fill("For Priya");
  await expect(row(page, other.name)).toBeVisible(NEWS); await expect(box(page)).toHaveValue("For Priya");
  await row(page, other.name).click(); await expect(page.getByRole("heading", { name: other.name })).toBeVisible(); await takeOver(page); await box(page).fill("For Omar");
  await row(page, who.name).click(); await expect(box(page)).toHaveValue("For Priya");
});

test("an appointment opens from the chat, moves and is canceled in the diary", async ({ page }) => {
  const who = customer(someone("Priya")); await who.writes("Hello");
  const time = (await who.taps("book|haircut")).find((b) => b.id.startsWith("time|"))!, yes = (await who.taps(time.id)).find((b) => b.id.startsWith("confirm|"))!; await who.taps(yes.id);
  await member(page, someone("Dana")); await row(page, who.name).click();
  await page.locator(".about button").click();
  const mine = page.locator(".dia .ap", { hasText: who.name }); await expect(mine).toContainText("new"); await expect(mine).toHaveAttribute("aria-expanded", "true");
  await button(page, "Move").click(); await expect(page.locator(".panel button.blk").first()).toBeFocused(); await page.locator(".panel button.blk").first().click();
  await expect(page.locator(".dia .saved")).toHaveText(`Moved. ${who.name} will be told in the chat.`);
  await expect(talk(page).getByText(/moved/i).first()).toBeVisible();
  await page.locator(".about button").click(); await expect(page.locator(".panel")).toBeFocused(); await button(page, "Cancel appointment").click();
  await expect(page.locator(".panel")).toContainText(`Cancel this appointment? ${who.name} will be told in the chat.`); await button(page, "Keep it").click(); await expect(button(page, "Cancel appointment")).toBeFocused(); await expect(mine).toHaveCount(1);
  await button(page, "Cancel appointment").dblclick(); await expect(button(page, "Keep it")).toBeVisible(); await expect(mine).toHaveCount(1); // a double-click answers nothing
  await button(page, "Yes, cancel").click();
  await expect(page.locator(".dia .saved")).toHaveText(`Canceled. ${who.name} will be told in the chat.`); await expect(mine).toHaveCount(0);
  await button(page, "Send reminders due").click(); await expect(page.locator(".dia .saved")).toHaveText(/reminder/);
});

test("by keyboard: the day's arrows and the reply box keep their place, and a reply may have two lines", async ({ page }) => {
  const { who } = await asked(page, someone("Dana")); await takeOver(page);
  await box(page).fill("First line"); await page.keyboard.press("Shift+Enter"); await page.keyboard.type("second line"); await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue(""); expect((await got(who)).at(-1)).toBe("First line\nsecond line");
  for (const name of ["Day after", "Day before"]) { const day = await page.locator(".dia h2").textContent(); await button(page, name).focus(); await page.keyboard.press("Enter"); await expect(page.locator(".dia h2")).not.toHaveText(day!); await expect(button(page, name)).toBeFocused(); }
  await button(page, "Send reminders due").focus(); await page.keyboard.press("Enter"); await expect(page.locator(".dia .saved")).toBeVisible(); await expect(button(page, "Send reminders due")).toBeFocused();
});
test("a reply WhatsApp refused can be tried again, and a preview says whose words it shows", async ({ page }) => {
  const w = afternoon(); taken(w); w.talks.priya.messages.at(-1).undelivered = "failed"; w.chats[3].last = { out: { kind: "say", key: "wait" } }; await play(page, w, "#inbox/priya");
  await expect(row(page, "Tess")).toContainText("Assistant: I've asked our staff."); await expect(row(page, "Mateo")).not.toContainText("Assistant:");
  await button(page, "Try again").click();
  await expect.poll(() => w.posts.filter(([p]) => p === "reply").map(([, b]) => b.text)).toEqual(["Hello, this is Dana. Yes, Arjun is free at 4:30 pm too, so we can book you both."]);
});

test("on a phone: the list, one chat, back to the same place, and the menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const w = afternoon(); taken(w); await play(page, w);
  await expect(page.locator(".list")).toBeVisible(); await expect(page.locator(".chat")).toBeHidden(); await expect(page.locator(".dia")).toBeHidden();
  expect(w.posts).toEqual([]); // nothing counts as read before it was opened
  await row(page, "Ada").click(); await expect(page.getByRole("heading", { name: "Ada" })).toBeFocused(); await expect(page.locator(".list")).toBeHidden();
  await expect.poll(() => w.posts).toContainEqual(["seen", { chat: "ada" }]);
  await button(page, "Back to the chats").click(); await expect(row(page, "Ada")).toBeFocused();
  await page.goBack(); await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
  await button(page, /^Full color, today/).click(); await expect(page.locator(".panel")).toBeInViewport(); await expect(page.locator(".panel")).toContainText("Ada");
  await page.locator(".me summary").click(); await expect(button(page, "Sign out")).toBeVisible(); await page.keyboard.press("Escape"); await expect(button(page, "Sign out")).toHaveCount(0);
});

test("a late request: one press approves it, a double press answers nothing else", async ({ page }) => {
  const w = afternoon(); await play(page, w, "#inbox/omar");
  await expect(page.locator(".req")).toContainText("Omar asks to cancel: Haircut with Dana, Sat, Jan 16, 1:00 pm. That is less than 24 hours away.");
  await button(page, "Approve").dblclick();
  await expect(page.locator(".chat .saved")).toContainText("Approved. The diary is changed.");
  expect(w.posts.filter(([p]) => p === "answer")).toEqual([["answer", { change: "c1", agree: true }]]);
});
test("reads only the inbox while nothing changes, and says when the connection is gone and back", async ({ page }) => {
  await page.clock.install(); const w = afternoon(), seen: string[] = []; page.on("request", (r) => { if (r.url().includes("/staff/api/")) seen.push(new URL(r.url()).pathname.split("/api/")[1]!); });
  await play(page, w, "#inbox/priya"); await expect(talk(page)).toBeVisible(); await expect.poll(() => w.posts.length).toBe(1);
  await page.clock.runFor(10_500); await expect.poll(() => seen.at(-1)).toBe("inbox"); await page.waitForTimeout(200); seen.length = 0;
  await page.clock.runFor(30_000); await expect.poll(() => seen).toEqual(["inbox", "inbox", "inbox"]);
  w.mark = "2.0"; await page.clock.runFor(10_000); await expect.poll(() => new Set(seen)).toEqual(new Set(["inbox", "chat", "diary"]));
  w.status = 0; await page.clock.runFor(10_000); await expect(page.locator(".line")).toContainText("No connection. This is how things stood at 2:2"); await expect(talk(page)).toBeVisible();
  w.status = 200; await page.clock.runFor(10_000); await expect(page.locator(".line")).toHaveCount(0);
});
