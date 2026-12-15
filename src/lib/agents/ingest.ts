// 1. INGEST AGENT — fetch, dedupe, timestamp, store. Failures of one source never stop the others (graceful degradation).
import crypto from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { q } from "../db";
import { alpaca } from "../alpaca";
import { env, redact } from "../env";
import { log, tracked } from "../events";
import { sourcesCfg, ensureTrustRows, universe, sourceInBackoff, recordSourceOk, recordSourceFail, allSourceHealth } from "../sources";

export interface RawItem { source: string; kind: string; externalId?: string; headline: string; url: string; summary?: string; tickers?: string[]; publishedAt: Date }
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });
const STOP = new Set("the a an of to in for on and or at by with as is are was be from its it this that after over new says say".split(" "));
export const tokens = (h: string) => new Set(h.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w)));
export const jaccard = (a: Set<string>, b: Set<string>) => { let i = 0; for (const x of a) if (b.has(x)) i++; return a.size + b.size - i === 0 ? 0 : i / (a.size + b.size - i); };
export const dedupeKey = (headline: string) => crypto.createHash("sha1").update([...tokens(headline)].sort().join(" ")).digest("hex");
const arr = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

// ---- untrusted-data hygiene -------------------------------------------------
export const MAX_HEADLINE = 300, MAX_SUMMARY = 400, MAX_BODY_BYTES = 3_000_000, FETCH_TIMEOUT_MS = 10_000, PER_SOURCE_CAP = 25;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: "-", mdash: "-", hellip: "..." };
export const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === "#") { const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; }
  return NAMED[e.toLowerCase()] ?? " ";
});
/** Strip HTML/CDATA, decode entities (twice: feeds often double-encode), drop control chars, collapse whitespace, truncate. */
export const strip = (s: unknown, max = MAX_SUMMARY): string => {
  let t = String(s ?? "").slice(0, max * 8).replace(/<!\[CDATA\[|\]\]>/g, "");
  for (let i = 0; i < 2; i++) t = decodeEntities(t.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " "));
  return t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
};
const TRACKING = /^(utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|ref|ref_src|cmpid|ocid|ncid|guccounter|taid|__twitter_impression)$/i;
/** Canonical URL: http(s) only, lower-case host, no fragment, tracking params removed, sorted query, no trailing slash. null if unusable. */
export function canonicalUrl(u: unknown): string | null {
  try {
    const x = new URL(String(u ?? "").trim()); if (x.protocol !== "http:" && x.protocol !== "https:") return null;
    x.hash = ""; x.username = ""; x.password = ""; x.hostname = x.hostname.replace(/^www\./, "");
    for (const k of [...x.searchParams.keys()]) if (TRACKING.test(k)) x.searchParams.delete(k);
    x.searchParams.sort(); x.pathname = x.pathname.replace(/\/+$/, "") || "/";
    return x.toString().replace(/\/$/, "");
  } catch { return null; }
}
const stableId = (source: string, url: string) => crypto.createHash("sha1").update(`${source}|${url}`).digest("hex").slice(0, 24);
const safeDate = (v: unknown): Date => { const d = new Date(typeof v === "number" ? v : String(v ?? "")); return isNaN(+d) ? new Date() : d; };
/** Sanitize + normalize one item; null if headline/url unusable. Stable id derived from the canonical URL. */
export function normalizeItem(i: RawItem): RawItem | null {
  const url = canonicalUrl(i.url); const headline = strip(i.headline, MAX_HEADLINE); if (!url || !headline) return null;
  const tickers = [...new Set((i.tickers ?? []).map((t) => String(t).trim().toUpperCase()).filter((t) => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(t)))].slice(0, 10);
  return { ...i, headline, url, summary: i.summary ? strip(i.summary, MAX_SUMMARY) : undefined, tickers, externalId: i.externalId ? strip(i.externalId, 120) : stableId(i.source, url), publishedAt: isNaN(+i.publishedAt) ? new Date() : i.publishedAt };
}
/** De-dupe by canonical URL and by normalized headline; keeps the first occurrence. */
export function dedupeItems(items: RawItem[]): RawItem[] {
  const urls = new Set<string>(), heads = new Set<string>(), out: RawItem[] = [];
  for (const raw of items) { const it = normalizeItem(raw); if (!it) continue; const hk = dedupeKey(it.headline); if (urls.has(it.url) || heads.has(hk)) continue; urls.add(it.url); heads.add(hk); out.push(it); }
  return out;
}

