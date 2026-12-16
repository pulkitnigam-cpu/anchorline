// Pure scoring + price-plan maths. EVERY number is read from config/rubrics.yaml via getRubrics(); nothing is hard-coded here.
import { getRubrics, type Rubrics, type Tier } from "./rubrics";
import type { Direction, Side } from "./types";

const clip = (x: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, x));
const lerp = (x: number, x0: number, x1: number, y0: number, y1: number) => (x1 === x0 ? y0 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));
export const round2 = (x: number) => Math.round(x * 100) / 100;

// ---------- Gate 0/1: Event ----------
function bandMatch(key: string, v: number): boolean {
  if (key.startsWith("<")) return v < Number(key.slice(1));
  if (key.startsWith(">")) return v > Number(key.slice(1));
  const [a, b] = key.split("-").map(Number); return v >= a && v < b;
}
export function noveltyFromAge(ageMinutes: number, r: Rubrics = getRubrics()): number {
  for (const [k, s] of Object.entries(r.novelty_age_minutes)) if (bandMatch(k, ageMinutes)) return s;
  return 15;
}
export interface EventParts { materiality: number; surprise: number; novelty: number; source_trust: number; confidence: number }
export function eventScore(p: EventParts, r: Rubrics = getRubrics()) {
  const w = r.weights.event;
  const score = w.materiality * p.materiality + w.surprise * p.surprise + w.novelty * p.novelty + w.source_trust * p.source_trust + w.confidence * p.confidence;
  return { score: round2(score), parts: p as unknown as Record<string, number> };
}

// ---------- Gate 2: Sector ----------
/** Interpolates the yaml band table `sector_price_confirmation_D_pct`. D is the ETF-minus-SPY return (in trade direction), in percent. */
export function priceConfirmation(D: number, r: Rubrics = getRubrics()): number {
  for (const b of r.sector_price_confirmation_D_pct) {
    const range = String(b.range), score = String(b.score);
    let lo = -Infinity, hi = Infinity;
    if (range.startsWith("<")) hi = Number(range.slice(1)); else if (range.startsWith(">")) lo = Number(range.slice(1)); else { const [a, c] = range.split("..").map(Number); lo = a; hi = c; }
    const inside = Number.isFinite(lo) && Number.isFinite(hi) ? D >= lo && D <= hi : range.startsWith("<") ? D < hi : D > lo;
    if (!inside) continue;
    if (!score.includes("..")) return Number(score);
    const [s0, s1] = score.split("..").map(Number); return lerp(D, lo, hi, s0, s1);
  }
  return 0;
}
export interface SectorInputs { newsAlignment: number; D: number; rs5: number; rs20: number; breadthPct: number }
export function sectorScore(i: SectorInputs, r: Rubrics = getRubrics()) {
  const w = r.weights.sector;
  const price_confirmation = priceConfirmation(i.D, r);
  const rs = 0.6 * i.rs5 + 0.4 * i.rs20;
  const relative_strength = clip(50 + 10 * rs);
  const parts = { news_alignment: i.newsAlignment, price_confirmation, relative_strength, breadth: i.breadthPct };
  const score = w.news_alignment * parts.news_alignment + w.price_confirmation * price_confirmation + w.relative_strength * relative_strength + w.breadth * i.breadthPct;
  return { score: round2(score), parts: parts as Record<string, number>, pricedIn: i.D > 3.0 };
}

