import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { q, one, kvGet, kvSet } from "./db";
import { getRubrics } from "./rubrics";

export interface SourcesCfg { rss: { id: string; name: string; kind: string; url: string }[]; edgar: { forms: string[]; feed: string }; alpaca_news: { limit: number }; finnhub: { enabled: boolean } }
export interface Universe { benchmark: string; index_proxies: string[]; sectors: Record<string, { etf: string; stocks: string[] }>; macro_map: Record<string, { plus: string[]; minus: string[] }> }
let su: SourcesCfg | null = null, un: Universe | null = null;
export const sourcesCfg = (): SourcesCfg => (su ??= YAML.parse(fs.readFileSync(path.join(process.cwd(), "config", "sources.yaml"), "utf8")) as SourcesCfg);
export const universe = (): Universe => (un ??= YAML.parse(fs.readFileSync(path.join(process.cwd(), "config", "universe.yaml"), "utf8")) as Universe);
export const SECTOR_ETFS = () => Object.fromEntries(Object.entries(universe().sectors).map(([k, v]) => [k, v.etf]));
export function sectorOf(ticker: string): string | null { for (const [s, v] of Object.entries(universe().sectors)) if (v.stocks.includes(ticker)) return s; return null; }
export const allUniverseTickers = () => Object.values(universe().sectors).flatMap((s) => s.stocks);

/** Kind -> rubric prior key (rubrics.yaml: source_prior_trust). */
export const KIND_PRIOR: Record<string, string> = { sec_edgar: "sec_edgar", official_macro: "official_macro", company_ir: "company_ir", alpaca_news: "alpaca_news", financial_rss: "financial_rss", aggregator_social: "aggregator_social" };
export const priorFor = (kind: string) => getRubrics().source_prior_trust[KIND_PRIOR[kind] ?? "aggregator_social"] ?? 0.3;

/** Learned trust for a source (optionally within a news category). Falls back to the prior; the learned value only overrides it by > ±0.10 after >= 3 closed trades (rubrics 2.13). */
export async function trustOf(source: string, kind: string, category?: string | null): Promise<number> {
  const prior = priorFor(kind), L = getRubrics().learning;
  const row = await one<{ learned: number; closed: number }>("select learned, closed from source_trust where source=$1 and category=$2", [source, category ?? "*"]);
  const overall = await one<{ learned: number; closed: number }>("select learned, closed from source_trust where source=$1 and category='*'", [source]);
  const pick = row && row.closed >= 1 ? row : overall;
  if (!pick) return prior;
  const v = Number(pick.learned);
  return pick.closed >= L.min_closed_trades_before_override ? v : Math.min(prior + L.max_drift_before_evidence, Math.max(prior - L.max_drift_before_evidence, v));
}
export async function ensureTrustRows() {
  const known = [["Alpaca News", "alpaca_news"], ["SEC EDGAR", "sec_edgar"], ["CNBC", "financial_rss"], ["MarketWatch", "financial_rss"], ["Yahoo Finance", "financial_rss"], ["Federal Reserve", "official_macro"], ["BLS", "official_macro"], ["EIA", "official_macro"], ["Finnhub", "alpaca_news"]];
  for (const [s, k] of known) { const p = priorFor(k); await q("insert into source_trust(source, category, prior, learned) values($1,'*',$2,$2) on conflict do nothing", [s, p]); }
}

/** Per-source failure tracking (kv). After BACKOFF_AFTER consecutive failures a source is skipped for BACKOFF_MS. */
export const BACKOFF_AFTER = 3, BACKOFF_MS = 15 * 60e3;
export interface SourceHealth { fails: number; lastError?: string; lastOkAt?: number; lastFailAt?: number; skipUntil?: number }
const hk = (id: string) => `ingest:src:${id}`;
export async function sourceHealth(id: string): Promise<SourceHealth> { return (await kvGet<SourceHealth>(hk(id)).catch(() => null)) ?? { fails: 0 }; }
export async function sourceInBackoff(id: string, now = Date.now()): Promise<boolean> { const h = await sourceHealth(id); return !!h.skipUntil && h.skipUntil > now; }
export async function recordSourceOk(id: string, now = Date.now()): Promise<void> { const h = await sourceHealth(id); if (h.fails === 0 && !h.skipUntil) return; await kvSet(hk(id), { fails: 0, lastOkAt: now }).catch(() => {}); }
export async function recordSourceFail(id: string, error: string, now = Date.now()): Promise<SourceHealth> {
  const prev = await sourceHealth(id); const fails = prev.fails + 1;
  const h: SourceHealth = { ...prev, fails, lastError: error.slice(0, 200), lastFailAt: now, skipUntil: fails >= BACKOFF_AFTER ? now + BACKOFF_MS : undefined };
  await kvSet(hk(id), h).catch(() => {}); return h;
}
/** Health of every known source, for status pages (reads kv only). */
export async function allSourceHealth(): Promise<Record<string, SourceHealth>> {
  const rows = await q<{ k: string; v: SourceHealth }>("select k, v from kv where k like 'ingest:src:%'").catch(() => []);
  return Object.fromEntries(rows.map((r) => [r.k.slice("ingest:src:".length), r.v]));
}