// ---- guarded network I/O ----------------------------------------------------
const GENERIC_UA = "AnchorlinePilot/1.0 (paper trading research)";
async function guarded(url: string, init: RequestInit, label: string): Promise<string> {
  let r: Response;
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), cache: "no-store" }); }
  catch (e) { const n = (e as Error)?.name; throw new Error(`${label}: ${n === "TimeoutError" || n === "AbortError" ? `timeout after ${FETCH_TIMEOUT_MS}ms` : `network error ${(e as Error)?.message ?? ""}`}`); }
  if (!r.ok) throw new Error(`${label}: HTTP ${r.status}${r.status === 401 || r.status === 403 ? " (auth/blocked)" : r.status === 429 ? " (rate limited)" : r.status >= 500 ? " (server error)" : ""}`);
  const body = (await r.text()).slice(0, MAX_BODY_BYTES);
  if (!body.trim()) throw new Error(`${label}: empty body`);
  return body;
}
const fetchText = (url: string, label: string, ua = GENERIC_UA) => guarded(url, { headers: { "user-agent": ua, accept: "application/xml,application/atom+xml,text/xml,*/*" } }, label);
function parseXml(text: string, label: string): any {
  try { const j = xml.parse(text); if (!j || typeof j !== "object") throw new Error("no document"); return j; } catch (e) { throw new Error(`${label}: malformed XML (${(e as Error).message.slice(0, 80)})`); }
}
const withTimeout = <T>(p: Promise<T>, label: string): Promise<T> => Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label}: timeout after ${FETCH_TIMEOUT_MS}ms`)), FETCH_TIMEOUT_MS).unref?.())]);

/** Run one source in isolation: backoff-aware, never throws, logs a redacted warning on failure, records health in kv. */
export async function runSource(id: string, fn: () => Promise<RawItem[]>): Promise<RawItem[]> {
  try {
    if (await sourceInBackoff(id)) { await log("ingest", "info", `source ${id} in backoff; skipped`); return []; }
    const items = (await fn()).slice(0, PER_SOURCE_CAP * 2).map(normalizeItem).filter((x): x is RawItem => !!x).slice(0, PER_SOURCE_CAP);
    await recordSourceOk(id); return items;
  } catch (e) {
    const msg = redact(e instanceof Error ? e.message : String(e));
    try { const h = await recordSourceFail(id, msg); await log("ingest", "warn", `source ${id} failed (${h.fails} consecutive${h.skipUntil ? "; backing off 15 min" : ""}): ${msg}`, { source: id, fails: h.fails }); } catch { /* never crash the tick */ }
    return [];
  }
}

export async function fromAlpaca(): Promise<RawItem[]> {
  const limit = sourcesCfg().alpaca_news.limit;
  const items = await withTimeout(alpaca.news(limit, undefined, new Date(Date.now() - 36 * 3600e3).toISOString()), "Alpaca News");
  if (!Array.isArray(items)) throw new Error("Alpaca News: unexpected response shape");
  return items.filter((n) => n && n.url && n.headline).slice(0, PER_SOURCE_CAP * 2).map((n) => ({ source: "Alpaca News", kind: "alpaca_news", externalId: String(n.id), headline: n.headline, url: n.url, summary: n.summary, tickers: n.symbols ?? [], publishedAt: safeDate(n.created_at) }));
}
const rssSourceName = (f: { id: string; name: string }) => f.name.split(" ")[0] === "Federal" ? "Federal Reserve" : f.id.startsWith("bls") ? "BLS" : f.id.startsWith("eia") ? "EIA" : f.name.split(" ")[0];
export async function fromRssFeed(f: { id: string; name: string; kind: string; url: string }): Promise<RawItem[]> {
  const j = parseXml(await fetchText(f.url, `RSS ${f.id}`), `RSS ${f.id}`);
  const items = arr(j?.rss?.channel?.item ?? j?.feed?.entry ?? j?.["rdf:RDF"]?.item);
  if (!items.length) throw new Error(`RSS ${f.id}: no items in feed`);
  const out: RawItem[] = [];
  for (const it of items.slice(0, PER_SOURCE_CAP * 2)) {
    if (!it || typeof it !== "object") continue;
    const l = Array.isArray(it.link) ? (it.link.find((x: any) => x?.["@_rel"] === "alternate") ?? it.link[0]) : it.link;
    const link = typeof l === "string" ? l : l?.["@_href"] ?? l?.["#text"] ?? it.guid?.["#text"] ?? it.guid;
    const title = strip(it.title?.["#text"] ?? it.title ?? "", MAX_HEADLINE); if (!title || !link) continue;
    out.push({ source: rssSourceName(f), kind: f.kind, headline: title, url: String(link), summary: strip(it.description?.["#text"] ?? it.description ?? it.summary?.["#text"] ?? it.summary ?? ""), publishedAt: safeDate(it.pubDate ?? it.updated ?? it.published ?? it["dc:date"]) });
  }
  return out;
}
/** Each feed is its own isolated source (own backoff). */
export async function fromRss(): Promise<RawItem[]> {
  return (await Promise.all(sourcesCfg().rss.map((f) => runSource(`rss:${f.id}`, () => fromRssFeed(f))))).flat();
}
const MATERIAL_8K = /Item\s+(1\.01|1\.02|1\.03|2\.01|2\.02|2\.04|2\.05|2\.06|3\.01|4\.01|4\.02|5\.01|5\.02|7\.01|8\.01)/i;
export const secUserAgent = () => env("SEC_USER_AGENT") || GENERIC_UA;
export async function fromEdgar(): Promise<RawItem[]> {
  const j = parseXml(await fetchText(sourcesCfg().edgar.feed, "SEC EDGAR", secUserAgent()), "SEC EDGAR");
  const out: RawItem[] = [];
  for (const e of arr(j?.feed?.entry).slice(0, 40)) {
    if (!e || typeof e !== "object") continue;
    const title = strip(e.title?.["#text"] ?? e.title ?? "", MAX_HEADLINE); const summary = strip(e.summary?.["#text"] ?? e.summary ?? "");
    if (!MATERIAL_8K.test(summary) && !MATERIAL_8K.test(title)) continue;
    const link = e.link?.["@_href"] ?? (Array.isArray(e.link) ? e.link[0]?.["@_href"] : null); if (!link) continue;
    out.push({ source: "SEC EDGAR", kind: "sec_edgar", externalId: String(e.id ?? link), headline: title, url: String(link), summary, publishedAt: safeDate(e.updated) });
  }
  return out;
}
export async function fromFinnhub(): Promise<RawItem[]> {
  const key = env("FINNHUB_API_KEY"); if (!key || !sourcesCfg().finnhub.enabled) return [];
  const body = await guarded("https://finnhub.io/api/v1/news?category=general", { headers: { "X-Finnhub-Token": key, accept: "application/json" } }, "Finnhub");
  let j: unknown; try { j = JSON.parse(body); } catch { throw new Error("Finnhub: malformed JSON"); }
  if (!Array.isArray(j)) throw new Error("Finnhub: unexpected response shape");
  return j.filter((n) => n && typeof n === "object").slice(0, 40).map((n: any) => ({ source: "Finnhub", kind: "alpaca_news", externalId: n.id != null ? String(n.id) : undefined, headline: n.headline, url: n.url, summary: n.summary, tickers: String(n.related ?? "").split(",").filter(Boolean), publishedAt: safeDate(typeof n.datetime === "number" ? n.datetime * 1000 : undefined) }));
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
    // every source is isolated by runSource (never throws); RSS feeds are individually isolated inside fromRss
    const [a, r, e, f] = await Promise.all([runSource("alpaca", fromAlpaca), fromRss(), runSource("edgar", fromEdgar), runSource("finnhub", fromFinnhub)]);
    const all = dedupeItems([...a, ...r, ...e, ...f]);
    const { inserted, duplicates } = await store(all);
    const health = await allSourceHealth().catch(() => ({} as Record<string, { fails: number }>));
    const errs = Object.entries(health).filter(([, h]) => h.fails > 0).map(([k, h]) => `${k}: ${h.fails} consecutive failure(s)`);
    const pending = await q<{ n: string }>("select count(*) n from news_items where analyzed=false");
    return { result: { inserted, duplicates, errors: errs }, summary: `${inserted} new, ${duplicates} duplicates${errs.length ? `, ${errs.length} source(s) degraded` : ""}`, handoff: { to: "analyst" as const, label: `${pending[0].n} items → News Analyst` } };
  });
}
export { universe };
