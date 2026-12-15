import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { q, kvGet, kvSet } from "./db";
import { getRubrics } from "./rubrics";

export interface Config {
  pilot_start: string | null; pilot_end: string | null; timezone: string; shorting_enabled: boolean; paper_start_equity: number;
  max_position_pct: number; max_hold_days: number; allowed_sectors: string[]; banned_sectors: string[]; banned_tickers: string[];
  min_trade_score: number | null; risk_per_trade_pct: number; report_time_offset: number; max_open_positions: number; cash_buffer_pct: number;
  target_completed_trades: number; family_share_pct: number; hosting_cost_per_day_usd: number; llm_price_per_mtok: { input: number; output: number }; iex_volume_scale: number; pace_horizon_days: number;
}
export const SECTORS = ["Technology", "Financials", "Health Care", "Energy", "Consumer Discretionary", "Consumer Staples", "Industrials", "Materials", "Utilities", "Real Estate", "Communication Services"] as const;

export function baseConfig(): Config { return YAML.parse(fs.readFileSync(path.join(process.cwd(), "config", "config.yaml"), "utf8")) as Config; }

/** Keys Karthik's email may change, and how each value is validated. Code validates; the LLM only extracts. Invariants (H1, H17) are not in this list and can never be changed. */
type Validator = (v: unknown, cur: Config) => { ok: true; value: unknown } | { ok: false; why: string };
const num = (lo: number, hi: number): Validator => (v) => { const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN; return Number.isFinite(n) && n >= lo && n <= hi ? { ok: true, value: n } : { ok: false, why: `must be a number between ${lo} and ${hi}` }; };
const sectorList: Validator = (v) => { const a = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : null; if (!a) return { ok: false, why: "must be a list" }; const out: string[] = []; for (const s of a) { const m = SECTORS.find((x) => x.toLowerCase() === String(s).trim().toLowerCase()); if (!m) return { ok: false, why: `unknown sector "${s}"` }; out.push(m); } return { ok: true, value: out }; };
const tickerList: Validator = (v) => { const a = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : null; if (!a) return { ok: false, why: "must be a list" }; const out = a.map((s) => String(s).trim().toUpperCase()); return out.every((t) => /^[A-Z.]{1,6}$/.test(t)) ? { ok: true, value: out } : { ok: false, why: "invalid ticker" }; };
export const WHITELIST: Record<string, Validator> = {
  max_position_pct: num(1, 10), // may never exceed the H5 10% cap
  max_hold_days: num(1, 3), // H4: can only shorten, never extend beyond 3
  allowed_sectors: sectorList, banned_sectors: sectorList, banned_tickers: tickerList,
  min_trade_score: (v) => { const floor = getRubrics().gates.trade_absolute_floor; const r = num(floor, 100)(v, null as never); return r; }, // never below the floor
  risk_per_trade_pct: num(0.05, 0.5), report_time_offset: num(-240, -15), max_open_positions: num(1, 10), cash_buffer_pct: num(5, 50),
  shorting_enabled: (v) => (typeof v === "boolean" ? { ok: true, value: v } : v === "true" || v === "false" ? { ok: true, value: v === "true" } : { ok: false, why: "must be true/false" }),
};

export async function getConfig(): Promise<Config> {
  const base = baseConfig();
  const ov = (await kvGet<Partial<Config>>("config_overrides")) ?? {};
  return { ...base, ...ov };
}
export async function applyChange(key: string, raw: unknown, source: string, emailId: number | null, note = ""): Promise<{ ok: boolean; why?: string }> {
  const v = Object.hasOwn(WHITELIST, key) ? WHITELIST[key] : undefined; if (!v) return { ok: false, why: `"${key}" is not a changeable setting` };
  const cur = await getConfig();
  const r = v(raw, cur); if (!r.ok) return { ok: false, why: r.why };
  const ov = (await kvGet<Record<string, unknown>>("config_overrides")) ?? {};
  const old = (cur as unknown as Record<string, unknown>)[key];
  ov[key] = r.value; await kvSet("config_overrides", ov);
  await q("insert into config_history(key, old_value, new_value, source, email_id, note) values($1,$2::jsonb,$3::jsonb,$4,$5,$6)", [key, JSON.stringify(old ?? null), JSON.stringify(r.value), source, emailId, note]);
  return { ok: true };
}
