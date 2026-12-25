// Chat adapters, chosen by config (SPEC 2.10): workers-ai, openai-compatible (Ollama, vLLM, OpenAI), anthropic. Shapes read from each provider's docs on 2026-12-22.
// The adapter for Claude on this Mac (test runs only) is in scripts/, never in the Worker.
import { BadOutput, ModelGone, QuotaExceeded, Timeout, type Usage } from "../errors.ts";
import type { ChatModel, ChatReply, ChatRequest, Embedder, Message, ToolCall } from "../ports/model.ts";

export type AdapterEnv = Record<string, unknown>;
type Raw = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const str = (env: AdapterEnv, name: string) => (env[name] === undefined || env[name] === "" ? undefined : String(env[name]));
const need = (env: AdapterEnv, name: string) => { const v = str(env, name); if (!v) throw new Error(`${name} is missing`); return v; };
const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);

function classify(status: number | undefined, message: string): Error {
  if (status === 410 || /\b5028\b|model has been (deprecated|decommissioned)/i.test(message)) return new ModelGone(message);
  if (/\b4006\b|daily free allocation/i.test(message)) return new QuotaExceeded(message);
  return new Error(message);
}
const parse = (a: unknown): unknown => { if (typeof a !== "string") return a ?? {}; try { return JSON.parse(a || "{}"); } catch { return a; } };

// ---------------------------------------------------------------- the OpenAI shape, which Workers AI's current models share
const toOpenAi = (m: Message): object =>
  m.role === "tool" ? { role: "tool", tool_call_id: m.toolCallId, content: m.content }
  : m.role === "assistant" && m.toolCalls?.length ? { role: "assistant", content: m.content, tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.arguments) } })) }
  : { role: m.role, content: m.content };
const openAiInput = (req: ChatRequest) => ({
  messages: [{ role: "system", content: req.system }, ...req.messages.map(toOpenAi)], max_tokens: req.maxOutputTokens, temperature: req.temperature ?? 0,
  ...(req.tools?.length ? { tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input } })) } : {}),
});
type Reply = Omit<ChatReply, "latencyMs"> & { cut?: boolean }; // cut: stopped at the output limit, so not the whole answer
function fromOpenAi(out: Raw): Reply {
  const m = out?.choices?.[0]?.message ?? { content: out?.response, tool_calls: out?.tool_calls }, u = out?.usage ?? {};
  const toolCalls: ToolCall[] = (m.tool_calls ?? []).map((c: Raw) => ({ id: String(c.id ?? crypto.randomUUID().slice(0, 9)), name: String(c.function?.name ?? c.name ?? ""), arguments: parse(c.function?.arguments ?? c.arguments) }));
  return { cut: out?.choices?.[0]?.finish_reason === "length", text: typeof m.content === "string" ? m.content : "", toolCalls, usage: { inputTokens: whole(u.prompt_tokens), outputTokens: whole(u.completion_tokens) } };
}

// ---------------------------------------------------------------- Claude's shape
function toClaude(messages: Message[]): object[] {
  const out: { role: string; content: Raw }[] = [];
  for (const m of messages) {
    if (m.role === "assistant") { out.push({ role: "assistant", content: m.raw ?? [...(m.content ? [{ type: "text", text: m.content }] : []), ...(m.toolCalls ?? []).map((c) => ({ type: "tool_use", id: c.id, name: c.name, input: c.arguments }))] }); continue; }
    const block = m.role === "tool" ? { type: "tool_result", tool_use_id: m.toolCallId, content: m.content, ...(m.isError ? { is_error: true } : {}) } : { type: "text", text: m.content };
    const last = out.at(-1);
    if (last?.role === "user") last.content.push(block); else out.push({ role: "user", content: [block] });
  }
  return out;
}

