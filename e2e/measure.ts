// What every picture of a page is held to: six widths, room inside every control, nothing off the side, nothing cut off, everything big enough to press.
import type { Page } from "@playwright/test";
import { nativeArrows, tight, type Least } from "./room.ts";

export const SHOTS = process.env.SHOTS ?? "review-shots/app";
/** Room inside every control is a strict rule. Sides, then top and bottom, in px as seen. */
const ROOM: Least = [
  ["select", 12, 6], [".n", 4, 4], [".tiny", 3, 1], [".ap", 5, 4], [".days button", 4, 6],
  ["button, summary", 8, 6], [".card, .pair, .me, .out, .pl2 p.it, .turn.dana p, blockquote, .paused, .req, .panel, .note, .team li, .lanes li, .off span", 8, 6],
];
export const roomy = async (page: Page, path: string) => {
  await page.mouse.move(0, 0); // no button looks different because the mouse is on it
  return { native: await nativeArrows(page), tight: await tight(page, () => page.screenshot({ path }), ROOM) };
};
export const ROOMY = { native: [], tight: [] };

export const WIDTHS = [[390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]] as const;
/** In Safari's engine one width for each of the three layouts, to keep the run short. All six passed there on 2026-12-25. */
export const ONE_EACH = new Set<number>([390, 1024, 1280]);
/** Safari's engine only: the style Playwright adds for its picture, which our policy refuses, and requests cut off because the test left the page. */
export const NOT_OURS = /^(Refused to apply a stylesheet because its hash|Error$|TypeError: Load failed$)/;

export async function measure(page: Page) {
  return page.evaluate(() => {
    const visible = (e: Element) => (e as HTMLElement).checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 2;
    const all = [...document.querySelectorAll("#app *, #team *")].filter((e) => !e.closest("svg,.sr") && visible(e));
    return {
      wide: document.documentElement.scrollWidth > innerWidth,
      out: all.filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map((e) => `${e.tagName}.${e.className}`).slice(0, 4),
      small: all.filter((e) => e.matches("button,select,summary,input,textarea,.menu a") && !e.matches(".ap") && e.getBoundingClientRect().height < 43.5).map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).slice(0, 20)),
      clipped: all.filter((e) => e.matches("button,a,h1,h2,h3,h4,b,li,p") && !e.matches(".ap,.tiny,.short,#team .ap b") && e.clientWidth && e.scrollWidth > e.clientWidth + 2).map((e) => e.textContent!.slice(0, 24)),
    };
  });
}
