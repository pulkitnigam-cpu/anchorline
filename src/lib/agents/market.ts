// Shared market-data helpers for the Sector Strategist and Stock Selector (Alpaca IEX data, cached in kv for a few minutes).
import { alpaca, mid, spreadPct, type Snapshot } from "../alpaca";
import { atr, avgVol, ret, rsi, sma, type Bar } from "../indicators";
import { kvGet, kvSet } from "../db";
import { SECTOR_ETFS, universe } from "../sources";

const TTL_MS = 4 * 60 * 1000;
async function cached<T>(key: string, fn: () => Promise<T>, ttl = TTL_MS): Promise<T> {
  const hit = await kvGet<{ at: number; v: T }>(key); if (hit && Date.now() - hit.at < ttl) return hit.v;
  const v = await fn(); await kvSet(key, { at: Date.now(), v }); return v;
}
const start = (days: number) => new Date(Date.now() - days * 86400e3).toISOString();
export const dailyBars = (symbols: string[]) => cached(`bars:d:${symbols.slice().sort().join(",").slice(0, 120)}:${symbols.length}`, () => alpaca.bars(symbols, "1Day", start(70), undefined, 1000), 30 * 60 * 1000);
export const snaps = (symbols: string[]) => cached(`snap:${symbols.slice().sort().join(",").slice(0, 120)}:${symbols.length}`, () => alpaca.snapshots(symbols), 60 * 1000);

export interface Tech { price: number; prevClose: number; dayChangePct: number; sma20: number; ret5: number; ret20: number; rsi: number; atr: number; atrPct: number; avgVolume: number; volRatio: number; spreadPct: number; bars: Bar[] }
export function techFrom(bars: Bar[], snap?: Snapshot, volScale = 1): Tech | null {
  if (bars.length < 21) return null;
  const closes = bars.map((b) => b.c); const live = mid(snap); const price = Number.isFinite(live) ? live : closes[closes.length - 1];
  const prevClose = snap?.prevDailyBar?.c ?? closes[closes.length - 2] ?? closes[closes.length - 1];
  const a = atr(bars, 14); const todayVol = snap?.dailyBar?.v ?? bars[bars.length - 1].v; const av = avgVol(bars.slice(0, -1), 20) || 1;
  const withLive = [...closes.slice(0, -1), price];
  return { price, prevClose, dayChangePct: ((price - prevClose) / prevClose) * 100, sma20: sma(closes, 20), ret5: ret(withLive, 5), ret20: ret(withLive, 20), rsi: rsi(closes, 14), atr: a, atrPct: (a / price) * 100, avgVolume: av * volScale, volRatio: todayVol / av, spreadPct: spreadPct(snap), bars };
}
export async function sectorEtfStats() {
  const etfs = SECTOR_ETFS(); const syms = [universe().benchmark, ...Object.values(etfs), "QQQ", "DIA"];
  const [bars, sn] = await Promise.all([dailyBars(syms), snaps(syms)]);
  const out: Record<string, Tech | null> = {}; for (const s of syms) out[s] = techFrom(bars[s] ?? [], sn[s]); return out;
}
