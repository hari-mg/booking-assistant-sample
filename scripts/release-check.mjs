// node scripts/release-check.mjs : what must be true before anything goes online, beside the tests. It lists every gap, not only the first.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
const gaps = [];
if (/NOT-MADE-YET/.test(readFileSync("wrangler.jsonc", "utf8"))) gaps.push("the live settings still have a placeholder (wrangler.jsonc)");
if (!existsSync("src/screens/fonts/OFL.txt")) gaps.push("the fonts' licence text is missing. The licence asks for it in every copy");
// Nothing that opens a door may be in git: names the file, never prints the match.
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY|\bsk-ant-[\w-]{20}|\bgh[pousr]_\w{30}|\bgithub_pat_\w{30}|\bAKIA[A-Z0-9]{16}\b|\bxox[abpr]-[\w-]{20}|\bEAA[A-Za-z0-9]{40}|\bcf[aukt]{1,2}t_\w{30}|^\s*"?(VISITOR_SECRET|TURNSTILE_SECRET|CHECK_KEY|WA_APP_SECRET|WA_TOKEN|[A-Z_]*API_KEY)"?\s*[:=]\s*(?!"?test-)"?\S{12}/m;
for (const f of execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean)) {
  if (/(^|\/)\.(dev\.vars|env)/.test(f)) gaps.push(`a settings file with secrets is in git: ${f}`);
  if (f === "BRIEF.md" || f.startsWith("review-shots/")) gaps.push(`a private file is in git: ${f}`);
  if (existsSync(f) && !/\.(png|woff2)$/.test(f) && SECRET.test(readFileSync(f, "utf8"))) gaps.push(`something that looks like a secret: ${f}`);
}
console.log(gaps.length ? `NOT READY, ${gaps.length} gaps:\n- ${gaps.join("\n- ")}` : "Ready"); process.exit(gaps.length ? 1 : 0);
