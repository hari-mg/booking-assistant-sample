// Every limit and switch is config (SPEC 4.9). A missing or odd value stops the Worker with its name, rather than running without a limit.
export interface Config {
  site: string; staffOpen: boolean; botCheck: { sitekey: string; secret: string } | null; visitorSecret: string; checkKey: string; allowedSites: string[];
  dayNeurons: number; checkNeurons: number; typed: number; documentQuestions: number; chars: number; sessions: number; translations: number; rowsPerDay: number; rowsPerVisitor: number; checkRows: number; deskHours: number;
  wa: { appSecret: string; verifyToken: string; phoneNumberId: string; token: string; desk: string; version: string; perSender: number; perDay: number; keepHours: number };
}
export function configOf(env: object): Config {
  const e = env as Record<string, unknown>;
  const str = (name: string) => (typeof e[name] === "string" ? (e[name] as string) : "");
  const need = (name: string) => { if (!str(name)) throw new Error(`${name} is missing`); return str(name); };
  const num = (name: string) => { const v = Number(need(name)); if (!Number.isFinite(v) || v < 0) throw new Error(`${name} is not a number`); return v; };
  const site = need("SITE").replace(/\/$/, "");
  if (!/^https?:\/\/[^/]+$/.test(site)) throw new Error("SITE is not an address such as https://example.com");
  const bot = need("BOT_CHECK");
  if (bot !== "turnstile" && bot !== "off") throw new Error("BOT_CHECK is 'turnstile' or 'off'");
  return {
    site,
    staffOpen: str("STAFF_PAGES") === "demo", // the demo's staff see only their own desk. Anything else is refused until a sign-in check is built (SPEC 8).
    botCheck: bot === "turnstile" ? { sitekey: need("TURNSTILE_SITEKEY"), secret: need("TURNSTILE_SECRET") } : null,
    visitorSecret: need("VISITOR_SECRET"),
    checkKey: str("CHECK_KEY"), // the daily check's own; without it that door stays shut
    allowedSites: str("ALLOWED_SITES").split(/\s+/).filter((s) => /^https?:\/\/[^/;,'"\s]+$/.test(s)),
    dayNeurons: num("DEMO_DAILY_NEURONS") - num("CHECK_RESERVE_NEURONS"), checkNeurons: num("CHECK_RESERVE_NEURONS"),
    typed: num("VISITOR_TYPED"), documentQuestions: num("VISITOR_DOCUMENT_QUESTIONS"), chars: num("MESSAGE_CHARS"), sessions: num("VISITOR_SESSIONS"), translations: num("VISITOR_TRANSLATIONS"),
    rowsPerDay: num("DAILY_ROWS_WRITTEN"), rowsPerVisitor: num("VISITOR_ROWS_WRITTEN"), checkRows: num("CHECK_ROWS_WRITTEN"), deskHours: num("DESK_HOURS"),
    wa: { appSecret: str("WA_APP_SECRET"), verifyToken: str("WA_VERIFY_TOKEN"), phoneNumberId: str("WA_PHONE_NUMBER_ID"), token: str("WA_TOKEN"), desk: str("WA_DESK") || "business", version: str("WA_GRAPH_VERSION") || "v27.0", perSender: num("WA_SENDER_DAILY"), perDay: num("WA_DAILY"), keepHours: num("WA_KEEP_HOURS") },
  };
}
