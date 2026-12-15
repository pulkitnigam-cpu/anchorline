// 4. STOCK SELECTOR — ranks candidates, Stock Score (gate 3), eligibility for shorts, price-plan inputs.
import { alpaca } from "../alpaca";
import { dailyBars, snaps, techFrom, sectorEtfStats, type Tech } from "./market";
import { stockScore, type ExposureBucket, type StockResult } from "../scoring";
import { getConfig } from "../config";
import { universe, sectorOf } from "../sources";
import { earningsWithin } from "../earnings";
import type { Side } from "../types";
import type { ShortAsset } from "../risk";

export interface Candidate { ticker: string; sector: string; tech: Tech; result: StockResult; exposure: ExposureBucket; earningsInWindow: boolean | null; asset?: ShortAsset; tradable: boolean; rejected: string | null }

export async function rankCandidates(opts: { side: Side; sector: string; named: { ticker: string; exposure: ExposureBucket }[]; scope: string; materiality: number; earningsIsTheNews: boolean; maxHoldDays: number }): Promise<Candidate[]> {
  const cfg = await getConfig(); const u = universe(); const etf = u.sectors[opts.sector]?.etf; const stats = await sectorEtfStats(); const etfRet20 = stats[etf]?.ret20 ?? 0;
  const pool = opts.scope === "COMPANY" ? opts.named : [...opts.named, ...u.sectors[opts.sector].stocks.filter((s) => !opts.named.some((n) => n.ticker === s)).map((s) => ({ ticker: s, exposure: "20_50pct" as ExposureBucket }))];
  const symbols = pool.map((p) => p.ticker).slice(0, 25);
  const [bars, sn] = await Promise.all([dailyBars(symbols), snaps(symbols)]);
  const out: Candidate[] = [];
  for (const p of pool.slice(0, 25)) {
    const tech = techFrom(bars[p.ticker] ?? [], sn[p.ticker], cfg.iex_volume_scale);
    if (!tech) continue;
    const earn = await earningsWithin(p.ticker, opts.maxHoldDays);
    const moveSince = tech.dayChangePct;
    const result = stockScore({ side: opts.side, exposure: p.exposure, price: tech.price, sma20: tech.sma20, ret5: tech.ret5, ret20: tech.ret20, volRatio: tech.volRatio, rsi: tech.rsi, sectorRet20: etfRet20, avgVolume: tech.avgVolume, spreadPct: tech.spreadPct, moveSinceNewsPct: moveSince, materiality: opts.materiality, atrPct: tech.atrPct, earningsInWindow: earn === true, earningsIsTheNews: opts.earningsIsTheNews });
    let tradable = true, asset: ShortAsset | undefined, rejected: string | null = result.reject;
    if (opts.side === "SHORT" || !rejected) {
      try {
        const a = await alpaca.asset(p.ticker); tradable = a.tradable && a.status === "active";
        if (!tradable) rejected ??= "not tradable on Alpaca";
        if (opts.side === "SHORT") {
          const up20 = tech.ret20;
          asset = { shortable: a.shortable, easyToBorrow: a.easy_to_borrow, price: tech.price, avgDollarVolume: tech.avgVolume * tech.price, downTodayPct: Math.max(0, -tech.dayChangePct), up20dPct: Math.max(0, up20), atrPct: tech.atrPct, earningsInWindow: earn !== false && !opts.earningsIsTheNews };
        }
      } catch { tradable = false; rejected ??= "asset lookup failed"; }
    }
    out.push({ ticker: p.ticker, sector: sectorOf(p.ticker) ?? opts.sector, tech, result, exposure: p.exposure, earningsInWindow: earn, asset, tradable, rejected });
  }
  return out.sort((a, b) => b.result.score - a.result.score);
}
