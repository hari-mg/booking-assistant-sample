// What the UI review of 2026-12-23 found, one test for each kind of fault (research/2026-12-23-ui-review.md).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { bookOne, chat, demo, staff, toCard, view } from "./helpers.ts";

const SIZES = [[1440, 790], [1280, 720], [390, 664]] as const;
/** Where it is on the page. Read again when a redraw took the element away in between. */
const box = async (l: Locator) => {
  let b = { x: 0, y: 0, width: 0, height: 0 };
  await expect.poll(async () => (b = await l.evaluate((e) => { const { x, y, width, height } = e.getBoundingClientRect(); return { x, y, width, height }; })).height).toBeGreaterThan(0);
  return b;
};
const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
async function at(page: Page, [width, height]: readonly [number, number]) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await demo(page);
}

for (const size of SIZES) test.describe(`${size.join(" by ")}`, () => {
  test("More times opens at its days, four in one row", async ({ page }) => {
    await at(page, size);
    await chat(page).getByRole("button", { name: "Book a haircut" }).click();
    await chat(page).getByRole("button", { name: "More times" }).click();
    const days = chat(page).locator(".days button");
    await expect(days).toHaveCount(4);
    // Read in one go: the screen may redraw between two looks.
    const [log, ...rows] = await page.evaluate(() => [".win .log", ".win .days button"].flatMap((sel) => [...document.querySelectorAll(sel)]).map((e) => { const b = e.getBoundingClientRect(); return { y: b.y, height: b.height }; })) as { y: number; height: number }[];
    expect(new Set(rows.map((r) => Math.round(r.y))).size).toBe(1);
    expect(rows[0]!.y).toBeGreaterThanOrEqual(log!.y);
    expect(rows[0]!.y + rows[0]!.height).toBeLessThanOrEqual(log!.y + log!.height);
  });
  test("staff see the newest message and what they can press, however long the chat", async ({ page }) => {
    await at(page, size);
    for (let i = 0; i < 6; i++) { await chat(page).getByRole("textbox").fill(`Hello ${i}`); await chat(page).getByRole("textbox").press("Enter"); await expect(chat(page).locator("p.me")).toHaveCount(i + 1); await expect(chat(page).getByRole("button", { name: "Send" })).toBeEnabled(); }
    await expect(chat(page).locator(".plain", { hasText: "Talk to a person" })).toHaveCount(1); // offered once, not after every message
    await chat(page).locator(".person").click();
    await view(page, "Inbox");
    const nina = staff(page).locator(".chats button", { hasText: "Nina" });
    await nina.click();
    await expect(staff(page).locator(".pair").last()).toBeInViewport({ ratio: 1 });
    await expect(staff(page).getByRole("button", { name: "Take over" })).toBeInViewport({ ratio: 1 });
    await staff(page).getByRole("button", { name: "Take over" }).click();
    // The message about it appears once the reply box is there, and covers nothing staff press next.
    const note = page.locator("#told.note");
    await expect(note).toBeVisible();
    // Read in one go: the message goes away by itself, and the screen may redraw between two looks.
    const seen = await page.evaluate(() => {
      const of = (e: Element | Range) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
      const title = document.createRange();
      title.selectNodeContents(document.querySelector(".staff .date")!);
      return { note: of(document.querySelector("#told.note")!), title: of(title), controls: [...document.querySelectorAll(".answer button, .answer .say, .chats button")].map(of), tall: innerHeight, right: document.querySelector(".staff .bar")!.getBoundingClientRect().right };
    });
    expect(seen.controls.length).toBeGreaterThanOrEqual(6);
    for (const b of seen.controls) { expect(apart(seen.note, b)).toBe(true); expect(b.y + b.height).toBeLessThanOrEqual(seen.tall); }
    if (size[0] > 1240) expect(Math.abs(seen.note.x + seen.note.width - seen.right)).toBeLessThanOrEqual(1); // its right edge is the buttons' right edge
    if (size[0] > 900) expect(apart(seen.note, seen.title)).toBe(true); // the heading stays readable beside it where there is room
  });
  test("the page is no taller than the window", async ({ page }) => {
    await at(page, size);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  });
});

test("on a phone the chat is still at its end after a look at the staff side", async ({ page }) => {
  await at(page, [390, 664]);
  await toCard(page);
  const log = chat(page).getByRole("log"), left = () => log.evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop);
  expect(await left()).toBeLessThan(8);
  await view(page, "Diary");
  await page.getByRole("group", { name: "Whose side" }).getByRole("button", { name: "Customer" }).click();
  await expect(log).toBeVisible();
  expect(await left()).toBeLessThan(8);
});

