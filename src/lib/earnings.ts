// Earnings-in-window check. Uses Finnhub's earnings calendar when a valid key exists; otherwise returns null (UNKNOWN).
// Unknown is treated conservatively: shorts are blocked, longs proceed only when the earnings ARE the news or the name has no known report.
import { env } from "./env";
import { kvGet, kvSet } from "./db";
export async function earningsWithin(ticker: string, days: number): Promise<boolean | null> {
  const key = env("FINNHUB_API_KEY"); if (!key) return null;
  const ck = `earn:${ticker}`; const hit = await kvGet<{ at: number; v: boolean | null }>(ck); if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.v;
  let v: boolean | null = null;
  try {
    const from = new Date().toISOString().slice(0, 10), to = new Date(Date.now() + (days + 2) * 86400e3).toISOString().slice(0, 10);
    const r = await fetch(`https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&symbol=${ticker}&token=${key}`, { signal: AbortSignal.timeout(10000) });
    if (r.ok) { const j: any = await r.json(); v = (j.earningsCalendar ?? []).length > 0; }
  } catch { /* unknown */ }
  await kvSet(ck, { at: Date.now(), v }); return v;
}