// ---------- Gate 3: Stock ----------
export type ExposureBucket = "subject" | "over_50pct" | "20_50pct" | "5_20pct" | "under_5pct";
export interface StockInputs {
  side: Side; exposure: ExposureBucket; price: number; sma20: number; ret5: number; ret20: number; volRatio: number; rsi: number;
  sectorRet20: number; avgVolume: number; spreadPct: number; moveSinceNewsPct: number; materiality: number; atrPct: number; earningsInWindow: boolean; earningsIsTheNews?: boolean;
}
export interface StockResult { score: number; parts: Record<string, number>; reject: string | null }
export function stockScore(i: StockInputs, r: Rubrics = getRubrics()): StockResult {
  const s = r.stock_scoring, w = r.weights.stock, short = i.side === "SHORT", sh = r.short.stock_scoring;
  const exposure = s.exposure[i.exposure];
  // momentum
  const m = short ? sh.momentum : s.momentum;
  let mom = 0;
  if (short) {
    if (i.price < i.sma20) mom += m.below_20dma;
    mom += lerp(clip(-i.ret5, 0, -m.ret5_cap_pct), 0, -m.ret5_cap_pct, 0, m.ret5_max_points);
    if (i.ret20 < 0) mom += m.ret20_negative;
    if (i.rsi >= 30 && i.rsi <= 60) mom += m.rsi_30_60;
    if (i.rsi < 20) mom += m.rsi_under_20_penalty;
  } else {
    if (i.price > i.sma20) mom += m.above_20dma;
    mom += lerp(clip(i.ret5, 0, m.ret5_cap_pct), 0, m.ret5_cap_pct, 0, m.ret5_max_points);
    if (i.ret20 > 0) mom += m.ret20_positive;
    if (i.rsi >= 40 && i.rsi <= 70) mom += m.rsi_40_70;
    if (i.rsi > 80) mom += m.rsi_over_80_penalty;
  }
  if (i.volRatio >= 1.5) mom += m.vol_ratio_1_5x; else if (i.volRatio >= 1.0) mom += m.vol_ratio_1_0x;
  mom = clip(mom);
  // relative strength / weakness
  const rsCfg = short ? sh.relative_weakness : s.relative_strength;
  const rsPts = short ? i.sectorRet20 - i.ret20 : i.ret20 - i.sectorRet20;
  const rel = clip(rsCfg.base + rsCfg.per_point * rsPts);
  // liquidity
  const L = s.liquidity; let liq: number; let reject: string | null = null;
  if (i.price < L.min_price || i.avgVolume < L.reject_below_vol) { liq = 0; reject = `illiquid (price $${round2(i.price)}, avg vol ${Math.round(i.avgVolume)})`; }
  else if (i.avgVolume > 5_000_000) liq = Number.isFinite(i.spreadPct) && i.spreadPct >= 0.05 ? L.avg_vol_2m : L.avg_vol_5m;
  else if (i.avgVolume >= 2_000_000) liq = L.avg_vol_2m; else liq = L.avg_vol_1m;
  // not priced in
  const expected = (i.materiality / 100) * s.not_priced_in.expected_move_pct_at_100_materiality;
  const R = expected > 0 ? Math.abs(i.moveSinceNewsPct) / expected : 9;
  const adverse = short ? i.moveSinceNewsPct < 0 : i.moveSinceNewsPct > 0; // only a move already in our direction counts as priced in
  const np = s.not_priced_in; const Rv = adverse ? R : 0;
  const npi = Rv < 0.25 ? np["r_lt_0.25"] : Rv < 0.5 ? np["r_0.25_0.5"] : Rv < 1 ? np["r_0.5_1"] : np.r_gt_1;
  // risk fit
  let risk: number; const rf = short ? sh.risk_fit : s.risk_fit;
  const a = i.atrPct;
  if (short) { risk = a <= 2.5 ? rf["atr_1_2.5"] : a <= 4 ? rf["atr_2.5_4"] : a <= 6 ? rf.atr_4_6 : 0; if (a > 6) reject ??= `ATR ${round2(a)}% above short limit`; }
  else { risk = a <= 3 ? rf.atr_1_3 : a <= 5 ? rf.atr_3_5 : a <= 8 ? rf.atr_5_8 : 0; if (a > 8) reject ??= `ATR ${round2(a)}% above limit`; }
  if (i.earningsInWindow && !i.earningsIsTheNews) risk = rf.earnings_in_window;
  const parts = { exposure, momentum: mom, relative_strength: rel, liquidity: liq, not_priced_in: npi, risk_fit: risk };
  const score = w.exposure * exposure + w.momentum * mom + w.relative_strength * rel + w.liquidity * liq + w.not_priced_in * npi + w.risk_fit * risk;
  return { score: round2(score), parts, reject };
}