test("every button and list answers the mouse, in both themes", async ({ page }) => {
  await at(page, [1440, 900]);
  await bookOne(page);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const all = page.locator("#app button:enabled:visible, #app select:visible, #app a:visible"), dull: string[] = [];
    const look = (e: Element) => { const s = getComputedStyle(e); return [s.backgroundColor, s.opacity, s.outlineStyle, s.outlineWidth, s.textDecorationThickness].join(); };
    for (let i = 0; i < await all.count(); i++) {
      const e = all.nth(i);
      if (await e.evaluate((b) => b.matches("[aria-pressed=true],[aria-current]"))) continue; // where you already are
      await page.mouse.move(0, 0);
      const before = await e.evaluate(look);
      await e.hover();
      if (await e.evaluate(look) === before) dull.push((await e.getAttribute("aria-label")) ?? (await e.innerText()).slice(0, 20));
    }
    expect([colorScheme, dull]).toEqual([colorScheme, []]);
  }
});

test("left edges line up, and headings don't jump between staff screens", async ({ page }) => {
  for (const size of [[1440, 900], [1024, 768], [768, 1024], [390, 844]] as const) {
    await at(page, size);
    const x = (sel: string) => page.evaluate((sel) => { const e = document.querySelector(sel)!; return Math.round(e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft)); }, sel);
    const y: number[] = [], lefts: number[] = [];
    for (const [name, mark] of [["Diary", ".hint"], ["Inbox", ".date"], ["Activity", ".when h3"]] as const) {
      await view(page, name);
      await expect(staff(page).locator(mark).first()).toBeVisible();
      lefts.push(await x(`.staff ${mark}`));
      await expect(staff(page).locator("h3").first()).toBeVisible();
      y.push(await page.evaluate(() => { const e = document.querySelector(".staff h3")!; const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return Math.round(b.top + b.height / 2); }));
    }
    expect(new Set(lefts).size, `${size}: ${lefts}`).toBe(1);
    expect(Math.max(...y) - Math.min(...y), `${size}: ${y}`).toBeLessThanOrEqual(1);
    if (size[0] < 900) expect(lefts[0]).toBe(await x(".sides")); // found and measured in one go: a redraw in between leaves nothing to measure
  }
});

test("the ring on a message box goes round the whole box", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("textbox").focus();
  await expect(page.locator(".win .say")).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".win .say input")).toHaveCSS("outline-style", "none");
});

test("two free times that overlap are drawn one after the other", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await chat(page).getByRole("button", { name: "More times" }).click();
  await expect(staff(page).locator(".free").nth(3)).toBeVisible();
  const over = await staff(page).locator(".col").evaluateAll((cols) => cols.flatMap((c) => { const r = [...c.querySelectorAll(".free")].map((e) => e.getBoundingClientRect()).sort((a, b) => a.top - b.top); return r.filter((x, i) => i && x.top < r[i - 1]!.bottom - 1); }).length);
  expect(over).toBe(0);
});

test("a title keeps its distance from the buttons beside it, at every width", async ({ page }) => {
  await at(page, [1440, 900]);
  for (let width = 902; width <= 1440; width += 26) {
    await page.setViewportSize({ width, height: 800 });
    const near = await page.evaluate(() => [...document.querySelectorAll(".bar, .strip")].flatMap((bar) => {
      const h = bar.querySelector("h1, h2")!, r = document.createRange();
      r.selectNodeContents(h);
      const t = r.getBoundingClientRect();
      return [...bar.children].filter((e) => e !== h).map((e) => e.getBoundingClientRect()).filter((b) => b.top < t.bottom && b.bottom > t.top && b.left > t.left).map((b) => Math.round(b.left - t.right));
    }).filter((gap) => gap < 14));
    expect([width, near]).toEqual([width, []]);
    // The bar keeps its height, its title is one line, and the link looks like the page names beside it.
    await expect.poll(() => page.evaluate(() => {
      const h = document.querySelector(".strip h1")!, looks = (e: Element) => { const s = getComputedStyle(e); const r = document.createRange(); r.selectNodeContents(e); return [s.fontSize, s.fontWeight, s.color, s.paddingLeft, Math.round(r.getBoundingClientRect().top * 2)].join(); };
      return [Math.round(document.querySelector(".strip")!.getBoundingClientRect().height), h.getBoundingClientRect().height < 30, looks(document.querySelector(".menu a")!) === looks(document.querySelector(".menu button:not([aria-current])")!)];
    }), `top line at ${width}`).toEqual([52, true, true]);
  }
});

