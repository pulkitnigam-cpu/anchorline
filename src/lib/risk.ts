// RISK OFFICER — veto power. Pure function: enforces the hard constraints H1, H3, H5, H6 (+ short rules, caps) in code.
// Any order that fails any check is blocked (or resized to fit) and logged. Numbers come from rubrics.yaml + config.
import { getRubrics, type Rubrics } from "./rubrics";
import type { Config } from "./config";
import type { RiskCheck, Side } from "./types";
import { assertPaperOnly, SafetyError } from "./env";

export interface OrderIntent {
  ticker: string; sector: string; side: Side; qty: number; limit: number; stop: number; target: number;
  newsEventId: number | null; news: { url: string; headline: string; publishedAt: string; source: string; trust: number } | null;
  tradeScore: number; atrPct: number;
}
export interface HeldPosition { symbol: string; side: Side; marketValue: number; sector: string }
export interface ShortAsset { shortable: boolean; easyToBorrow: boolean; price: number; avgDollarVolume: number; downTodayPct: number; up20dPct: number; atrPct: number; earningsInWindow: boolean }
export interface PortfolioCtx {
  equity: number; cash: number; positions: HeldPosition[]; newMoneyTodayUsd: number; dayPnlPct: number; asset?: ShortAsset;
  env?: NodeJS.ProcessEnv;
}
export interface RiskResult { approved: boolean; qty: number; resized: boolean; checks: RiskCheck[]; blockedBy: string[] }

const SHORT_SLIPPAGE = 1.03; // Alpaca checks short orders against a price ~3% above the ask (brief H6)

