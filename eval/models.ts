// The two models a scored run can use, both on this Mac and never in the Worker (as sample 4's eval/models.ts, without its tool calls).
// claude: Claude Code on the plan's sign-in: no tools, no settings, no session, an empty folder, and no API key in its environment, so nothing can bill.
// local:  a model in Ollama, called through the app's own adapter.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createChatModel } from "../src/adapters/models.ts";
import type { ChatModel } from "../src/ports/model.ts";

/** The plan's usage limit: the run stops and waits; it is not a wrong answer. */
export class PlanLimit extends Error { override name = "PlanLimit"; }
const empty = mkdtempSync(join(tmpdir(), "booking-eval-"));
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE|AWS_BEARER_TOKEN)/.test(k)));
const run = (args: string[], input: string, ms: number) => new Promise<{ out: string; err: string }>((resolve, reject) => {
  const child = spawn("claude", args, { cwd: empty, env: clean() as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"] }); let out = "", err = "";
  const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`claude took over ${ms} ms`)); }, ms);
  child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (err += d)); child.on("error", reject); child.stdin.on("error", () => {});
  child.on("close", () => { clearTimeout(timer); resolve({ out, err }); }); child.stdin.end(input);
});
/** Which model really answered, as Claude Code reports it. */
export const answeredBy = new Set<string>();
const claude = (model: string, effort: string): ChatModel => ({ id: `claude-code:${model}/${effort}`, async chat(req) {
  const t0 = Date.now(), { out, err } = await run(["-p", "--model", model, "--effort", effort, "--system-prompt", req.system, "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--output-format", "json", "--no-session-persistence", "--disable-slash-commands"], req.messages.map((m) => m.content).join("\n\n"), 120_000);
  let j: { is_error?: boolean; api_error_status?: number; result?: unknown; usage?: Record<string, number>; modelUsage?: Record<string, { costUSD?: number }> };
  try { j = JSON.parse(out); } catch { throw new Error(`claude gave no JSON: ${err.slice(0, 200)}`); }
  const text = String(j.result ?? "");
  if (j.is_error) { if (j.api_error_status === 429 || /usage limit|rate limit|limit reached|hit your limit/i.test(text)) throw new PlanLimit(text.slice(0, 200)); throw new Error(`claude error ${j.api_error_status}: ${text.slice(0, 200)}`); }
  const u = j.usage ?? {}; answeredBy.add(Object.entries(j.modelUsage ?? {}).sort((a, b) => (b[1].costUSD ?? 0) - (a[1].costUSD ?? 0))[0]?.[0] ?? model);
  return { text, usage: { inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), outputTokens: u.output_tokens ?? 0 }, latencyMs: Date.now() - t0 };
} });
/** "claude" (Sonnet 5.6, low effort) or "claude:<model>/<effort>"; "local:gemma4:26b". */
export function modelFrom(name: string): { model: ChatModel; jobs: number } {
  if (name.startsWith("local:")) {
    const model = name.slice(6); answeredBy.add(model);
    return { model: createChatModel({ CHAT_PROVIDER: "openai-compatible", CHAT_MODEL: model, CHAT_BASE_URL: "http://localhost:11434/v1", CHAT_EXTRA: '{"reasoning_effort":"none"}', CHAT_TIMEOUT_MS: "120000" }), jobs: 1 };
  }
  const [m = "claude-sonnet-5-6", effort = "low"] = name.replace(/^claude:?/, "").split("/").map((x) => x || undefined);
  return { model: claude(m, effort), jobs: 8 };
}