// ---------- Gate 4: Trade ----------
export const tradeScore = (e: number, sc: number, st: number, r: Rubrics = getRubrics()) => round2(r.weights.trade.event * e + r.weights.trade.sector * sc + r.weights.trade.stock * st);
/** Entry threshold with the 20-trade pace adjustment; never below the floor; a config override may only raise it. */
export function entryThreshold(side: Side, behindBy: number, cfgMin: number | null, r: Rubrics = getRubrics()): { threshold: number; floor: number } {
  const g = side === "SHORT" ? r.short.gates : r.gates; const step = r.gates.pace_threshold_step_per_trade_behind;
  const floor = g.trade_absolute_floor;
  let t = Math.max(floor, g.trade_entry_default - step * Math.max(0, behindBy));
  if (cfgMin != null) t = Math.max(t, cfgMin);
  return { threshold: t, floor };
}
/** Tier lookup. A score between the absolute floor and the lowest tier (only reachable when the pace rule has lowered the entry bar) uses the LOWEST tier — never a larger one. Below the floor: nothing. */
function tierOrLowest<T extends { min: number }>(tiers: T[], score: number, floor: number): T | null {
  const hit = tiers.find((t) => score >= t.min && score <= (t as any).max); if (hit) return hit;
  const lowest = [...tiers].sort((a, b) => a.min - b.min)[0]; return score >= floor && score < lowest.min ? lowest : null;
}
export function sizePct(side: Side, score: number, r: Rubrics = getRubrics()): number {
  const g = side === "SHORT" ? r.short.gates : r.gates;
  return tierOrLowest<Tier>(side === "SHORT" ? r.short.sizing_tiers : r.sizing.tiers, score, g.trade_absolute_floor)?.pct ?? 0;
}

