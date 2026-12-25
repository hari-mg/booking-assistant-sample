// DESIGN.md is the only source of the look. Run: node --test test/design-tokens.test.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { checkCss, checkScript, componentContrast, contrast, readDesign } from "../scripts/design-tokens.ts";

const md = readFileSync("DESIGN.md", "utf8"), d = readDesign(md), DRAWING = "design/looks/salon.css", themes = ["light", "dark"] as const;
// The drawing the look was agreed on is not in the public copy; the app's own styles stand in for it there.
const mock = readFileSync(existsSync("PUBLIC-COPY.txt") ? "src/screens/salon.css" : DRAWING, "utf8");

describe("DESIGN.md itself", () => {
  it("has the same colour names in both themes, each a six-digit hex value", () => {
    assert.deepEqual(Object.keys(d.dark), Object.keys(d.light)); assert.equal(Object.keys(d.light).length, 18);
    for (const t of themes) for (const v of Object.values(d[t])) assert.match(v, /^#[0-9A-F]{6}$/);
  });
  it("keeps the section order of Google's DESIGN.md format", () => assert.deepEqual([...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ["Overview", "Colors", "Typography", "Layout", "Elevation & Depth", "Shapes", "Motion & Micro-interaction", "Voice & Content Strategy", "Components", "Do's and Don'ts"]));
  it("every component's text is 4.5:1 or better, light and dark", () => {
    const rows = componentContrast(d); assert.equal(rows.length, 24);
    for (const r of rows) assert.ok(r.ratio >= 4.5, `${r.name} is ${r.ratio.toFixed(2)}:1`);
  });
  it("the new booking's outline and the focus ring are 3:1 or better on every ground they cross", () => {
    for (const t of themes) for (const g of ["ground", "field"]) assert.ok(contrast(d[t].focus!, d[t][g]!) >= 3, `${t} focus on ${g}`);
    for (const t of themes) for (const g of ["ground", "rose", "honey", "lilac"]) assert.ok(contrast(d[t].ink!, d[t][g]!) >= 3, `${t} ink on ${g}`);
  });
});

describe("the drawing the look was agreed on follows DESIGN.md", () => it("styles", () => assert.deepEqual(checkCss(mock, d), [])));

describe("the app's code uses only what DESIGN.md lists", () => {
  const files = existsSync("src") ? (readdirSync("src", { recursive: true }) as string[]).map((f) => `src/${f}`) : [];
  const css = files.filter((f) => f.endsWith(".css")), code = files.filter((f) => /\.(tsx?|jsx?|html)$/.test(f));
  const skip = files.some((f) => /\.(css|html|tsx|jsx)$/.test(f)) ? false : "no screens yet"; // the first page or stylesheet switches these on
  it("styles", { skip }, () => { assert.ok(css.length, "the app has no stylesheet under src/"); assert.deepEqual(checkCss(css.map((f) => readFileSync(f, "utf8")).join("\n"), d), []); });
  it("scripts and pages", { skip }, () => { assert.ok(code.length, "the app has no code under src/"); assert.deepEqual(code.flatMap((f) => checkScript(readFileSync(f, "utf8"), f)), []); });
});

describe("the check catches each kind of departure", () => {
  for (const [what, css, says] of [
    ["a colour literal", ".x{color:#123456}", "colour literal"], ["a named colour", ".x{background:white}", "colour literal"], ["another font", ".x{font-family:Arial}", "font family"], ["another font width", ".x{font-stretch:75%}", "font width"],
    ["a pixel text size", ".x{font-size:19px}", "font size"], ["a size with no such name", ".x{font-size:var(--fs-huge)}", "font size token"], ["a font shorthand", ".x{font:600 20px sans-serif}", "shorthand"], ["another corner", ".x{border-radius:8px}", "radius"],
    ["a shadow", ".x{box-shadow:0 1px 2px var(--c-ink)}", "shadow"], ["a gradient", ".x{background:linear-gradient(var(--c-ground),var(--c-field))}", "gradient"], ["a blur", ".x{backdrop-filter:blur(4px)}", "blur"], ["all capitals", ".x{text-transform:uppercase}", "sentence case"],
    ["an unlisted time", "@media (prefers-reduced-motion: no-preference){.x{transition:opacity 450ms}}", "450ms"], ["motion that ignores reduced motion", ".x{transition:opacity 500ms}", "prefers-reduced-motion"], ["a new custom property", ".x{--brand:1}", "custom property"],
  ] as const) it(what, () => assert.ok(checkCss(`${mock}\n${css}`, d).some((m) => m.includes(says)), "not caught"));
  it("a changed colour, in each dark block too", () => {
    assert.ok(checkCss(mock.replace("--c-rose:#EEB3BF", "--c-rose:#EEB3BE"), d).some((m) => m.includes("light colour --c-rose")));
    assert.equal(checkCss(mock.replaceAll("--c-rose:#A43A59", "--c-rose:#A43A58"), d).filter((m) => m.includes("dark colour --c-rose")).length, 2);
  });
  it("a colour nobody uses", () => assert.ok(checkCss(mock.replaceAll("var(--c-wall)", "var(--c-said)"), d).some((m) => m.includes("never uses it"))));
  it("a component with a colour, an inline style or a font", () => { for (const bad of [`const c = "#5A0F16"`, `<p style={{ color: "red" }}>`, `el.style.color = x`, `{ fontFamily: "Arial" }`]) assert.equal(checkScript(bad, "x.tsx").length, 1, bad); });
});
