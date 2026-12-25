// Search by meaning (SPEC 9): each section of the business's pages has a vector, a list of numbers that stands for its meaning, kept in one file.
// A question gets its own from the same model, and the nearest sections are what the chat's model reads. A business with many pages would use an
// index, as sample 1 does, behind the same `Finder`.
import type { Embedder } from "../ports/model.ts";
import { keywordFinder, type Finder, type Passage } from "./answer.ts";

/** `model`: who made the vectors; numbers from another model mean nothing beside them. `pages`: a fingerprint of the text they were made from.
 *  `vectors`: one row of `dimensions` whole numbers (-127 to 127) per section, in order, as base64. */
export interface PageVectors { model: string; dimensions: number; pages: string; vectors: string }
export const TOP = 6;

/** What a section's vector is made from. */
export const sectionText = (p: Passage): string => `${p.title}\n${p.text}`;
export async function fingerprintOf(all: Passage[]): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(all.map(sectionText).join("\n\n")));
  return [...new Uint8Array(hash)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function pack(vectors: number[][]): string {
  const bytes = vectors.flatMap((v) => { const most = Math.max(...v.map(Math.abs)) || 1; return v.map((x) => Math.round((x / most) * 127) & 255); });
  let text = ""; for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}
function unpack(saved: PageVectors, sections: number): { row: Int8Array; length: number }[] {
  const all = Int8Array.from(atob(saved.vectors), (c) => c.charCodeAt(0)), n = saved.dimensions;
  if (all.length !== n * sections) throw new Error(`the page vectors are for ${all.length / n} sections and there are ${sections}: run scripts/embed-pages.ts`);
  return Array.from({ length: sections }, (_, i) => { const row = all.subarray(i * n, (i + 1) * n); return { row, length: Math.hypot(...row) || 1 }; });
}

/** The sections nearest in meaning, nearest first. If the search model can't be reached, word search answers instead, so a question is never lost to it. */
export function meaningFinder(all: Passage[], saved: PageVectors, embedder: Embedder, top = TOP): Finder {
  if (embedder.id !== saved.model) throw new Error(`the page vectors were made by ${saved.model}, and questions would go to ${embedder.id}: run scripts/embed-pages.ts`);
  const rows = unpack(saved, all.length), words = keywordFinder(all, top);
  return async (question, about, failed) => {
    let q: number[];
    try {
      q = (await embedder.embed([question]))[0]!;
      if (q.length !== saved.dimensions) throw new Error(`a vector of ${q.length} numbers, not ${saved.dimensions}`);
    } catch (e) { console.error("search by meaning failed, so by words", String(e).slice(0, 200)); failed?.(); return words(question, about); }
    const near = ({ row, length }: (typeof rows)[number]) => { let s = 0; for (let i = 0; i < row.length; i++) s += row[i]! * q[i]!; return s / length; };
    return rows.map((r, i) => ({ p: all[i]!, s: near(r) })).sort((a, b) => b.s - a.s).slice(0, top).map((x) => x.p);
  };
}
