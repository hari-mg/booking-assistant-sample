// SPEC 2.8: who may write a record, and who may decide, read from the source itself.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = (readdirSync("src", { recursive: true }) as string[]).filter((f) => f.endsWith(".ts")).map((f) => ({ f: f.replaceAll("\\", "/"), code: readFileSync(`src/${f}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "") }));
const using = (re: RegExp) => files.filter((x) => re.test(x.code)).map((x) => x.f).sort();

describe("the source", () => {
  it("writes business records in one place, reached only from the approvals module", () => {
    expect(using(/(INSERT( OR \w+)? INTO|UPDATE|REPLACE INTO) records\b/i)).toEqual(["adapters/d1-records.ts"]);
    expect(using(/\bwriteApproved\b/)).toEqual(["adapters/d1-records.ts", "shared/approvals.ts"]);
  });
  it("lets only approval channels decide", () => {
    for (const f of using(/\bdecide\s*\(|import[^;]*\bdecide\b/)) expect(f === "shared/approvals.ts" || f.startsWith("channels/"), f).toBe(true);
  });
  it("moves a change's state only in the approvals module", () => expect(using(/UPDATE changes\b/i)).toEqual(["shared/approvals.ts"]));
  it("lets one customer's rows go in one place only, asked for by the customer's own chat", () => {
    expect(using(/\bleaving\b (\(|WHERE)|(INTO|FROM) leaving\b/)).toEqual(["desks.ts"]);
    expect(using(/\berase\s*\(|import[^;]*\berase\b/)).toEqual(["desks.ts", "wa/leaving.ts"]);
  });
  it("deletes only when a desk has closed, or a customer asked", () => expect(using(/DELETE FROM/i).filter((f) => f !== "desks.ts")).toEqual([]));
  it("holds no key, token or secret", () => expect(using(/sk-[a-z0-9]{8}|Bearer [A-Za-z0-9]{12}|-----BEGIN/)).toEqual([]));
});

it("the server sends every script the screens have", () => {
  const list = /const FILES = .*/.exec(readFileSync("src/app.ts", "utf8"))![0];
  expect(readdirSync("src/screens/js").filter((f) => !list.includes(`"${f.replace(".js", "")}"`))).toEqual([]);
});