test("on the test report no two columns read as one, at every width", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page), wrong = [];
  // The browser's text size too: 24 and 32 are one and a half times and double.
  for (const [text, widths] of [[16, [320, 360, 390, 768, 902, 1024, 1100, 1240, 1280, 1440, 1920]], [24, [320, 360, 390, 1024]], [32, [360, 390, 430, 1024]]] as const) for (const width of widths) {
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: text } });
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#report");
    await page.reload();
    await expect(page.locator(".body table")).toHaveCount(2);
    // The words themselves, not their boxes: two words can touch while their boxes only meet.
    const seen = await page.evaluate(() => {
      const words = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
      const rows = [...document.querySelectorAll(".body table tr")];
      return {
        rows: rows.length,
        tight: rows.flatMap((row) => [...row.children].slice(1).map((c) => ({ words: c.textContent, gap: Math.round(words(c).left - words(c.previousElementSibling!).right) }))).filter((c) => c.gap < 16),
        broken: [...document.querySelectorAll(".body td")].filter((c) => words(c).height > 1.9 * parseFloat(getComputedStyle(c).fontSize)).length, // a score stays on one line
        off: [...document.querySelectorAll(".body table")].filter((t) => { const s = getComputedStyle(t.parentElement!); return t.getBoundingClientRect().width > t.parentElement!.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1; }).length,
      };
    });
    expect(seen.rows).toBeGreaterThan(8);
    if (seen.tight.length || seen.broken || seen.off) wrong.push({ text, width, ...seen });
  }
  expect(wrong).toEqual([]);
});

test("the diary keeps its place when the line above it changes", async ({ page }) => {
  await at(page, [1440, 900]);
  const top = async () => (await box(staff(page).locator(".day"))).y;
  const before = await top();
  await toCard(page);
  await expect(staff(page).getByRole("button", { name: "Let another customer take this time" })).toBeVisible();
  expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});
test("the opening hours stay on one line at every width", async ({ page }) => {
  await demo(page);
  for (const width of [1250, 1280, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    expect([width, await page.locator(".hours").evaluate((p) => { const t = document.createTreeWalker(p, 4), r = document.createRange(), tops = new Set<number>(); let seen = ""; for (let n = t.nextNode(); n; n = t.nextNode()) for (let i = 0; i < n.textContent!.length; i++) { seen += n.textContent![i]; if (seen.length <= "Open Tuesday to Sunday, ".length || !/\S/.test(n.textContent![i]!)) continue; r.setStart(n, i); r.setEnd(n, i + 1); tops.add(Math.round(r.getBoundingClientRect().top)); } return tops.size; })]).toEqual([width, 1]);
  }
});

// What the recheck of the review's fixes found.
const noteOver = (page: Page) => page.evaluate(() => {
  const n = document.querySelector("#told.note")!.getBoundingClientRect();
  return [...document.querySelectorAll(".staff button, .staff input")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && n.left < b.right && n.right > b.left && n.top < b.bottom && n.bottom > b.top; }).map((e) => e.getAttribute("aria-label") ?? e.textContent);
});
for (const size of [[1440, 900], [1280, 800], [1024, 768], [390, 844]] as const) test(`the pop-up covers no button on the diary, ${size.join(" by ")}`, async ({ page }) => {
  await at(page, size);
  await toCard(page);
  await view(page, "Diary");
  await expect(staff(page).getByRole("button", { name: "Let another customer take this time" })).toBeVisible();
  await staff(page).getByRole("button", { name: "Send reminders now" }).click();
  await expect(page.locator("#told.note")).toBeVisible();
  expect(await noteOver(page)).toEqual([]);
  await at(page, size);
  await bookOne(page);
  await view(page, "Diary");
  await staff(page).locator("button.ap.mine").click();
  await staff(page).getByRole("button", { name: "Send reminders now" }).click();
  await expect(page.locator("#told.note")).toBeVisible();
  expect(await noteOver(page)).toEqual([]);
});

test("the list of times stays where it was read to when something else redraws", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await chat(page).getByRole("button", { name: "More times" }).click();
  await expect(chat(page).locator(".days button")).toHaveCount(4);
  const log = chat(page).getByRole("log"), top = () => log.evaluate((e) => Math.round(e.scrollTop));
  const opened = await top();
  await log.evaluate((e) => { e.scrollTop = e.scrollHeight; });
  const end = await top();
  expect(end).toBeGreaterThan(opened + 40);
  await page.getByRole("button", { name: /^Switch to/ }).click();
  expect(await top()).toBe(end);
});

