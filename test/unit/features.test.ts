// Nothing a page names is only a plan. A feature without a test, a named test that doesn't exist, a feature that is off in the demo
// without its polite line, or a picture that is missing fails here.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain script for the browser, no types
import { SCORES } from "../../src/screens/js/scores.js";

type Feature = { id: string; feature: string; benefit: string; in_demo: boolean; not_in_demo?: string; shown: string; tests: string[] };
const features = (JSON.parse(readFileSync("docs/features.json", "utf8")) as { features: Feature[] }).features;
const PAGES = ["README.md", "docs/whatsapp.md", "docs/embed.md", "docs/settings.md", "docs/staff-guide.md", "docs/case-study.md", "docs/portfolio-item.md"];
const page = (f: string) => readFileSync(f, "utf8");

describe("docs/features.json", () => {
  it("lists each feature once, with a client benefit", () => {
    expect(new Set(features.map((f) => f.id)).size).toBe(features.length);
    for (const f of features) expect(f.benefit.length, f.id).toBeGreaterThan(10);
  });
  it.each(features.map((f) => [f.id, f] as const))("%s has a test, and each named test exists", (_id, f) => {
    expect(f.tests.length).toBeGreaterThan(0);
    for (const t of f.tests) {
      const [file, title] = t.split("::") as [string, string];
      expect(existsSync(file), `${t}: no such file`).toBe(true);
      // The title as a test's own, not only somewhere in the file.
      const own = [...page(file).matchAll(/\b(?:it|test)(?:\.each\(.*\))?\(\s*(["'`])((?:\\.|(?!\1).)+)\1/gm)].map((m) => m[2]);
      expect(own, `${t}: no test with that title`).toContain(title);
    }
  });
  it.each(features.map((f) => [f.id, f] as const))("%s says so when the demo doesn't have it", (_id, f) => {
    if (f.in_demo) expect(f.not_in_demo).toBeUndefined(); else expect(f.not_in_demo ?? "").toMatch(f.id === "whatsapp" ? /^In the demo, the phone is a stand-in\. On Meta's test number, .+ Your own number needs .+/ : /^Not in this demo: .+ In a real deployment, .+/);
  });
});

describe("docs/shots", () => {
  type Shot = { file: string; feature?: string; use?: string; alt: string; dark: string; close?: string; closeAlt?: string };
  const shots = (JSON.parse(page("docs/shots/shots.json")) as { shots: Shot[] }).shots, size = (f: string) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)] as const; };
  it("has one picture of its own for each feature, plus the hero and the home picture", () => {
    expect(shots.map((s) => s.feature ?? `use:${s.use}`).sort()).toEqual([...features.map((f) => f.id), "use:hero", "use:home"].sort());
    for (const f of features) expect(shots.find((s) => s.feature === f.id)?.file, f.id).toBe(f.shown);
  });
  it.each(shots.map((s) => [s.file, s] as const))("%s says what it shows and has a dark twin of the same size", (_file, s) => {
    expect(s.alt.length).toBeGreaterThan(40); expect(s.dark).toBe(s.file.replace(".png", "-dark.png")); expect(size(s.dark)).toEqual(size(s.file));
  });
  it.each(shots.filter((s) => s.close).map((s) => [s.close!, s] as const))("%s has a dark twin of the same size, and is shorter than the whole picture", (file, s) => {
    expect(size(file.replace(".png", "-dark.png"))).toEqual(size(file)); expect(size(file)[1]).toBeLessThan(size(s.file)[1]); if (s.closeAlt) expect(s.closeAlt.length).toBeGreaterThan(40);
  });
  it("has a 16:10 home picture", () => { const [w, h] = size(shots.find((s) => s.use === "home")!.file); expect(Math.abs(w / h - 1.6)).toBeLessThan(0.01); });
});

describe("the written pages", () => {
  const all = [...PAGES, "docs/features.json", "docs/shots/shots.json"];
  it.each(all)("%s says it is a sample with made-up data, promises nothing to come, and gives no contact details", (f) => {
    const text = page(f);
    expect(text).toMatch(/sample project/i); expect(text).toMatch(/made-up/i);
    expect(text).not.toMatch(/\b(coming soon|roadmap|will be added|is planned|are planned)\b/i);
    expect(text).not.toMatch(/mailto:|tel:|[\w.]+@[\w-]+\.\w|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    expect(text).not.toMatch(/—|–|hands-on|\bI (wrote|coded|built)\b/i);
  });
  it.each(PAGES)("%s links only to files that are here", (f) => {
    const from = f.includes("/") ? "docs/" : "";
    for (const [, to] of page(f).matchAll(/\]\((?!https?:|#)([^)#]+)/g)) expect(existsSync(join(from, to!)), `${f}: ${to}`).toBe(true);
  });
  it.each(PAGES)("%s names only files, folders and settings that exist", (f) => {
    const config = page("src/config.ts") + page("src/adapters/models.ts") + page("wrangler.jsonc");
    for (const [, name] of page(f).matchAll(/`([^`\n]+)`/g)) {
      if (/^(src|docs|test|e2e|eval|business|migrations|scripts|results|research|config)\/[\w./-]*$/.test(name!)) expect(existsSync(name!), `${f}: ${name}`).toBe(true);
      if (/^[A-Z]+(_[A-Z]+)+$/.test(name!)) expect(config, `${f}: ${name}`).toContain(name);
    }
  });
  it("the case study lists every feature with its picture, and its demo line where there is one", () => {
    const text = page("docs/case-study.md");
    for (const f of features) { expect(text, f.id).toContain(f.feature); expect(text, f.id).toContain(`(shots/${f.id}.png)`); if (f.not_in_demo) expect(text, f.id).toContain(f.not_in_demo); }
  });
  it.each(["README.md", "docs/case-study.md"])("%s gives the scores of the saved runs, both models", (f) => {
    for (const run of [SCORES.claude, SCORES.demo]) expect(page(f)).toContain(`${run.all[0]} of ${run.all[1]}`);
  });
  it("the case study explains each miss", () => { for (const m of SCORES.demo.missed) expect(page("docs/case-study.md")).toContain(m.lang === "en" ? m.said : m.english); });
  it("the portfolio texts fit Upwork's limits, give no score, and caption every picture as a sample", () => {
    const text = page("docs/portfolio-item.md"), part = (h: string) => new RegExp(`## ${h}\\n\\n([^]+?)\\n\\n`).exec(text)![1]!;
    expect(part("Title").length).toBeLessThanOrEqual(70); expect(part("Role").length).toBeLessThanOrEqual(100); expect(part("Description").length).toBeLessThanOrEqual(600);
    expect(part("Skills").split(",")).toHaveLength(5); expect(text).not.toMatch(/\d+ of \d+/);
    const SCORES_SHOWN = ["model", "tested"]; // their pictures show the demo model's misses, which stay in the case study
    for (const id of SCORES_SHOWN) expect(text).not.toContain(`shots/${id}.png`);
    for (const f of features.filter((x) => !SCORES_SHOWN.includes(x.id))) expect(text, f.id).toContain(`(shots/${f.id}.png) | ${f.feature}. ${f.benefit} (Sample project, made-up data.)`);
  });
});
