import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { Response } from "miniflare";

// `unit` runs in plain Node. `worker` runs inside Cloudflare's local runtime with a local D1: no account, no network.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["test/unit/**/*.test.ts"], environment: "node" } },
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: "./wrangler.jsonc" },
            // Nothing leaves this Mac: every outside request a test makes ends here.
            miniflare: { bindings: { TEST_MIGRATIONS: await readD1Migrations("./migrations") }, outboundService: () => new Response("no such place", { status: 502 }) },
          })),
        ],
        test: { name: "worker", include: ["test/shared/**/*.test.ts", "test/worker/**/*.test.ts"], setupFiles: ["./test/setup.ts"] },
      },
    ],
  },
});