export function riskCheck(o: OrderIntent, c: PortfolioCtx, cfg: Config, r: Rubrics = getRubrics()): RiskResult {
  const checks: RiskCheck[] = [];
  const blocked: string[] = [];
  const add = (id: string, label: string, passed: boolean, detail: string) => {
    checks.push({ id, label, passed, detail });
    if (!passed) blocked.push(id);
  };
  const short = o.side === "SHORT";
  const eq = c.equity;
  const px = o.limit;
  const pct = (usd: number) => (usd / eq) * 100;

  // H1 — paper only
  try {
    assertPaperOnly(c.env ?? process.env);
    add("paper_only", "Paper account only", true, "endpoint = paper-api.alpaca.markets");
  } catch (e) {
    add("paper_only", "Paper account only", false, (e as SafetyError).message);
  }

  // H3 — a real, checkable news event behind every position
  const n = o.news;
  const newsOk = !!(o.newsEventId && n && /^https?:\/\/\S+/.test(n.url) && n.headline?.trim() && n.source?.trim() && !Number.isNaN(Date.parse(n.publishedAt)));
  add("news_link", "News event with link, headline, time and source stored", newsOk, newsOk ? `event #${o.newsEventId} · ${n!.source}` : "missing news_event_id or incomplete news record");
  add("source_trust", `At least one source with trust ≥ ${r.gates.min_source_trust_for_trigger}`, !!n && n.trust >= r.gates.min_source_trust_for_trigger, n ? `trust ${n.trust.toFixed(2)}` : "no source");

  // config / policy
  add("ticker_allowed", "Ticker not banned", !cfg.banned_tickers.includes(o.ticker), cfg.banned_tickers.includes(o.ticker) ? "banned by instruction" : "ok");
  const secOk = !cfg.banned_sectors.includes(o.sector) && (cfg.allowed_sectors.length === 0 || cfg.allowed_sectors.includes(o.sector));
  add("sector_allowed", "Sector allowed", secOk, secOk ? o.sector : `${o.sector} is banned/not allowed by instruction`);
  if (short) add("shorting_enabled", "Shorting enabled", cfg.shorting_enabled && r.short.enabled, cfg.shorting_enabled ? "enabled" : "disabled by config");
  add("circuit_breaker", `Day P&L above −${r.sizing.daily_loss_circuit_breaker_pct}%`, c.dayPnlPct > -r.sizing.daily_loss_circuit_breaker_pct, `day P&L ${c.dayPnlPct.toFixed(2)}%`);
  add("price_plan_valid", "Stop and target on the correct side of entry", short ? o.stop > px && o.target < px : o.stop < px && o.target > px, `entry ${px} · stop ${o.stop} · target ${o.target}`);
  add("no_duplicate", "No existing position in this ticker", !c.positions.some((p) => p.symbol === o.ticker), "one position per stock");

  // ---- sizing caps: each yields a max notional; qty is resized down to the tightest ----
  const held = c.positions;
  const longMV = held.filter((p) => p.side === "LONG").reduce((a, p) => a + Math.abs(p.marketValue), 0);
  const shortMV = held.filter((p) => p.side === "SHORT").reduce((a, p) => a + Math.abs(p.marketValue), 0);
  const slip = short ? SHORT_SLIPPAGE : 1;
  const hardPct = Math.min(cfg.max_position_pct, r.sizing.hard_cap_per_stock_pct);
  const sideTarget = short ? r.short.limits.max_per_short_pct : 8; // longs target ≤ 8%, shorts ≤ 5% so drift cannot breach 10%
  const grossCap = Math.min(r.exposure.max_gross_pct, 100 - cfg.cash_buffer_pct);
  const riskPct = short ? r.short.limits.risk_per_trade_pct_max : Math.min(cfg.risk_per_trade_pct, r.sizing.risk_per_trade_pct);
  const stopDist = Math.abs(o.stop - px) / px;
  const caps: { id: string; label: string; maxUsd: number; detail: string }[] = [
    { id: "position_cap", label: `Single stock ≤ ${Math.min(hardPct, sideTarget)}% of equity (absolute value)`, maxUsd: (Math.min(hardPct, sideTarget) / 100) * eq, detail: `limit ${Math.min(hardPct, sideTarget)}%` },
    { id: "gross_exposure", label: `Gross exposure (long + short) ≤ ${grossCap}% — no leverage`, maxUsd: ((grossCap / 100) * eq - longMV - shortMV) / slip, detail: `now ${pct(longMV + shortMV).toFixed(1)}%` },
    { id: "cash_buffer", label: `Cash never below ${cfg.cash_buffer_pct}% (no margin)`, maxUsd: short ? Infinity : c.cash - (cfg.cash_buffer_pct / 100) * eq, detail: `cash $${Math.round(c.cash)}` },
    { id: "sector_cap", label: `Sector ≤ ${r.sizing.max_sector_pct}% (long + short)`, maxUsd: (r.sizing.max_sector_pct / 100) * eq - held.filter((p) => p.sector === o.sector).reduce((a, p) => a + Math.abs(p.marketValue), 0), detail: o.sector },
    { id: "daily_new_money", label: `New money today ≤ ${r.sizing.max_new_money_per_day_pct}% of equity`, maxUsd: (r.sizing.max_new_money_per_day_pct / 100) * eq - c.newMoneyTodayUsd, detail: `used $${Math.round(c.newMoneyTodayUsd)}` },
    { id: "risk_per_trade", label: `Risk per trade ≤ ${riskPct}% of equity`, maxUsd: stopDist > 0 ? ((riskPct / 100) * eq) / stopDist : 0, detail: `stop ${(stopDist * 100).toFixed(2)}% away` },
  ];
  if (short) caps.push({ id: "short_book", label: `Short book ≤ ${r.short.limits.max_total_short_pct}% of equity`, maxUsd: (r.short.limits.max_total_short_pct / 100) * eq - shortMV, detail: `now ${pct(shortMV).toFixed(1)}%` });

  let maxQty = o.qty;
  for (const k of caps) {
    const allowed = Math.max(0, Math.floor(k.maxUsd / px));
    const ok = o.qty <= allowed;
    checks.push({ id: k.id, label: k.label, passed: true, detail: ok ? k.detail : `resized to fit: ${k.detail}` });
    if (!ok) maxQty = Math.min(maxQty, allowed);
  }
  const resized = maxQty < o.qty;
  const qty = Math.max(0, maxQty);
  add("min_position", `Position ≥ $${r.price_plan.entry.min_position_usd} after caps`, qty * px >= r.price_plan.entry.min_position_usd, `final $${Math.round(qty * px)}`);
  // post-fill H5/H6 verification on the final size (belt and braces)
  const postAbs = ((qty * px * slip) / eq) * 100;
  add("h5_post_fill", `Post-fill |value| ≤ ${hardPct}% of equity (H5)`, postAbs <= hardPct + 1e-9, `${postAbs.toFixed(2)}%`);
  const postGross = ((longMV + shortMV + qty * px * slip) / eq) * 100;
  add("h6_post_fill", `Post-fill gross ≤ ${r.exposure.max_gross_pct}% (H6)`, postGross <= r.exposure.max_gross_pct + 1e-9, `${postGross.toFixed(1)}%`);
  add("open_positions", `Open positions < ${cfg.max_open_positions}`, held.length < cfg.max_open_positions, `${held.length} open`);

  // ---- short eligibility (all required) ----
  if (short) {
    const a = c.asset;
    const E = r.short.eligibility;
    const L = r.short.limits;
    const nShorts = held.filter((p) => p.side === "SHORT").length;
    add("short_shortable", "Asset shortable and easy-to-borrow", !!a && a.shortable && (!E.require_easy_to_borrow || a.easyToBorrow), a ? `shortable ${a.shortable}, ETB ${a.easyToBorrow}` : "asset data missing");
    add("short_price", `Price ≥ $${E.min_price}`, !!a && a.price >= E.min_price, a ? `$${a.price}` : "missing");
    add("short_liquidity", `Avg dollar volume ≥ $${E.min_avg_dollar_volume / 1e6}M`, !!a && a.avgDollarVolume >= E.min_avg_dollar_volume, a ? `$${(a.avgDollarVolume / 1e6).toFixed(0)}M` : "missing");
    add("short_not_collapsing", `Not down more than ${E.skip_if_down_today_pct}% today`, !!a && a.downTodayPct <= E.skip_if_down_today_pct, a ? `${a.downTodayPct.toFixed(1)}% down` : "missing");
    add("short_squeeze_guard", `Not up more than ${E.skip_if_up_20d_pct}% in 20 days`, !!a && a.up20dPct <= E.skip_if_up_20d_pct, a ? `${a.up20dPct.toFixed(1)}% in 20d` : "missing");
    add("short_atr", `ATR ≤ ${E.atr_max_pct}% of price`, !!a && a.atrPct <= E.atr_max_pct, a ? `${a.atrPct.toFixed(1)}%` : "missing");
    add("short_earnings", "No earnings inside the holding window", !!a && !a.earningsInWindow, a ? (a.earningsInWindow ? "earnings due" : "none due") : "missing");
    add("short_no_long", "No long position in the same stock", !held.some((p) => p.symbol === o.ticker && p.side === "LONG"), "ok");
    add("short_count", `At most ${L.max_open_shorts} open shorts`, nShorts < L.max_open_shorts, `${nShorts} open`);
    add("short_size", `Short ≤ ${L.max_per_short_pct}% of equity`, ((qty * px) / eq) * 100 <= L.max_per_short_pct + 1e-9, `${(((qty * px) / eq) * 100).toFixed(2)}%`);
  }
  return { approved: blocked.length === 0 && qty > 0, qty, resized, checks, blockedBy: blocked };
}

/** True if a position is past its last allowed day (H4). Day 1 = entry day. */
export function mustBeFlat(dayOfHold: number, maxDays: number) {
  return dayOfHold >= maxDays;
}
