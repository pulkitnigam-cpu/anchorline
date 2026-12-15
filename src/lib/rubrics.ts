import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { z } from "zod";

export interface Tier { min: number; max: number; pct?: number; r?: number }
export interface Rubrics {
  version: number;
  gates: { event_min: number; sector_min: number; stock_min: number; trade_entry_default: number; trade_absolute_floor: number; min_source_trust_for_trigger: number; sole_trigger_trust_floor: number; pace_threshold_step_per_trade_behind: number };
  weights: { event: Record<string, number>; sector: Record<string, number>; stock: Record<string, number>; trade: Record<string, number> };
  novelty_age_minutes: Record<string, number>;
  sector_price_confirmation_D_pct: { range: string; score: string | number }[];
  stock_scoring: any;
  sizing: { tiers: Tier[]; hard_cap_per_stock_pct: number; risk_per_trade_pct: number; cash_buffer_pct: number; max_sector_pct: number; max_open_positions: number; max_new_money_per_day_pct: number; daily_loss_circuit_breaker_pct: number; new_positions_per_sector_max: number };
  price_plan: any;
  short: any;
  exposure: { max_gross_pct: number };
  exits: { target_exit_day: number; hard_exit_day: number; day3_start_after_open_min: number; final_sweep_minutes_before_close: number; confirm_flat_minutes_before_close: number };
  learning: { eta: number; trust_min: number; trust_max: number; win_threshold_pct: number; min_closed_trades_before_override: number; max_drift_before_evidence: number };
  source_prior_trust: Record<string, number>;
}

const weightsSum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const schema = z.object({
  version: z.number(), gates: z.object({ event_min: z.number(), sector_min: z.number(), stock_min: z.number(), trade_entry_default: z.number(), trade_absolute_floor: z.number() }).passthrough(),
  weights: z.object({ event: z.record(z.string(), z.number()), sector: z.record(z.string(), z.number()), stock: z.record(z.string(), z.number()), trade: z.record(z.string(), z.number()) }),
  sizing: z.object({ tiers: z.array(z.object({ min: z.number(), max: z.number(), pct: z.number() })), hard_cap_per_stock_pct: z.number() }).passthrough(),
  price_plan: z.any(), short: z.any(), exposure: z.object({ max_gross_pct: z.number() }), exits: z.any(), learning: z.any(), source_prior_trust: z.record(z.string(), z.number()),
}).passthrough();

let cache: Rubrics | null = null;
export function parseRubrics(text: string): Rubrics {
  const raw = YAML.parse(text);
  const r = schema.parse(raw) as unknown as Rubrics;
  for (const k of ["event", "sector", "stock", "trade"] as const) {
    if (Math.abs(weightsSum(r.weights[k]) - 1) > 1e-6) throw new Error(`rubrics.yaml: weights.${k} must sum to 1`);
  }
  return r;
}
/** Typed loader — every threshold/weight in the code base comes from here (config/rubrics.yaml). */
export function getRubrics(): Rubrics {
  if (!cache) cache = parseRubrics(fs.readFileSync(path.join(process.cwd(), "config", "rubrics.yaml"), "utf8"));
  return cache;
}
export function rubricsRaw(): Record<string, unknown> { return YAML.parse(fs.readFileSync(path.join(process.cwd(), "config", "rubrics.yaml"), "utf8")); }
export function tierFor(tiers: Tier[], score: number): Tier | null { return tiers.find((t) => score >= t.min && score <= t.max) ?? null; }