test("a list of times cut by the window shows part of the next one", async ({ page }) => {
  for (const height of [700, 716, 732, 748, 768, 790, 800]) {
    await at(page, [1024, height]);
    await chat(page).getByRole("button", { name: "Book a haircut" }).click();
    await chat(page).getByRole("button", { name: "More times" }).click();
    await expect(chat(page).locator(".days button")).toHaveCount(4);
    const cut = await chat(page).getByRole("log").evaluate((e) => { const end = e.getBoundingClientRect().bottom, all = [...e.querySelectorAll("[data-now] .blk")].map((b) => b.getBoundingClientRect()); return all.at(-1)!.bottom <= end || all.some((b) => b.top < end - 4 && b.bottom > end + 4); });
    expect([height, cut]).toEqual([height, true]);
  }
});

test("the customer's side lines up on its left, on every page", async ({ page }) => {
  for (const size of [[1440, 900], [1240, 800], [1024, 768], [902, 768], [768, 1024], [390, 844]] as const) {
    await at(page, size);
    await page.getByRole("button", { name: "Close chat" }).click();
    const left = (marks: string[]) => page.evaluate((marks) => marks.flatMap((sel) => { const e = document.querySelector(sel)!, r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.width > 2 ? [Math.round(b.left)] : []; }), marks);
    const home = await left([".strip h1", ".name b", ".shop h2", ".shop dt", ...(size[0] > 900 ? [".cust .bar h2"] : [])]);
    expect(Math.max(...home) - Math.min(...home), `${size}: ${home}`).toBeLessThanOrEqual(2); // a letter's own side space
    await page.goto("/#how");
    await expect(page.locator(".lead h2")).toBeVisible();
    const how = await left([".strip h1", ".lead h2", ".lead p"]);
    expect(Math.max(...how) - Math.min(...how), `${size}: ${how}`).toBeLessThanOrEqual(2);
  }
});

test("a filled button that can't be pressed doesn't answer the mouse", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.route("**/api/chat", (r) => (r.request().method() === "POST" ? undefined : r.continue()));
  await chat(page).getByRole("textbox").press("Enter");
  const send = chat(page).getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  await send.hover({ force: true });
  await expect(send).toHaveCSS("opacity", "0.55");
});

test("Activity says it is loading until it has loaded", async ({ page }) => {
  await at(page, [1440, 900]);
  await bookOne(page);
  await page.route("**/api/staff/activity*", () => undefined);
  await view(page, "Activity");
  await expect(staff(page).getByText("Loading", { exact: false })).toBeVisible();
  await expect(staff(page).getByText("Nothing has happened yet.")).toHaveCount(0);
});

// The six choices agreed on 2026-12-23 (design/choices/page.html).
const fill = async (l: Locator) => {
  let color = "";
  await expect.poll(async () => (color = await l.evaluate((e) => getComputedStyle(e).backgroundColor))).not.toBe(""); // empty: a redraw took the element away
  return color;
};
const team = (page: Page) => page.getByRole("list", { name: "Stylists" }).getByRole("button");

for (const size of [[1440, 900], [1024, 768], [390, 844]] as const) test(`a free time on the salon's page books, ${size[0]} wide`, async ({ page }) => {
  await at(page, size);
  await page.getByRole("button", { name: "Close chat" }).click();
  await expect(team(page)).toHaveCount(3);
  await expect(page.locator(".shop")).not.toContainText("Sofia");
  const mei = team(page).filter({ hasText: "Mei" });
  await expect(mei).toContainText("Book");
  const time = await mei.locator("b").innerText();
  expect(time).toMatch(/\d+:\d\d/);
  await mei.click();
  await expect(chat(page).locator("p.me")).toHaveText("Haircut, with Mei");
  const times = chat(page).locator("button.blk");
  await expect(times.first()).toBeEnabled();
  expect(time.replace(/\s/g, " ")).toContain((await times.first().locator("b").innerText()).replace(/\s/g, " "));
  expect(await times.locator("span").allInnerTexts()).toEqual(Array(await times.count()).fill("with Mei"));
  await page.waitForTimeout(500); // the staff side has read its diary again by now
  expect(await page.evaluate(() => !!document.activeElement?.closest(".win"))).toBe(true); // the keyboard follows, and stays
  await times.first().click();
  await expect(chat(page).locator(".card")).toContainText("with Mei");
});

