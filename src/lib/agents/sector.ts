// 3. SECTOR STRATEGIST — maps events → sector(s), checks ETF reaction vs SPY, Sector Score (gate 2). ETFs are SIGNALS ONLY (never traded).
import { sectorEtfStats, snaps } from "./market";
import { sectorScore } from "../scoring";
import { getRubrics } from "../rubrics";
import { universe } from "../sources";
import type { Side } from "../types";

export async function assessSector(sector: string, side: Side, eventScore: number, newsDirectionMatches: boolean) {
  const u = universe(); const etf = u.sectors[sector]?.etf; const stats = await sectorEtfStats();
  const e = stats[etf], spy = stats[u.benchmark];
  if (!e || !spy) return { ok: false as const, reason: "ETF/SPY data unavailable — no trade on missing data", etf };
  const dir = side === "SHORT" ? -1 : 1;
  const D = dir * (e.dayChangePct - spy.dayChangePct); // reaction since the news ≈ today's move vs SPY (pre-market = latest vs prev close)
  const rs5 = dir * (e.ret5 - spy.ret5), rs20 = dir * (e.ret20 - spy.ret20);
  const syms = u.sectors[sector].stocks; const sn = await snaps(syms);
  const moves = syms.map((s) => { const p = sn[s]; const pc = p?.prevDailyBar?.c; const last = p?.latestTrade?.p ?? p?.dailyBar?.c; return pc && last ? ((last - pc) / pc) * 100 : null; }).filter((x): x is number => x !== null);
  const breadth = moves.length ? (moves.filter((m) => dir * m > 0).length / moves.length) * 100 : 50;
  const r = sectorScore({ newsAlignment: newsDirectionMatches ? eventScore : 0, D, rs5, rs20, breadthPct: breadth });
  const note = `${etf} ${e.dayChangePct >= 0 ? "+" : ""}${e.dayChangePct.toFixed(2)}% vs SPY ${spy.dayChangePct >= 0 ? "+" : ""}${spy.dayChangePct.toFixed(2)}% (${side === "SHORT" ? "falling" : "rising"} relative = ${D.toFixed(2)} pts in trade direction); breadth ${breadth.toFixed(0)}%${r.pricedIn ? " — already priced in" : ""}`;
  const min = getRubrics().gates.sector_min;
  return { ok: true as const, etf, score: r.score, parts: r.parts, pricedIn: r.pricedIn, note, passes: r.score >= min, etfReturnPct: e.dayChangePct, spyReturnPct: spy.dayChangePct };
}
