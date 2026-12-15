// 1. INGEST AGENT — fetch, dedupe, timestamp, store. Failures of one source never stop the others (graceful degradation).
import crypto from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { q } from "../db";
import { alpaca } from "../alpaca";
import { env, redact } from "../env";
import { log, tracked } from "../events";
import { sourcesCfg, ensureTrustRows, universe } from "../sources";

export interface RawItem { source: string; kind: string; externalId?: string; headline: string; url: string; summary?: string; tickers?: string[]; publishedAt: Date }
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });
const STOP = new Set("the a an of to in for on and or at by with as is are was be from its it this that after over new says say".split(" "));
export const tokens = (h: string) => new Set(h.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w)));
export const jaccard = (a: Set<string>, b: Set<string>) => { let i = 0; for (const x of a) if (b.has(x)) i++; return a.size + b.size - i === 0 ? 0 : i / (a.size + b.size - i); };
export const dedupeKey = (headline: string) => crypto.createHash("sha1").update([...tokens(headline)].sort().join(" ")).digest("hex");
const strip = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
const arr = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

async function fetchText(url: string, ua = "AnchorlinePilot/1.0 (paper trading research)"): Promise<string> {
  const r = await fetch(url, { headers: { "user-agent": ua, accept: "application/xml,application/atom+xml,text/xml,*/*" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

export async function fromAlpaca(): Promise<RawItem[]> {
  const limit = sourcesCfg().alpaca_news.limit;
  const items = await alpaca.news(limit, undefined, new Date(Date.now() - 36 * 3600e3).toISOString());
  return items.filter((n) => n.url && n.headline).map((n) => ({ source: "Alpaca News", kind: "alpaca_news", externalId: String(n.id), headline: n.headline, url: n.url, summary: n.summary, tickers: n.symbols ?? [], publishedAt: new Date(n.created_at) }));
}
export async function fromRss(): Promise<RawItem[]> {
  const out: RawItem[] = [];
  await Promise.all(sourcesCfg().rss.map(async (f) => {
    try {
      const j = xml.parse(await fetchText(f.url));
      const items = arr(j?.rss?.channel?.item ?? j?.feed?.entry ?? j?.["rdf:RDF"]?.item);
      for (const it of items.slice(0, 25)) {
        const link = typeof it.link === "string" ? it.link : it.link?.["@_href"] ?? it.guid?.["#text"] ?? it.guid;
        const title = strip(String(it.title?.["#text"] ?? it.title ?? "")); if (!title || !link) continue;
        const when = new Date(it.pubDate ?? it.updated ?? it["dc:date"] ?? Date.now());
        out.push({ source: f.name.split(" ")[0] === "Federal" ? "Federal Reserve" : f.id.startsWith("bls") ? "BLS" : f.id.startsWith("eia") ? "EIA" : f.name.split(" ")[0], kind: f.kind, headline: title, url: String(link), summary: strip(String(it.description?.["#text"] ?? it.description ?? it.summary?.["#text"] ?? it.summary ?? "")).slice(0, 400), publishedAt: isNaN(+when) ? new Date() : when });
      }
    } catch (e) { await log("ingest", "warn", `RSS ${f.id} failed: ${(e as Error).message}`); }
  }));
  return out;
}
const MATERIAL_8K = /Item\s+(1\.01|1\.02|1\.03|2\.01|2\.02|2\.04|2\.05|2\.06|3\.01|4\.01|4\.02|5\.01|5\.02|7\.01|8\.01)/i;
export async function fromEdgar(): Promise<RawItem[]> {
  const ua = env("SEC_USER_AGENT"); if (!ua) { await log("ingest", "warn", "SEC_USER_AGENT not set; skipping EDGAR"); return []; }
  const j = xml.parse(await fetchText(sourcesCfg().edgar.feed, ua));
  const out: RawItem[] = [];
  for (const e of arr(j?.feed?.entry).slice(0, 40)) {
    const title = strip(String(e.title?.["#text"] ?? e.title ?? "")); const summary = strip(String(e.summary?.["#text"] ?? e.summary ?? ""));
    if (!MATERIAL_8K.test(summary) && !MATERIAL_8K.test(title)) continue;
    const link = e.link?.["@_href"] ?? (Array.isArray(e.link) ? e.link[0]?.["@_href"] : null); if (!link) continue;
    out.push({ source: "SEC EDGAR", kind: "sec_edgar", externalId: String(e.id ?? link), headline: title, url: link, summary: summary.slice(0, 400), publishedAt: new Date(e.updated ?? Date.now()) });
  }
  return out;
}
export async function fromFinnhub(): Promise<RawItem[]> {
  const key = env("FINNHUB_API_KEY"); if (!key || !sourcesCfg().finnhub.enabled) return [];
  const r = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${key}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Finnhub ${r.status}`);
  const j: any[] = await r.json();
  return j.slice(0, 40).map((n) => ({ source: "Finnhub", kind: "alpaca_news", externalId: String(n.id), headline: n.headline, url: n.url, summary: n.summary, tickers: String(n.related ?? "").split(",").filter(Boolean), publishedAt: new Date(n.datetime * 1000) }));
}

/** Store with dedupe: exact (sorted-token hash) and near-duplicate (Jaccard ≥ 0.7 in the last 24 h → syndicated copy of ONE event). */
export async function store(items: RawItem[]): Promise<{ inserted: number; duplicates: number }> {
  const recent = await q<{ id: string; headline: string }>("select id, headline from news_items where published_at > now() - interval '24 hours' and duplicate_of is null order by id desc limit 600");
  const toks = recent.map((r) => ({ id: Number(r.id), t: tokens(r.headline) }));
  let inserted = 0, duplicates = 0;
  for (const it of items.sort((a, b) => +a.publishedAt - +b.publishedAt)) {
    if (!/^https?:\/\//.test(it.url) || it.publishedAt.getTime() > Date.now() + 3600e3) continue;
    const t = tokens(it.headline); const key = dedupeKey(it.headline);
    const dup = toks.find((x) => jaccard(x.t, t) >= 0.7);
    const r = await q<{ id: string }>("insert into news_items(source, source_kind, external_id, headline, url, summary, tickers, published_at, dedupe_key, duplicate_of, analyzed) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (dedupe_key) do nothing returning id",
      [it.source, it.kind, it.externalId ?? null, it.headline.slice(0, 500), it.url, it.summary?.slice(0, 600) ?? null, it.tickers ?? [], it.publishedAt.toISOString(), key, dup?.id ?? null, !!dup]);
    if (r[0]) { if (dup) duplicates++; else { inserted++; toks.push({ id: Number(r[0].id), t }); } }
  }
  return { inserted, duplicates };
}

export async function runIngest() {
  return tracked("ingest", "Fetching Alpaca News, RSS, EDGAR", async () => {
    await ensureTrustRows();
    const results = await Promise.allSettled([fromAlpaca(), fromRss(), fromEdgar(), fromFinnhub()]);
    const names = ["Alpaca News", "RSS", "EDGAR", "Finnhub"]; const all: RawItem[] = []; const errs: string[] = [];
    results.forEach((r, i) => { if (r.status === "fulfilled") all.push(...r.value); else errs.push(`${names[i]}: ${redact(r.reason?.message ?? String(r.reason))}`); });
    for (const e of errs) await log("ingest", "warn", e);
    const { inserted, duplicates } = await store(all);
    const pending = await q<{ n: string }>("select count(*) n from news_items where analyzed=false");
    return { result: { inserted, duplicates, errors: errs }, summary: `${inserted} new, ${duplicates} duplicates${errs.length ? `, ${errs.length} source(s) failed` : ""}`, handoff: { to: "analyst" as const, label: `${pending[0].n} items → News Analyst` } };
  });
}
export { universe };
