// Search by meaning (SPEC 9): the pages' own vectors, and what happens when the search model fails.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import saved from "../../business/osterlea/vectors.json" with { type: "json" };
import { pages } from "../../scripts/pages.ts";
import { createEmbedder } from "../../src/adapters/models.ts";
import { keywordFinder, type Passage } from "../../src/chat/answer.ts";
import { fingerprintOf, meaningFinder, pack, type PageVectors } from "../../src/chat/find.ts";

const THREE: Passage[] = [{ id: "C1", title: "Hours", text: "Open 10 am to 7 pm" }, { id: "C2", title: "Pets", text: "Guide dogs are welcome" }, { id: "C3", title: "Products", text: "We do not ship" }];
const small = (vectors: number[][]): PageVectors => ({ model: "fake:m", dimensions: 3, pages: "", vectors: pack(vectors) });
const by = (embed: (t: string[]) => Promise<number[][]>, id = "fake:m") => ({ id, embed });

describe("search by meaning", () => {
  it("gives the nearest sections first, whatever each vector's size", async () => {
    const find = meaningFinder(THREE, small([[0.9, 0.1, 0], [0, 1, -0.2], [-0.003, 0.001, 0.02]]), by(async () => [[0, 0.1, 1]]), 2);
    expect((await find("Do you deliver?")).map((p) => p.id)).toEqual(["C3", "C1"]);
  });
  it.each([["the model fails", async () => { throw new Error("down"); }], ["the vector has the wrong size", async () => [[1, 2]]]])("searches by words when %s", async (_n, embed) => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await meaningFinder(THREE, small([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), by(embed as never))("are dogs okay?")).map((p) => p.id)).toEqual(["C2"]);
    expect(quiet).toHaveBeenCalledOnce(); quiet.mockRestore();
  });
  it("asks about the question alone; the service being talked about is for word search only", async () => {
    const asked: string[][] = [], find = meaningFinder(THREE, small([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), by(async (t) => { asked.push(t); return [[1, 0, 0]]; }));
    await find("How much is it?", "Haircut"); expect(asked).toEqual([["How much is it?"]]);
    expect((await keywordFinder(THREE)("How much is it?", "Pets")).map((p) => p.id)).toEqual(["C2"]);
  });
  it("refuses vectors made by another model or for other pages", () => {
    expect(() => meaningFinder(THREE, small([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), by(async () => [], "fake:other"))).toThrow(/made by fake:m/);
    expect(() => meaningFinder(THREE, small([[1, 0, 0]]), by(async () => []))).toThrow(/for 1 sections and there are 3/);
  });
});

describe("the salon's page vectors", () => {
  it("were made from the pages as they are now, by the model the demo online uses", async () => {
    expect(saved.pages, "a page changed: run node scripts/embed-pages.ts").toBe(await fingerprintOf(pages));
    expect(saved.model).toBe("workers-ai:@cf/baai/bge-m3");
    expect(atob(saved.vectors).length).toBe(saved.dimensions * pages.length);
  });
  it("are in the order the Worker loads the pages", () => {
    const code = readFileSync("src/index.ts", "utf8"), files = Object.fromEntries([...code.matchAll(/import (\w+) from "\.\.\/business\/osterlea\/documents\/([\w-]+\.md)"/g)].map((m) => [m[1]!, m[2]!]));
    const order = /passagesOf\(\[([^\]]+)\]/.exec(code)![1]!.split(", ").map((n) => files[n]);
    expect(order).toEqual([...order].sort()); expect(order.length).toBe(8);
  });
});

describe("the adapters", () => {
  it("ask Cloudflare's model with the text, and refuse a reply that is not one vector each", async () => {
    const asked: unknown[] = [], env = (data: unknown) => ({ EMBED_PROVIDER: "workers-ai", EMBED_MODEL: "@cf/baai/bge-m3", AI: { run: async (...a: unknown[]) => { asked.push(a); return { data }; } } });
    expect(await createEmbedder(env([[1, 2]]))!.embed(["hi"])).toEqual([[1, 2]]);
    expect(asked).toEqual([["@cf/baai/bge-m3", { text: ["hi"] }]]);
    for (const bad of [undefined, [], [[1], [2]], [[]], [[1, null]]]) await expect(createEmbedder(env(bad))!.embed(["hi"])).rejects.toThrow(/wrong shape/);
  });
  it("speak OpenAI's shape too, in the order asked", async () => {
    const fetcher = vi.fn(async () => Response.json({ data: [{ index: 1, embedding: [2] }, { index: 0, embedding: [1] }] }));
    expect(await createEmbedder({ EMBED_PROVIDER: "openai-compatible", EMBED_MODEL: "m", EMBED_BASE_URL: "http://x/v1", fetcher })!.embed(["a", "b"])).toEqual([[1], [2]]);
  });
  it("give up in time, and need a choice", async () => {
    await expect(createEmbedder({ EMBED_PROVIDER: "workers-ai", EMBED_MODEL: "m", EMBED_TIMEOUT_MS: "20", AI: { run: () => new Promise(() => {}) } })!.embed(["a"])).rejects.toThrow(/no vector in 20 ms/);
    expect(createEmbedder({ EMBED_PROVIDER: "words" })).toBeNull();
    expect(() => createEmbedder({})).toThrow(/EMBED_PROVIDER is missing/); expect(() => createEmbedder({ EMBED_PROVIDER: "x", EMBED_MODEL: "m" })).toThrow(/unknown/);
  });
});
