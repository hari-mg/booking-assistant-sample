// Cloudflare's own models from a script on this Mac, through the settings the demo online has. It uses the account's free daily allowance.
// The database here is an empty local one: only the AI models are the real ones.
import { getPlatformProxy } from "wrangler";
export async function cloudflare(): Promise<{ vars: Record<string, unknown>; close(): Promise<void> }> {
  const here = await getPlatformProxy<Record<string, unknown>>({ configPath: "wrangler.jsonc", environment: "production", persist: false });
  return { vars: here.env, close: () => here.dispose() };
}
