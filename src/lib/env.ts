// Environment access + H1 (paper only) / H17 (no secrets in logs) guards.
export const PAPER_BASE_URL = "https://paper-api.alpaca.markets"; // hard-coded on purpose (H1)
export const DATA_URL = "https://data.alpaca.markets";

export class SafetyError extends Error {}

/** Mail login: SMTP_USERog / SMTP_PASSog (the system's own mailbox) take precedence when set. */
const PREFERRED: Record<string, string> = { SMTP_USER: "SMTP_USERog", SMTP_PASS: "SMTP_PASSog" };
export function env(name: string, fallback = ""): string {
  const alt = PREFERRED[name]; const a = alt ? (process.env[alt] ?? "").trim() : "";
  return a || (process.env[name] ?? fallback).trim();
}

/** H1: abort if anything other than the paper endpoint / a paper key is configured. */
export function assertPaperOnly(e: NodeJS.ProcessEnv = process.env): void {
  const base = (e.ALPACA_BASE_URL ?? PAPER_BASE_URL).trim().replace(/\/+$/, "").replace(/\/v2$/, "");
  if (base !== PAPER_BASE_URL) throw new SafetyError(`H1 violation: ALPACA_BASE_URL must be ${PAPER_BASE_URL} (paper only)`);
  const key = (e.ALPACA_API_KEY_ID ?? "").trim();
  if (key && !key.startsWith("PK")) throw new SafetyError("H1 violation: a non-paper Alpaca key id was detected (paper keys start with PK)");
  const data = (e.ALPACA_DATA_URL ?? DATA_URL).trim().replace(/\/+$/, "");
  if (data !== DATA_URL) throw new SafetyError("H1 violation: ALPACA_DATA_URL must be " + DATA_URL);
}

/** H17: scrub any known secret value from a string before it is logged or returned. */
export function redact(s: string): string {
  let out = s;
  for (const k of ["ALPACA_API_SECRET_KEY", "ALPACA_API_KEY_ID", "SMTP_PASS", "SMTP_PASSog", "IMAP_PASS", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "FINNHUB_API_KEY", "FINNHUB_SANDBOX_KEY", "CRON_SECRET", "DATABASE_URL", "MARKETAUX_API_TOKEN", "ALPHAVANTAGE_API_KEY"]) {
    const v = process.env[k]; if (v && v.length > 5) out = out.split(v).join("***");
  }
  return out;
}
export const isProd = () => process.env.NODE_ENV === "production" || !!process.env.VERCEL;
