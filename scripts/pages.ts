// The business's pages as the Worker has them, for scripts and tests in plain Node.
import { readdirSync, readFileSync } from "node:fs";
import { passagesOf } from "../src/chat/answer.ts";
const dir = "business/osterlea/documents";
export const pages = passagesOf(readdirSync(dir).sort().map((f) => { const text = readFileSync(`${dir}/${f}`, "utf8"); return { title: /^# (.+)$/m.exec(text)![1]!, text }; }));
