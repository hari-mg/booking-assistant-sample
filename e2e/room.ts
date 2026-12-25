// Room inside every control, measured on the screenshot's pixels: how far the text, icon or arrow a person sees is from the edge of its box.
// Element boxes can't tell: the browser's own dropdown arrow ignores padding, and an icon's box has empty space in it (lesson room-inside-controls).
import type { Page } from "@playwright/test";

/** Least room in px, [sides, top and bottom]. The first selector that fits an element decides. */
export type Least = [selector: string, sides: number, ends: number][];
type Box = { name: string; x: number; y: number; w: number; h: number; edge: number; round: number; sides: number; ends: number };

let reader: { page: Page; of: Page } | null = null;
/** A blank page that reads pictures: the app's own policy would block it there. */
async function readerFor(page: Page): Promise<Page> {
  if (reader?.of !== page || reader.page.isClosed()) reader = { of: page, page: await page.context().newPage() };
  return reader.page;
}

/** Every control or filled box with less room than it should have. `shoot` takes a screenshot of the window as it stands, at one pixel per px. */
export async function tight(page: Page, shoot: () => Promise<Buffer>, least: Least): Promise<string[]> {
  const read = () => page.evaluate((least): Box[] => {
    const seen = new Set<Element>(), out: Box[] = [];
    const clear = (c: string) => c === "transparent" || c === "rgba(0, 0, 0, 0)";
    for (const [selector, sides, ends] of least) for (const e of document.querySelectorAll<HTMLElement>(selector)) {
      if (seen.has(e)) continue;
      seen.add(e);
      if (!e.checkVisibility({ visibilityProperty: true })) continue;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      const inner = s.outlineStyle !== "none" && parseFloat(s.outlineOffset) < 0 ? parseFloat(s.outlineWidth) : 0;
      const border = Math.max(parseFloat(s.borderLeftWidth), parseFloat(s.borderRightWidth));
      if (clear(s.backgroundColor) && !border && !inner && !e.matches("select")) continue; // nothing drawn, so no edge to crowd
      // Only what is wholly in sight: inside the window and every scrolling box around it.
      let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
      for (let p = e.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflow !== "visible") { const q = p.getBoundingClientRect(); left = Math.max(left, q.left); top = Math.max(top, q.top); right = Math.min(right, q.right); bottom = Math.min(bottom, q.bottom); }
      if (r.width < 4 || r.left < left - 0.5 || r.top < top - 0.5 || r.right > right + 0.5 || r.bottom > bottom + 0.5) continue;
      // Skipped when something lies over any part of it: that is another test's business.
      const covered = [0.03, 0.5, 0.97].some((i) => [0.12, 0.5, 0.88].some((j) => { const at = document.elementFromPoint(r.left + r.width * i, r.top + r.height * j); return !at || !(e.contains(at) || at.contains(e) || at.parentElement?.contains(e)); }));
      if (covered) continue;
      out.push({ name: `${e.tagName.toLowerCase()}.${e.className || e.id} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24)}"`, x: r.left, y: r.top, w: r.width, h: r.height, edge: Math.max(border, parseFloat(s.borderTopWidth), inner), round: parseFloat(s.borderTopLeftRadius), sides, ends });
    }
    return out;
  }, least);
  // The page may redraw while the picture is taken: use one with the same boxes before and after.
  let boxes = await read(), shot = await shoot();
  for (let i = 0; i < 5; i++) {
    const after = await read();
    if (JSON.stringify(after) === JSON.stringify(boxes)) break;
    boxes = after;
    shot = await shoot();
  }
  const blank = await readerFor(page);
  return blank.evaluate(async ([png, boxes]) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0)), picture = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const c = new OffscreenCanvas(picture.width, picture.height).getContext("2d", { willReadFrequently: true })!;
    c.drawImage(picture, 0, 0);
    const bad: string[] = [];
    for (const b of boxes) {
      // One px in from the border: a border at a fraction of a px spills into the next one. The px is added back below.
      const x = Math.ceil(b.x + b.edge) + 1, y = Math.ceil(b.y + b.edge) + 1, w = Math.floor(b.x + b.w - b.edge) - 1 - x, h = Math.floor(b.y + b.h - b.edge) - 1 - y;
      if (w < 4 || h < 4) continue;
      const d = c.getImageData(x, y, w, h).data, count = new Map<number, number>();
      const at = (i: number) => (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
      for (let i = 0; i < d.length; i += 4) count.set(at(i), (count.get(at(i)) ?? 0) + 1);
      const ground = [...count].sort((p, q) => q[1] - p[1])[0]![0];
      const far = (i: number) => Math.abs(d[i]! - (ground >> 16)) + Math.abs(d[i + 1]! - ((ground >> 8) & 255)) + Math.abs(d[i + 2]! - (ground & 255)) > 90;
      const round = Math.min(b.round, b.w / 2, b.h / 2);
      let l = w, t = h, r = w, m = h;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (!far((j * w + i) * 4)) continue;
        // What shows past a rounded corner is outside the box.
        const px = i + b.edge + 1, py = j + b.edge + 1, cx = Math.max(round - px, px - (b.w - 1 - round), 0), cy = Math.max(round - py, py - (b.h - 1 - round), 0);
        if (cx && cy && Math.hypot(cx, cy) > round - b.edge - 1.5) continue;
        l = Math.min(l, i); r = Math.min(r, w - 1 - i); t = Math.min(t, j); m = Math.min(m, h - 1 - j);
      }
      if (l === w) continue; // empty
      l++; r++; t++; m++;
      if (Math.min(l, r) < b.sides || Math.min(t, m) < b.ends) bad.push(`${b.name}: left ${l}, right ${r}, top ${t}, bottom ${m}; wants ${b.sides} and ${b.ends}`);
    }
    return bad;
  }, [shot.toString("base64"), boxes] as const);
}

/** Dropdowns that still show the browser's own arrow. */
export const nativeArrows = (page: Page) => page.evaluate(() => [...document.querySelectorAll("select")].filter((s) => getComputedStyle(s).appearance !== "none").map((s) => s.id || s.name));