export function createChatModel(env: AdapterEnv): ChatModel {
  const provider = str(env, "CHAT_PROVIDER") ?? "", model = str(env, "CHAT_MODEL") ?? "main", ms = Number(str(env, "CHAT_TIMEOUT_MS") ?? 25_000);
  const fetcher = (env.fetcher as typeof fetch | undefined) ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const post = async (url: string, headers: Record<string, string>, body: object): Promise<Raw> => {
    const res = await fetcher(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }), text = await res.text();
    if (!res.ok) throw classify(res.status, text.slice(0, 300));
    return JSON.parse(text);
  };
  const timed = (id: string, run: (req: ChatRequest) => Promise<Reply>): ChatModel => ({
    id,
    async chat(req) {
      const t0 = Date.now(); let timer: ReturnType<typeof setTimeout>;
      const clock = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Timeout(`${provider} did not answer in ${ms} ms`)), ms); });
      const { cut, ...r } = await Promise.race([run(req), clock]).finally(() => clearTimeout(timer));
      if (cut) throw new BadOutput("the reply was cut off at the output limit", r.usage);
      if (!r.text.trim() && !r.toolCalls?.length) throw new BadOutput("the model returned nothing", r.usage);
      return { ...r, latencyMs: Date.now() - t0 };
    },
  });

  if (provider === "workers-ai") {
    const ai = env.AI as { run(m: string, i: object): Promise<Raw> } | undefined;
    if (!ai) throw new Error("the Workers AI binding is missing");
    // glm-4.7-flash and gemma-4 think by default and can spend the whole output on it (sample 1).
    const quiet = /glm-4\.7|gemma-4/.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : {};
    return timed(`workers-ai:${model}`, async (req) => {
      try { return fromOpenAi(await ai.run(model, { ...openAiInput(req), ...quiet })); } catch (e) { throw classify((e as { status?: number }).status, e instanceof Error ? e.message : String(e)); }
    });
  }
  if (provider === "openai-compatible") {
    const base = need(env, "CHAT_BASE_URL"), key = str(env, "CHAT_API_KEY"), extra = JSON.parse(str(env, "CHAT_EXTRA") ?? "{}") as object;
    return timed(`openai-compatible:${model}`, async (req) => fromOpenAi(await post(`${base}/chat/completions`, key ? { authorization: `Bearer ${key}` } : {}, { model, ...openAiInput(req), ...extra })));
  }
  if (provider === "anthropic") {
    // Claude counts its thinking inside max_tokens, so CHAT_EXTRA is where it gets more room than our replies need, and its effort (docs read 2026-12-25).
    const key = need(env, "CHAT_API_KEY"), extra = JSON.parse(str(env, "CHAT_EXTRA") ?? "{}") as object;
    return timed(`anthropic:${model}`, async (req) => {
      const j = await post("https://api.anthropic.com/v1/messages", { "x-api-key": key, "anthropic-version": "2023-06-01" }, {
        model, max_tokens: req.maxOutputTokens, system: req.system, messages: toClaude(req.messages), ...(req.tools?.length ? { tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input })) } : {}), ...extra,
      });
      const blocks: Raw[] = j.content ?? [], u = j.usage ?? {}, usage: Usage = { inputTokens: whole(u.input_tokens) + whole(u.cache_creation_input_tokens) + whole(u.cache_read_input_tokens), outputTokens: whole(u.output_tokens) };
      return { text: blocks.filter((b) => b.type === "text").map((b) => b.text).join(""), toolCalls: blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, arguments: b.input })), raw: blocks, usage, cut: j.stop_reason === "max_tokens" };
    });
  }
  throw new Error(`unknown CHAT_PROVIDER "${provider}": use workers-ai, openai-compatible or anthropic`);
}

// ---------------------------------------------------------------- vectors, for search by meaning
/** Null when EMBED_PROVIDER is "words": the pages are then searched by words only. */
export function createEmbedder(env: AdapterEnv): Embedder | null {
  const provider = need(env, "EMBED_PROVIDER");
  if (provider === "words") return null;
  const model = need(env, "EMBED_MODEL"), ms = Number(str(env, "EMBED_TIMEOUT_MS") ?? 5_000), fetcher = (env.fetcher as typeof fetch | undefined) ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const made = (run: (texts: string[]) => Promise<unknown>): Embedder => ({
    id: `${provider}:${model}`,
    async embed(texts) {
      let timer: ReturnType<typeof setTimeout>;
      const clock = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Timeout(`${provider} made no vector in ${ms} ms`)), ms); });
      const out = await Promise.race([run(texts), clock]).finally(() => clearTimeout(timer));
      if (!Array.isArray(out) || out.length !== texts.length || !out.every((v) => Array.isArray(v) && v.length > 0 && v.every(Number.isFinite))) throw new BadOutput("the vectors have the wrong shape");
      return out as number[][];
    },
  });
  if (provider === "workers-ai") {
    const ai = env.AI as { run(m: string, i: object): Promise<Raw> } | undefined;
    if (!ai) throw new Error("the Workers AI binding is missing");
    return made(async (text) => { try { return (await ai.run(model, { text }))?.data; } catch (e) { throw classify((e as { status?: number }).status, e instanceof Error ? e.message : String(e)); } });
  }
  if (provider === "openai-compatible") {
    const base = need(env, "EMBED_BASE_URL"), key = str(env, "EMBED_API_KEY");
    return made(async (input) => {
      const res = await fetcher(`${base}/embeddings`, { method: "POST", headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ model, input }) }), text = await res.text();
      if (!res.ok) throw classify(res.status, text.slice(0, 300));
      return (JSON.parse(text) as { data?: { index: number; embedding: number[] }[] }).data?.sort((a, b) => a.index - b.index).map((d) => d.embedding);
    });
  }
  throw new Error(`unknown EMBED_PROVIDER "${provider}": use words, workers-ai or openai-compatible`);
}
