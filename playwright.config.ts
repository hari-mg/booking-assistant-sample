import { defineConfig, devices } from "@playwright/test";

// Browser tests run against `wrangler dev` with a local database and a stand-in for the model (e2e/stub.mjs): no account, no network.
// The limits are raised because every test is the same visitor. Set PLAYWRIGHT_BROWSERS_PATH to where the test browsers are.
const PORT = Number((process.env.E2E_PORT ??= "8791")), at = (n: number) => `http://127.0.0.1:${PORT + n}`; // six ports in a row; E2E_PORT moves them when another program holds one
const APP = at(0);
const PICTURES = Boolean(process.env.PICTURES); // npm run shots: takes the feature pictures instead of testing
const vars = { VISITOR_SECRET: "test-visitor-secret", SITE: APP, CHAT_BASE_URL: `${at(1)}/v1`, CHAT_MODEL: "stub", ALLOWED_SITES: at(2), VISITOR_SESSIONS: "1000", VISITOR_TYPED: "1000", VISITOR_DOCUMENT_QUESTIONS: "1000", DAILY_ROWS_WRITTEN: "1000000", VISITOR_ROWS_WRITTEN: "300000", DEMO_DAILY_NEURONS: "100000" };
const env = { CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" };
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: PICTURES, // each picture opens its own copy of the demo
  workers: PICTURES ? 4 : 1,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 6_000 },
  use: { baseURL: APP, trace: "retain-on-failure", serviceWorkers: "block" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }, ...(PICTURES ? { testMatch: /shots\.spec\.ts/ } : { testIgnore: /shots\.spec\.ts/ }) },
    { name: "android", use: { ...devices["Pixel 7"] }, testMatch: /demo\.spec\.ts/ },
    { name: "iphone", use: { ...devices["iPhone 14"] }, testMatch: /demo\.spec\.ts/ },
    // Safari's engine sets text a little differently, so every state is measured in it too; one pixel per px, as the room check reads it.
    { name: "safari", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, testMatch: /look\.spec\.ts/ },
  ],
  webServer: [
    // The salon's own staff page: the app again, behind a stand-in for the sign-in, with its own database.
    { command: `node scripts/local-sign-in.mjs --port ${PORT + 4} --model ${at(1)}/v1 stub`, url: `${at(4)}/api/config`, reuseExistingServer: false, timeout: 120_000, stdout: "ignore", stderr: "pipe" },
    { command: "node e2e/stub.mjs", url: `${at(1)}/`, reuseExistingServer: false },
    {
      command: `rm -rf .wrangler/e2e && wrangler d1 migrations apply booking-assistant-local --local --persist-to .wrangler/e2e && wrangler dev --ip 127.0.0.1 --port ${PORT} --persist-to .wrangler/e2e ${Object.entries(vars).map(([k, v]) => `--var ${k}:${v}`).join(" ")} --show-interactive-dev-session=false`,
      url: `${APP}/api/config`, reuseExistingServer: false, timeout: 120_000, env, stdout: "ignore", stderr: "pipe",
    },
  ],
});
