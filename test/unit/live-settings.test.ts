import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { unstable_readConfig as read } from "wrangler";

// The public copy has no account of its own yet and no daily check, so the tests of those two are skipped there.
const skip = existsSync("PUBLIC-COPY.txt");
// The demo online has the local settings plus the real database, models, bot check and address. Wrangler doesn't pass vars or bindings down to an
// environment, so a limit left out there would only show once the demo is online.
const local = read({ config: "wrangler.jsonc" }), live = read({ config: "wrangler.jsonc", env: "production" });
const LIMITS = /NEURONS|VISITOR_|CHARS|ROWS|HOURS|WA_|STAFF_PAGES|ALLOWED_SITES/;
const limits = (vars: Record<string, unknown>) => Object.fromEntries(Object.entries(vars).filter(([k]) => LIMITS.test(k)));

describe("wrangler.jsonc, production", () => {
  it("has every limit the local copy has, and only the address, the models and the bot check differ", () => {
    expect(limits(live.vars)).toEqual(limits(local.vars)); expect(Object.keys(limits(live.vars)).length).toBeGreaterThan(14);
    expect(Object.fromEntries(Object.entries(live.vars).filter(([k]) => !LIMITS.test(k)))).toEqual({
      SITE: "https://booking-assistant.hariharanmohan.com", CHAT_PROVIDER: "workers-ai", CHAT_MODEL: "@cf/google/gemma-4-26b-a4b-it",
      EMBED_PROVIDER: "workers-ai", EMBED_MODEL: "@cf/baai/bge-m3", BOT_CHECK: "turnstile", TURNSTILE_SITEKEY: expect.stringMatching(/^0x4[\w-]{15,}$/),
      // The staff page's sign-in. In the public copy both are empty, so it has no staff page until its owner sets one up.
      ACCESS_TEAM_DOMAIN: skip ? "" : expect.stringMatching(/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/), ACCESS_AUD: skip ? "" : expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(local.vars).not.toHaveProperty("ACCESS_AUD");
  });
  it("answers at the agreed address and nowhere else", () => {
    expect(live.routes).toEqual([{ pattern: "booking-assistant.hariharanmohan.com", custom_domain: true }]);
    expect([live.workers_dev, live.preview_urls, live.observability?.enabled]).toEqual([false, false, false]);
  });
  it.skipIf(skip)("goes to one named account, with a real database behind the same name as the local one", () => {
    expect(live.account_id).toMatch(/^[0-9a-f]{32}$/); expect(live.name).toBe("booking-assistant");
    expect(live.d1_databases.map((d) => [d.binding, d.database_name, d.migrations_dir])).toEqual([["DB", "booking-assistant", "migrations"]]);
    expect(live.d1_databases[0]!.database_id).toMatch(/^(?!0{8})[0-9a-f-]{36}$/); expect(live.ai?.binding).toBe("AI");
  });
  it("keeps the local copy local: a placeholder database and no model binding, so no test can reach the account", () => {
    expect(local.d1_databases[0]!.database_id).toMatch(/^0{8}-/); expect(local.ai).toBeUndefined();
  });
  it("holds no secret", () => { for (const c of [local, live]) for (const name of ["VISITOR_SECRET", "TURNSTILE_SECRET", "CHECK_KEY", "WA_APP_SECRET", "WA_TOKEN", "WA_VERIFY_TOKEN"]) expect(c.vars).not.toHaveProperty(name); });
});

describe("the daily check's workflow", () => {
  it.skipIf(skip)("runs once a day at an odd minute, against the live address, and holds only the name of its key", () => {
    const w = readFileSync(".github/workflows/daily-check.yml", "utf8");
    expect(w).toMatch(/cron: '\d?[13579] \d{1,2} \* \* \*'/); expect(w).toContain(`DEMO_URL: ${live.vars.SITE}\n`);
    expect(w.match(/CHECK_KEY: .*/g)).toEqual(["CHECK_KEY: ${{ secrets.CHECK_KEY }}"]); expect(w).toMatch(/permissions:\n  contents: read\n/);
  });
});
