// node scripts/embed-pages.ts : makes business/osterlea/vectors.json again after a page changed, with Cloudflare's model as the demo online uses it.
// Another model: EMBED_PROVIDER=openai-compatible EMBED_BASE_URL=http://localhost:11434/v1 EMBED_MODEL=<name> node scripts/embed-pages.ts <file>
import { writeFileSync } from "node:fs";
import { createEmbedder } from "../src/adapters/models.ts";
import { fingerprintOf, pack, sectionText } from "../src/chat/find.ts";
import { cloudflare } from "./cloudflare.ts";
import { pages } from "./pages.ts";

const account = process.env.EMBED_PROVIDER ? null : await cloudflare();
const embedder = createEmbedder({ ...(account?.vars ?? process.env), EMBED_TIMEOUT_MS: "120000" })!, rows = await embedder.embed(pages.map(sectionText)), file = process.argv[2] ?? "business/osterlea/vectors.json";
writeFileSync(file, `${JSON.stringify({ model: embedder.id, dimensions: rows[0]!.length, pages: await fingerprintOf(pages), vectors: pack(rows) }, null, 1)}\n`);
console.log(`${file}: ${rows.length} sections, ${rows[0]!.length} numbers each, by ${embedder.id}`);
await account?.close();