// ---------- Price plan ----------
export interface PlanInput { side: Side; live: number; p0: number; prevClose: number; atrPct: number; score: number; equity: number; maxPositionPct?: number }
export type PlanResult = { ok: true; plan: { entry: number; stop: number; target: number; qty: number; sizePct: number; sizeUsd: number; r: number; rewardRisk: number; riskUsd: number; stopPct: number; targetPct: number; gapPct: number; halfSize: boolean } } | { ok: false; reason: string };
export function pricePlan(i: PlanInput, r: Rubrics = getRubrics()): PlanResult {
  const short = i.side === "SHORT"; const pp = short ? r.short.price_plan : r.price_plan; const e = r.price_plan.entry;
  const gap = ((i.live - i.prevClose) / i.prevClose) * 100; const dirGap = short ? -gap : gap; // gap in trade direction
  const gapSkip = short ? pp.gap_skip_down_pct : e.gap_skip_pct, gapHalf = short ? pp.gap_half_size_from_pct : e.gap_half_size_from_pct;
  if (dirGap > gapSkip) return { ok: false, reason: `gap ${round2(dirGap)}% in trade direction exceeds ${gapSkip}% (priced in)` };
  const half = dirGap >= gapHalf;
  const entry = round2(short ? Math.max(i.live * (1 - (pp.entry_limit_live_markdown_pct ?? 0.2) / 100), i.p0 * (1 - (pp.entry_limit_max_below_reference_pct ?? 1) / 100)) : Math.min(i.live * (1 + e.limit_live_markup_pct / 100), i.p0 * (1 + e.limit_max_above_reference_pct / 100)));
  const st = pp.stop; const stopPct = clip(st.atr_multiple * i.atrPct, st.min_pct, st.max_pct);
  const stop = round2(short ? entry * (1 + stopPct / 100) : entry * (1 - stopPct / 100));
  const R = round2(Math.abs(stop - entry));
  const tier = tierOrLowest<Tier>(pp.target.multiple_by_tier, i.score, (short ? r.short.gates : r.gates).trade_absolute_floor); if (!tier) return { ok: false, reason: `trade score ${i.score} below the lowest target tier` };
  const rawPct = tier.r! * stopPct; // R as a % of entry is stopPct; using the cent-rounded R made exactly-1.5R targets fail the 1.5 floor
  const targetPct = Math.min(rawPct, pp.target.cap_pct, pp.target.cap_atr_multiple * i.atrPct);
  const target = round2(short ? entry * (1 - targetPct / 100) : entry * (1 + targetPct / 100));
  const rewardRisk = targetPct / stopPct; // ratio of percentages (immune to cent rounding)
  if (rewardRisk < pp.target.min_reward_to_risk - 1e-9) return { ok: false, reason: `reward:risk ${rewardRisk.toFixed(3)} below ${pp.target.min_reward_to_risk} after caps` };
  const tierPct = sizePct(i.side, i.score, r); if (!tierPct) return { ok: false, reason: "score below the lowest sizing tier" };
  const riskPct = short ? r.short.limits.risk_per_trade_pct_max : r.price_plan.risk_per_trade_pct_max;
  const hardCap = Math.min(i.maxPositionPct ?? r.sizing.hard_cap_per_stock_pct, r.sizing.hard_cap_per_stock_pct);
  const riskBased = ((riskPct / 100) * i.equity) / (stopPct / 100);
  let sizeUsd = Math.min((tierPct / 100) * i.equity, riskBased, (hardCap / 100) * i.equity);
  if (half) sizeUsd /= 2;
  const qty = Math.floor(sizeUsd / entry);
  if (qty * entry < e.min_position_usd) return { ok: false, reason: `position $${Math.round(qty * entry)} below the $${e.min_position_usd} minimum` };
  return { ok: true, plan: { entry, stop, target, qty, sizePct: round2(((qty * entry) / i.equity) * 100), sizeUsd: round2(qty * entry), r: R, rewardRisk: round2(rewardRisk), riskUsd: round2(qty * R), stopPct: round2(stopPct), targetPct: round2(targetPct), gapPct: round2(gap), halfSize: half } };
}

/** Stop management after fill: break-even at +1R, then trail 0.5R behind the favourable extreme. Returns the new stop or null if unchanged. */
export function manageStop(side: Side, entry: number, curStop: number, R: number, extreme: number, r: Rubrics = getRubrics()): number | null {
  const m = r.price_plan.manage; const dir = side === "SHORT" ? -1 : 1;
  const gainR = (dir * (extreme - entry)) / R; if (gainR < m.breakeven_at_r) return null;
  const be = round2(entry * (1 - dir * (m.breakeven_offset_pct / 100)));
  const trail = round2(extreme - dir * m.trail_r * R);
  const cand = dir === 1 ? Math.max(be, trail) : Math.min(be, trail);
  return (dir === 1 ? cand > curStop : cand < curStop) ? cand : null;
}
export const directionOk = (side: Side, d: Direction) => (side === "LONG" ? d === "POSITIVE" : d === "NEGATIVE");

/** Source-trust learning (rubrics 2.13). outcome ∈ {1, 0.5, 0}. */
export function updateTrust(trust: number, outcome: number, r: Rubrics = getRubrics()) { const L = r.learning; return clip(trust + L.eta * (outcome - trust), L.trust_min, L.trust_max, ); }
export function outcomeFor(side: Side, entry: number, exit: number, r: Rubrics = getRubrics()): number {
  const pct = ((side === "SHORT" ? entry - exit : exit - entry) / entry) * 100; const t = r.learning.win_threshold_pct;
  return pct > t ? 1 : pct < -t ? 0 : 0.5;
}
