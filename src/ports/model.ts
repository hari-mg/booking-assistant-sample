// The model interface: sample 1's, with tool calling added (SPEC 2.10). A client's own model or key is a config change.
import type { Usage } from "../errors.ts";

export interface ToolCall { id: string; name: string; arguments: unknown } // arguments are never trusted: the registry checks them
export type Message =
  | { role: "user"; content: string }
  /** `raw` is the provider's own reply. Some providers refuse a conversation whose earlier replies were rebuilt, so it goes back unchanged. */
  | { role: "assistant"; content: string; toolCalls?: ToolCall[]; raw?: unknown }
  | { role: "tool"; toolCallId: string; content: string; isError?: boolean };
export interface ToolSpec { name: string; description: string; input: object }
export interface ChatRequest { system: string; messages: Message[]; maxOutputTokens: number; temperature?: number; tools?: ToolSpec[] }
export interface ChatReply { text: string; toolCalls?: ToolCall[]; raw?: unknown; usage: Usage; latencyMs: number }
export interface ChatModel {
  readonly id: string; // "workers-ai:@cf/google/gemma-4-26b-a4b-it"
  chat(req: ChatRequest): Promise<ChatReply>;
}
/** Turns text into vectors, for search by meaning. One per text, in order. */
export interface Embedder {
  readonly id: string; // "workers-ai:@cf/baai/bge-m3"
  embed(texts: string[]): Promise<number[][]>;
}