test("with the chat open beside it, a stylist on the salon's page still books", async ({ page }) => {
  await at(page, [1440, 900]);
  await team(page).filter({ hasText: "Arjun" }).click();
  await expect(chat(page).locator("button.blk").first()).toContainText("with Arjun");
});

test("the one you are on is filled everywhere, and a page name in the top line is outlined", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("button", { name: "Talk to a person" }).click();
  await view(page, "Inbox");
  await staff(page).locator(".chats button", { hasText: "Nina" }).click();
  await expect(staff(page).getByRole("heading", { name: /^Nina/ })).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const ink = await page.evaluate(() => getComputedStyle(document.body).color);
    for (const on of [page.locator('.chan [aria-pressed="true"]'), page.locator('.views [aria-pressed="true"]'), page.locator(".chats [aria-current]")]) {
      expect(await fill(on)).toBe(ink);
      await on.hover();
      expect(await fill(on)).toBe(ink); // and stays so under the mouse
    }
    expect(await fill(page.locator(".menu [aria-current]"))).not.toBe(ink);
  }
});

test("Start again is in words where they fit, and the line stays one line", async ({ page }) => {
  await at(page, [1440, 900]);
  const again = page.locator(".cust .again");
  for (const width of [902, 1024, 1240, 1242, 1280, 1366, 1440, 1536, 1600, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const seen = await page.evaluate(() => ({ words: document.querySelector(".cust .again span")!.getBoundingClientRect().width > 40, tall: document.querySelector(".cust .bar")!.getBoundingClientRect().height }));
    expect([width, seen]).toEqual([width, { words: width > 1240, tall: 62 }]);
    await expect(again).toHaveAccessibleName("Start again");
  }
});

for (const width of [390, 768]) test(`on a phone Start again is in the page menu, ${width} wide`, async ({ page }) => {
  await at(page, [width, 844]);
  await toCard(page);
  await expect(page.getByRole("button", { name: "Start again" })).toHaveCount(0);
  await page.locator(".menu summary").click();
  const again = page.locator(".menu nav").getByRole("button", { name: "Start again" });
  await expect(again).toHaveText("Start again");
  await again.click();
  await expect(chat(page).getByRole("button", { name: "Book a haircut" })).toBeVisible();
  await expect(chat(page).locator(".card")).toHaveCount(0);
  await expect(page.locator(".menu nav")).toBeHidden();
});

test("the phone says what to do before the first message, and names the salon once", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.getByRole("button", { name: "WhatsApp" }).click();
  const phone = page.getByRole("region", { name: "Phone" }), empty = phone.getByText("On WhatsApp the customer writes first. Press the arrow to send this message.");
  await expect(empty).toBeVisible();
  await expect(page.locator(".site").getByText("Osterlea Hair & Beauty", { exact: true })).toHaveCount(1);
  await phone.getByRole("textbox").press("Enter");
  await expect(phone.locator(".wb button").first()).toBeVisible();
  await expect(empty).toHaveCount(0);
  // Coming back to a phone that has messages never says it is empty, not even while they load.
  await page.reload();
  await expect(page.locator("#app[data-ready]")).toBeAttached();
  await page.route("**/api/phone*", async (route) => { await new Promise((r) => setTimeout(r, 600)); await route.continue(); });
  await page.getByRole("button", { name: "WhatsApp" }).click();
  await expect(phone).toBeVisible();
  await expect(empty).toHaveCount(0);
  await expect(phone.locator(".wb button").first()).toBeVisible();
});

test("both answers to a cancel look the same", async ({ page }) => {
  await at(page, [1440, 900]);
  await bookOne(page);
  await chat(page).getByRole("button", { name: "My appointments" }).click();
  await chat(page).getByRole("button", { name: "Cancel appointment" }).click();
  await expect(chat(page).getByRole("button", { name: "Keep it" })).toBeEnabled();
  await page.mouse.move(0, 0);
  const both = await chat(page).locator(".even").evaluateAll((all) => all.map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), Math.round(r.top), s.backgroundColor, s.color, s.borderTopWidth, s.fontWeight].join(); }));
  expect(both).toHaveLength(2);
  expect(both[0]).toBe(both[1]);
  await expect(chat(page).locator(".go")).toHaveCount(0);
});

