import { alpaca } from "../alpaca";
import { q } from "../db";
import { sectorOf } from "../sources";
import type { PortfolioCtx } from "../risk";
import { etDate } from "../time";

export async function portfolioCtx(): Promise<PortfolioCtx & { lastEquity: number }> {
  const [acct, pos] = await Promise.all([alpaca.account(), alpaca.positions()]);
  const equity = Number(acct.equity), last = Number(acct.last_equity) || equity;
  const today = etDate();
  const nm = await q<{ n: string }>("select coalesce(sum(qty*coalesce(entry, (plan->>'entry')::numeric)),0) n from trades where (opened_at::date = $1::date or (status='PENDING' and created_at::date = $1::date)) and status <> 'CANCELLED'", [today]);
  return {
    equity, lastEquity: last, cash: Number(acct.cash), dayPnlPct: ((equity - last) / last) * 100, newMoneyTodayUsd: Number(nm[0].n),
    positions: pos.map((p) => ({ symbol: p.symbol, side: p.side === "short" ? "SHORT" as const : "LONG" as const, marketValue: Math.abs(Number(p.market_value)), sector: sectorOf(p.symbol) ?? "Unknown" })),
  };
}
