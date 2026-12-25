import { expect, type Page } from "@playwright/test";

export const narrow = (page: Page) => (page.viewportSize()?.width ?? 1440) <= 900;
export const chat = (page: Page) => page.getByRole("region", { name: "Chat" });
export const staff = (page: Page) => page.getByRole("region", { name: "What staff see" });
export const problems: string[] = [];
/** Opens the demo, fresh, and notes anything the page complains about. */
export async function demo(page: Page, hash = ""): Promise<string[]> {
  const seen: string[] = [];
  page.on("pageerror", (e) => seen.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") seen.push(m.text()); });
  await page.goto(`/${hash}`);
  await expect(page.locator("#app[data-ready]")).toBeAttached();
  return seen;
}
/** On a phone one side shows at a time. */
export async function side(page: Page, who: "Customer" | "Staff"): Promise<void> {
  if (narrow(page)) await page.getByRole("group", { name: "Whose side" }).getByRole("button", { name: who }).click();
}
export const view = async (page: Page, name: "Diary" | "Inbox" | "Activity") => { await side(page, "Staff"); await page.getByRole("group", { name: "Staff screens" }).getByRole("button", { name: new RegExp(`^${name}`) }).click(); };
/** Two taps to a card: a haircut, the first time offered. */
export async function toCard(page: Page): Promise<void> {
  await chat(page).getByRole("button", { name: "Book a haircut" }).click();
  await chat(page).locator("button.blk").first().click();
  await expect(chat(page).getByRole("button", { name: "Confirm" })).toBeVisible();
}
export async function bookOne(page: Page): Promise<void> {
  await toCard(page);
  await chat(page).getByRole("button", { name: "Confirm" }).click();
  await expect(chat(page).getByText("Booked.")).toBeVisible();
}