test("on the stylists' rows the words sit in the middle, and nothing covers a row", async ({ page }) => {
  const off = () => team(page).evaluateAll((all) => all.map((e) => {
    const b = e.getBoundingClientRect(), r = document.createRange();
    r.selectNodeContents(e.querySelector("span")!);
    const t = r.getBoundingClientRect();
    return Math.abs((t.top + t.bottom) / 2 - (b.top + b.bottom) / 2);
  }));
  await at(page, [1440, 900]);
  expect(Math.max(...await off())).toBeLessThanOrEqual(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Close chat" }).click();
  expect(Math.max(...await off())).toBeLessThanOrEqual(3); // on the line of the larger time
  const launch = await box(page.locator(".launch"));
  for (let i = 0; i < 3; i++) expect(apart(launch, await box(team(page).nth(i)))).toBe(true);
});

test("the keyboard stays in the chat after a press there, whatever the staff side redraws", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("button", { name: "Book a haircut" }).press("Enter");
  await expect(chat(page).locator("button.blk").first()).toBeEnabled();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => !!document.activeElement?.closest(".win"))).toBe(true);
  await page.keyboard.press("Tab");
  await expect(chat(page).locator("button.blk").first()).toBeFocused();
});

test("a double-click on Cancel appointment asks, and does not cancel", async ({ page }) => {
  await at(page, [1440, 900]);
  // Several days ahead: tomorrow's first time can be under 24 hours away, and then a cancel goes to staff, whatever hour this test runs.
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await chat(page).getByRole("button", { name: "More times" }).click();
  const later = chat(page).locator(".days button").nth(3);
  await expect(later).toBeEnabled();
  const day = await later.getAttribute("data-v"); // the strip moves along with the day pressed
  await later.click();
  await expect(chat(page).locator(`.days button[data-v="${day}"][aria-pressed="true"]`)).toBeEnabled();
  await chat(page).locator("button.blk").first().click();
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("Booked.")).toBeVisible();
  await chat(page).getByRole("button", { name: "My appointments" }).click();
  const cancel = chat(page).getByRole("button", { name: "Cancel appointment" });
  await expect(cancel).toBeEnabled();
  await page.waitForTimeout(600);
  const b = await box(cancel);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(chat(page).getByRole("button", { name: "Yes, cancel" })).toBeEnabled();
  await page.waitForTimeout(80);
  await page.mouse.click(b.x + b.width / 2 + 2, b.y + b.height / 2); // the second press of a double-click lands on "Yes, cancel"
  await page.waitForTimeout(700);
  await expect(chat(page).getByText("Canceled. That time is free again.")).toHaveCount(0);
  await chat(page).getByRole("button", { name: "Yes, cancel" }).click(); // a press after reading does
  await expect(chat(page).getByText("Canceled. That time is free again.")).toBeVisible();
});

// What the fresh review of the six choices found (2026-12-23).
const place = (page: Page) => page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.closest(".win") ? "chat" : e.dataset.a ?? e.tagName.toLowerCase(); });

test("Book or ask never covers a free time, whatever the window's height", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.getByRole("button", { name: "Close chat" }).click();
  for (const [width, height] of [[1440, 900], [1440, 700], [1536, 730], [1366, 768], [1280, 720], [1024, 700], [901, 700], [768, 700], [390, 844], [390, 664], [375, 667]] as const) {
    await page.setViewportSize({ width, height });
    const [shop, launch, site] = await Promise.all([box(page.locator(".shop")), box(page.locator(".launch")), box(page.locator(".site"))]);
    expect([width, height, shop.y + shop.height <= launch.y, launch.y + launch.height < site.y + site.height]).toEqual([width, height, true, true]);
  }
});

for (const size of [[1440, 900], [1024, 768], [390, 844]] as const) test(`a double-click on a free time opens the chat and presses nothing in it, ${size[0]} wide`, async ({ page }) => {
  for (let i = 0; i < 3; i++) {
    await at(page, size);
    await page.getByRole("button", { name: "Close chat" }).click();
    await page.waitForTimeout(600);
    const b = await box(team(page).nth(i)), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.click(x, y);
    await page.waitForTimeout(180);
    await page.mouse.click(x, y);
    await expect(chat(page).locator("button.blk").first()).toBeEnabled();
    await page.waitForTimeout(400);
    await expect(chat(page).locator("p.me")).toHaveCount(1);
  }
});

test("quick presses on the last day keep going to later days", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await chat(page).getByRole("button", { name: "More times" }).click();
  const days = chat(page).locator(".days button");
  await expect(days.nth(3)).toBeEnabled();
  const b = await box(days.nth(3)), on = () => chat(page).locator('.days [aria-pressed="true"]').innerText(), seen = new Set([await on()]);
  for (let i = 0; i < 3; i++) {
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(300);
    seen.add(await on());
  }
  expect(seen.size).toBe(4);
});

