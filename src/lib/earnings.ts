// Earnings-in-window check. Uses Finnhub's earnings calendar when a valid key exists; otherwise returns null (UNKNOWN).
// Unknown is treated conservatively: shorts are blocked, longs proceed only when the earnings ARE the news or the name has no known report.
import { env, redact } from "./env";
import { kvGet, kvSet } from "./db";
import { log } from "./events";
import { sourceInBackoff, recordSourceOk, recordSourceFail } from "./sources";
const FAIL_TTL = 15 * 60e3, OK_TTL = 6 * 3600e3;
export async function earningsWithin(ticker: string, days: number): Promise<boolean | null> {
  const key = env("FINNHUB_API_KEY"); if (!key) return null;
  const ck = `earn:${ticker}`; const hit = await kvGet<{ at: number; v: boolean | null }>(ck).catch(() => null);
  // a cached UNKNOWN is retried after 15 min (not 6 h) so a transient outage doesn't blind the risk gate all day
  if (hit && Date.now() - hit.at < (hit.v === null ? FAIL_TTL : OK_TTL)) return hit.v;
  if (await sourceInBackoff("finnhub-earnings")) return hit?.v ?? null;
  let v: boolean | null = null;
  try {
    const from = new Date().toISOString().slice(0, 10), to = new Date(Date.now() + (days + 2) * 86400e3).toISOString().slice(0, 10);
    const r = await fetch(`https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&symbol=${encodeURIComponent(ticker)}`, { headers: { "X-Finnhub-Token": key, accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`Finnhub earnings: HTTP ${r.status}`);
    const text = await r.text(); if (!text.trim()) throw new Error("Finnhub earnings: empty body");
    let j: any; try { j = JSON.parse(text); } catch { throw new Error("Finnhub earnings: malformed JSON"); }
    if (!j || typeof j !== "object" || !Array.isArray(j.earningsCalendar)) throw new Error("Finnhub earnings: unexpected response shape");
    v = j.earningsCalendar.length > 0; await recordSourceOk("finnhub-earnings");
  } catch (e) {
    const msg = redact(e instanceof Error ? (e.name === "TimeoutError" ? "Finnhub earnings: timeout" : e.message) : String(e));
    const h = await recordSourceFail("finnhub-earnings", msg).catch(() => null);
    await log("ingest", "warn", `earnings lookup ${ticker} failed (unknown): ${msg}`, { fails: h?.fails }).catch(() => {});
  }
  await kvSet(ck, { at: Date.now(), v }).catch(() => {}); return v;
}