test("a stylist's times arriving late don't take the keyboard from what is being typed", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.route("**/api/chat", async (route) => { await new Promise((r) => setTimeout(r, 1200)); await route.continue(); });
  await team(page).filter({ hasText: "Mei" }).click();
  const input = chat(page).getByRole("textbox");
  await input.fill("");
  await page.keyboard.type("hel");
  await expect(chat(page).locator("button.blk").first()).toBeEnabled();
  await page.waitForTimeout(300);
  await page.keyboard.type("lo");
  await expect(input).toHaveValue("hello");
});

test("Start again keeps the keyboard's place", async ({ page }) => {
  for (const [width, where] of [[1440, "again"], [1024, "again"], [390, "summary"]] as const) {
    await at(page, [width, 844]);
    if (width === 390) await page.locator(".menu summary").click();
    await page.getByRole("button", { name: "Start again" }).press("Enter");
    await page.waitForTimeout(700);
    expect([width, await place(page)]).toEqual([width, where]);
  }
});

test("in high contrast the one you are on still shows", async ({ page }) => {
  await at(page, [1440, 900]);
  await chat(page).getByRole("button", { name: "Talk to a person" }).click();
  await view(page, "Inbox");
  await staff(page).locator(".chats button", { hasText: "Nina" }).click();
  await expect(staff(page).getByRole("heading", { name: /^Nina/ })).toBeVisible();
  await page.emulateMedia({ forcedColors: "active" });
  await page.mouse.move(0, 0);
  for (const on of ['.chan [aria-pressed="true"]', '.views [aria-pressed="true"]', ".chats [aria-current]"]) await expect(page.locator(on)).toHaveCSS("outline-style", "solid");
  await expect(page.locator('.chan [aria-pressed="false"]')).toHaveCSS("outline-style", "none");
});

test("a message that didn't go returns to its box when something else is pressed", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.route("**/api/chat", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await chat(page).getByRole("textbox").fill("Do you do weddings?");
  await chat(page).getByRole("textbox").press("Enter");
  await expect(chat(page).getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/api/chat");
  await team(page).filter({ hasText: "Mei" }).click();
  await expect(chat(page).locator("button.blk").first()).toBeEnabled();
  await expect(chat(page).getByRole("textbox")).toHaveValue("Do you do weddings?");
});

test("the empty phone's line is right when its box is cleared, and comes back after a failed read", async ({ page }) => {
  const errors = await demo(page);
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await expect(chat(page).locator("button.blk").first()).toBeEnabled();
  let first = true;
  await page.route("**/api/phone*", (r) => (first ? ((first = false), r.abort()) : r.continue()));
  await page.getByRole("button", { name: "WhatsApp" }).click();
  const phone = page.getByRole("region", { name: "Phone" });
  await expect(phone.getByText("On WhatsApp the customer writes first.")).toBeVisible({ timeout: 9000 }); // at the next look, 6 seconds later
  await expect(phone.getByText("Press the arrow to send this message.")).toBeVisible();
  await phone.getByRole("textbox").fill("");
  await expect(phone.getByText("Press the arrow to send this message.")).toBeHidden();
  expect(errors.filter((e) => !e.includes("ERR_FAILED"))).toEqual([]);
});

test("the staff buttons never sit on the line under them", async ({ page }) => {
  await at(page, [1440, 900]);
  for (const width of [901, 930, 960, 990, 1024, 1240]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(staff(page).locator(".when")).toBeVisible();
    const gap = await page.evaluate(() => document.querySelector(".staff .when")!.getBoundingClientRect().top - Math.max(...[...document.querySelectorAll(".staff .views button")].map((e) => e.getBoundingClientRect().bottom)));
    expect([width, gap >= 0]).toEqual([width, true]);
  }
});

test("on a laptop the free times are in sight without scrolling, short windows too", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.getByRole("button", { name: "Close chat" }).click();
  for (const [width, height] of [[1920, 950], [1440, 900], [1440, 790], [1440, 700], [1536, 730], [1366, 650], [1280, 720], [1280, 650], [1024, 700]] as const) {
    await page.setViewportSize({ width, height });
    const [shop, last] = await Promise.all([box(page.locator(".shop")), box(team(page).last())]);
    expect([width, height, last.y + last.height <= shop.y + shop.height]).toEqual([width, height, true]);
  }
});

// What the recheck found (2026-12-23).
for (const size of [[1440, 900], [390, 844]] as const) test(`a double-click anywhere on Book or ask only opens the chat, ${size[0]} wide`, async ({ page }) => {
  for (const from of [0.1, 0.5, 0.8]) for (const gap of [90, 250]) {
    await at(page, size);
    await page.getByRole("button", { name: "Close chat" }).click();
    await page.waitForTimeout(600);
    const b = await box(page.locator(".launch")), x = b.x + b.width * from, y = b.y + b.height / 2;
    await page.mouse.click(x, y);
    await page.waitForTimeout(gap);
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
    await expect(chat(page)).toBeVisible();
    await expect(chat(page).locator("p.me")).toHaveCount(0);
  }
});

test("words that didn't go join what has been typed since, and return to the phone's box too", async ({ page }) => {
  await at(page, [1440, 900]);
  const fail = (path: string) => page.route(path, (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await fail("**/api/chat");
  const input = chat(page).getByRole("textbox");
  await input.fill("Do you do weddings?");
  await input.press("Enter");
  await expect(chat(page).getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/api/chat");
  await input.fill("In May");
  await team(page).filter({ hasText: "Mei" }).click();
  await expect(chat(page).locator("button.blk").first()).toBeEnabled();
  await expect(input).toHaveValue("Do you do weddings? In May");

  await page.getByRole("button", { name: "WhatsApp" }).click();
  const phone = page.getByRole("region", { name: "Phone" }), words = phone.getByRole("textbox");
  await words.press("Enter");
  await expect(phone.locator(".wb button:enabled").first()).toBeVisible({ timeout: 15000 });
  await fail("**/api/phone");
  await words.fill("Is there parking?");
  await words.press("Enter");
  await expect(phone.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unroute("**/api/phone");
  await phone.locator('[data-a="rows"], [data-a="reply"]').first().click();
  if (await phone.getByText("Is there parking?").count()) await phone.locator('[data-a="reply"]').first().click();
  await expect(words).toHaveValue("Is there parking?");
});

test("in high contrast the send arrows have an edge", async ({ page }) => {
  await at(page, [1440, 900]);
  await page.emulateMedia({ forcedColors: "active" });
  await expect(chat(page).locator(".say button")).toHaveCSS("outline-style", "solid");
});

for (const [name, width, box] of [["laptop", 1280, ".body"], ["phone", 390, ".paper"]] as const)
  test(`the two pages stay where they were read to when the page redraws, on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    for (const hash of ["#report", "#how"]) {
      await page.goto("about:blank");
      await demo(page, hash);
      const area = page.locator(box), top = () => area.evaluate((e) => Math.round(e.scrollTop));
      await area.evaluate((e) => { e.scrollTop = 150; });
      expect([hash, await top()]).toEqual([hash, 150]);
      const was = await area.elementHandle();
      await page.evaluate(() => (document.querySelector("[data-a=theme]") as HTMLElement).click());
      expect(await was!.evaluate((e) => e.isConnected)).toBe(false); // it really was drawn again
      expect([hash, await top()]).toEqual([hash, 150]);
    }
  });

for (const [width, height] of [[390, 844], [1440, 900]] as const) test(`a press changes no button's size or place in its row, ${width} wide`, async ({ page }) => {
  await at(page, [width, height]);
  await toCard(page);
  const row = chat(page).locator(".two").filter({ hasText: "Choose another time" });
  const sizes = () => row.locator("button").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.height)].join(); }));
  await expect(row.getByRole("button", { name: "Confirm" })).toBeEnabled();
  let before: string[] = [];
  await expect(async () => { before = await sizes(); expect(before.filter((b) => !b.startsWith("0,0"))).toHaveLength(2); }).toPass(); // a redraw swaps the row out for an instant
  await page.route("**/api/chat", (r) => (r.request().method() === "POST" ? undefined : r.continue())); // held, so the row stays in sight as it is while the answer is on its way
  await row.getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).locator("p.me", { hasText: "Confirm" })).toBeVisible();
  await expect.poll(sizes).toEqual(before);
  // The pressed one still looks like a button: the same outline as the one beside it.
  const lines = await row.locator("button").evaluateAll((all) => all.map((e) => { const s = getComputedStyle(e); return [s.borderTopWidth, s.borderBottomWidth, s.borderLeftWidth, s.borderTopStyle, s.borderTopColor].join(); }));
  expect(lines[0]).toBe(lines[1]); expect(parseFloat(lines[0]!)).toBeGreaterThan(0);
});

test("on the privacy page only links look like links", async ({ page }) => {
  await page.goto("/privacy");
  const marked = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => getComputedStyle(e).textDecorationLine.includes("underline")).map((e) => e.tagName));
  expect(marked.length).toBeGreaterThan(1);
  expect(new Set(marked)).toEqual(new Set(["A"]));
});
