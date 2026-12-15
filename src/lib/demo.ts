// DEMO DATA ONLY. Deterministic fixtures for local UI development (DEMO_MODE=1). Never served in production.
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import type {
  AgentEvent, AgentName, AgentStat, AgentStatus, CostsData, ChartData, Candle, DashboardData, Direction, LearningData,
  NewsCard, NewsRef, OrderRow, Position, RubricsView, Scope, SectorTile, SkippedRow, TickerItem, TradeDetail, TradeFilters,
  TradeRow, TrustRow, View, WorkflowData, ExitReason, Side, RiskCheck, TimelineStep, Scores,
} from "./types";

// ---------- helpers ----------
function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86400000;
const START_EQUITY = 100000;

function tradingDays(n: number): Date[] {
  // index 0 = today's session date (or most recent weekday), going back
  const out: Date[] = []; const d = new Date(); d.setUTCHours(0, 0, 0, 0);
  while (out.length < n) { const wd = d.getUTCDay(); if (wd !== 0 && wd !== 6) out.push(new Date(d)); d.setTime(d.getTime() - DAY); }
  return out;
}
const DAYS = tradingDays(45);
const sessionOpen = (ago: number, extraMin = 0) => new Date(DAYS[ago].getTime() + (14 * 60 + 30 + extraMin) * 60000);
const iso = (d: Date) => d.toISOString();

const SECTORS: Record<string, string> = {
  Technology: "XLK", Financials: "XLF", "Health Care": "XLV", Energy: "XLE", "Consumer Discretionary": "XLY",
  "Consumer Staples": "XLP", Industrials: "XLI", Materials: "XLB", Utilities: "XLU", "Real Estate": "XLRE", "Communication Services": "XLC",
};
const SRC: Record<string, { kind: string; trust: number }> = {
  "SEC EDGAR": { kind: "sec_edgar", trust: 0.9 }, "Federal Reserve": { kind: "official_macro", trust: 0.9 },
  "Company IR": { kind: "company_ir", trust: 0.8 }, "Alpaca News": { kind: "alpaca_news", trust: 0.7 },
  "Reuters RSS": { kind: "financial_rss", trust: 0.65 }, "CNBC RSS": { kind: "financial_rss", trust: 0.65 },
  "Social aggregator": { kind: "aggregator_social", trust: 0.3 },
};

// ---------- trade specs ----------
type Spec = [string, string, string, Side, number, number | null, number, number, ExitReason, string, string, number, string];
// ticker, name, sector, side, openedTradingDaysAgo, holdDays|null(open), entry, retPct (trade-direction), exit, headline, source, tradeScore, why
const SPECS: Spec[] = [
  ["NVDA", "NVIDIA Corp", "Technology", "LONG", 10, 2, 128.4, 3.1, "target", "NVIDIA raises data-centre guidance as hyperscaler orders accelerate", "Company IR", 82, "Guidance moved well above what analysts modelled, and NVIDIA is the direct supplier. Peers benefit less because the orders are for its own chips."],
  ["JPM", "JPMorgan Chase", "Financials", "LONG", 10, 1, 241.2, 1.4, "target", "Fed minutes point to slower pace of rate cuts", "Federal Reserve", 71, "Higher-for-longer helps bank net interest income. JPM has the largest deposit base, so it moves most on this news."],
  ["XOM", "Exxon Mobil", "Energy", "LONG", 9, 3, 112.8, -1.9, "time", "OPEC+ extends output cuts through the first quarter", "Reuters RSS", 68, "Output cuts support crude. XOM is the most liquid large producer, but the move faded and we exited on the day-3 rule."],
  ["LLY", "Eli Lilly", "Health Care", "LONG", 9, 2, 812.5, 2.7, "target", "Lilly obesity drug meets main goal in late-stage trial", "SEC EDGAR", 86, "A clean trial result filed with the SEC. Lilly is the sponsor, so exposure is 100%, and the sector was not yet pricing it in."],
  ["TSLA", "Tesla Inc", "Consumer Discretionary", "SHORT", 8, 2, 342.1, 2.9, "target", "Tesla cuts delivery estimates after weak European registrations", "Reuters RSS", 74, "Registrations fell sharply in the largest EV market. We sold short because the stock had not reacted yet."],
  ["AMD", "Advanced Micro Devices", "Technology", "LONG", 8, 3, 164.9, -2.2, "stop", "AMD announces new accelerator; analysts question margins", "Alpaca News", 66, "Product news looked positive but sector confirmation was weak. The stop was hit on day two."],
  ["WMT", "Walmart Inc", "Consumer Staples", "LONG", 7, 1, 96.3, 1.1, "target", "Walmart lifts full-year outlook on grocery share gains", "Company IR", 73, "Company raised its own outlook and defensive names were holding up against a soft tape."],
  ["BA", "Boeing Co", "Industrials", "SHORT", 7, 2, 168.7, -1.6, "stop", "Boeing flags new production delay at 737 line", "CNBC RSS", 70, "A production delay normally hurts the stock. It bounced on a broader market rally, which stopped the short."],
  ["PFE", "Pfizer Inc", "Health Care", "LONG", 6, 2, 27.4, 1.8, "target", "Pfizer wins early approval for expanded vaccine use", "SEC EDGAR", 69, "Regulatory approval is hard news, filed publicly. Pfizer is the owner of the product."],
  ["NEE", "NextEra Energy", "Utilities", "LONG", 6, 3, 78.2, 0.4, "time", "Yields fall as weak jobs data lifts rate-cut bets", "Federal Reserve", 65, "Lower yields lift utilities. Move was small so we closed on the time rule."],
  ["META", "Meta Platforms", "Communication Services", "LONG", 5, 2, 598.3, 3.4, "target", "Meta signs multi-year cloud capacity deal", "Company IR", 78, "A large, named contract. Meta is the counterparty, which gives full exposure to the news."],
  ["COP", "ConocoPhillips", "Energy", "SHORT", 5, 1, 102.6, 1.2, "target", "Crude slides as inventories build more than expected", "Alpaca News", 71, "Inventory data confirmed by the price of oil itself. COP is the cleanest pure oil producer."],
  ["GS", "Goldman Sachs", "Financials", "LONG", 4, 2, 548.9, -1.8, "stop", "Dealmaking pipeline strengthens, bank says in filing", "SEC EDGAR", 67, "Stronger banking revenue, but financials sold off with rates. The stop protected capital."],
  ["HD", "Home Depot", "Consumer Discretionary", "LONG", 4, 3, 402.0, 0.2, "time", "Mortgage applications rise for third straight week", "Reuters RSS", 64, "Housing demand news helps home-improvement. Weak follow-through, closed on day 3."],
  ["MSFT", "Microsoft Corp", "Technology", "LONG", 3, 2, 441.7, 2.2, "target", "Microsoft expands government AI contract", "Company IR", 76, "A disclosed contract extension. Technology was already confirming with relative strength."],
  ["ABBV", "AbbVie Inc", "Health Care", "SHORT", 3, 1, 187.4, -0.9, "thesis", "AbbVie trial misses secondary goal", "SEC EDGAR", 70, "Filed trial miss. We closed early when a second source showed the miss was in a minor endpoint."],
  ["CAT", "Caterpillar Inc", "Industrials", "LONG", 3, 2, 391.5, 1.6, "target", "Caterpillar backlog rises on infrastructure orders", "Company IR", 72, "Orders are the leading indicator for earnings. Caterpillar is the primary beneficiary."],
  ["AAPL", "Apple Inc", "Technology", "LONG", 2, 2, 233.9, 1.3, "target", "Apple supplier signals strong holiday build orders", "Reuters RSS", 69, "Supply-chain data points to strong demand. Move was modest but reached the first target."],
  ["DIS", "Walt Disney", "Communication Services", "SHORT", 2, 1, 112.1, 0.7, "target", "Disney warns on parks attendance in new filing", "SEC EDGAR", 68, "Filed risk language on attendance. Stock had not priced it in."],
  ["XLE-LINK", "Valero Energy", "Energy", "LONG", 2, 2, 141.6, -0.8, "no_follow_through", "Refining margins climb on cold-weather demand", "Alpaca News", 63, "Margin news helps refiners. No follow-through by day two so we closed."],
  // open
  ["AVGO", "Broadcom Inc", "Technology", "LONG", 1, null, 182.6, 1.9, null, "Broadcom wins custom chip order from a major cloud provider", "Company IR", 80, "A named customer win, directly accretive to Broadcom. Technology sector confirms with a strong relative move."],
  ["UNH", "UnitedHealth Group", "Health Care", "SHORT", 1, null, 521.4, 0.8, null, "UnitedHealth faces new federal probe on billing practices", "Reuters RSS", 72, "A probe is a clear negative and the stock had barely moved. We took a small short."],
  ["CVX", "Chevron Corp", "Energy", "LONG", 1, null, 154.3, -0.6, null, "Chevron boosts buyback after record free cash flow", "Company IR", 70, "Buyback increase is a direct signal. Energy was flat so size stayed at the base tier."],
  ["GE", "GE Aerospace", "Industrials", "LONG", 2, null, 198.8, 2.4, null, "GE Aerospace raises engine delivery forecast", "Company IR", 77, "Company raised its own forecast. Industrials were not yet moving, so the news was not priced in."],
  ["V", "Visa Inc", "Financials", "LONG", 2, null, 311.2, 0.5, null, "Retail card volumes run above forecast in early holiday data", "Alpaca News", 66, "Volume data supports payments names. Visa has the broadest exposure."],
  ["NKE", "Nike Inc", "Consumer Discretionary", "SHORT", 2, null, 78.4, 1.1, null, "Nike inventory builds as wholesale orders soften", "CNBC RSS", 69, "Inventory growth ahead of sales is a warning sign. Nike is the largest name in the group."],
  ["ORCL", "Oracle Corp", "Technology", "LONG", 1, null, 177.9, -0.3, null, "Oracle cloud backlog doubles in disclosed contract wins", "SEC EDGAR", 74, "Backlog disclosed in a filing. Oracle's exposure is 100% and the stock lagged peers."],
];

const sizeFor = (score: number, side: Side) => side === "LONG" ? (score >= 85 ? 8 : score >= 75 ? 6 : 4) : (score >= 90 ? 5 : score >= 80 ? 4 : 3);
const rrFor = (score: number) => score >= 85 ? 2.5 : score >= 75 ? 2 : 1.5;

interface Internal { row: TradeRow; spec: Spec; seed: number; openTs: Date; closeTs: Date | null; ret: number }
const TRADES: Internal[] = SPECS.map((s, i) => {
  const [tk, name, sector, side, ago, hold, entry, ret, reason, headline, source, score] = s;
  const id = i + 1; const seed = hash(tk + id);
  const sign = side === "LONG" ? 1 : -1;
  const sizePct = sizeFor(score, side);
  const qty = Math.max(1, Math.round((sizePct / 100) * START_EQUITY / entry));
  const openTs = sessionOpen(ago, 5 + (seed % 40));
  const closeAgo = hold == null ? null : ago - hold;
  const closeTs = closeAgo == null ? null : new Date(DAYS[Math.max(0, closeAgo)].getTime() + (19 * 60 + 30 + (seed % 20)) * 60000);
  const closed = hold != null;
  const priceFromRet = (rt: number) => r2(entry * (1 + (sign * rt) / 100));
  const exit = closed ? priceFromRet(ret) : null;
  const last = closed ? null : priceFromRet(ret);
  const mark = closed ? exit! : last!;
  const pnl = r2((mark - entry) * qty * sign);
  const stopPct = 1.5 + (seed % 10) / 10 * 1.5; // 1.5-3
  const rr = rrFor(score);
  const stop = r2(entry * (1 - sign * stopPct / 100));
  const target = r2(entry * (1 + sign * stopPct * rr / 100));
  const row: TradeRow = {
    id, ticker: tk === "XLE-LINK" ? "VLO" : tk, name, sector, side, status: closed ? "CLOSED" : "OPEN",
    openedAt: iso(openTs), closedAt: closeTs ? iso(closeTs) : null, qty, entry, exit, last,
    pnl, pnlPct: r2(ret), daysHeld: hold ?? ago + 1, dayOfHold: hold ?? Math.min(3, ago + 1), exitReason: reason,
    headline, source, newsUrl: `https://example.com/demo/news/${id}`, tradeScore: score, stop, target, sizePct,
  };
  return { row, spec: s, seed, openTs, closeTs, ret };
});
const rows = () => TRADES.map((t) => t.row);
const byId = (id: number) => TRADES.find((t) => t.row.id === id);

// ---------- news ----------
const EXTRA_NEWS: [string, string, number | null, string, string, Direction, Scope, string[]][] = [
  ["Treasury yields edge higher ahead of inflation print", "Reuters RSS", 44, "Skipped: priced in", "", "NEUTRAL", "MACRO", ["Financials", "Real Estate"]],
  ["Chipmaker's CFO says inventory normalising", "Alpaca News", 52, "Skipped: Event Score 52 below pass mark 60", "", "POSITIVE", "COMPANY", ["Technology"]],
  ["Retailer shares jump on rumour of buyout", "Social aggregator", 31, "Skipped: source trust too low", "", "POSITIVE", "COMPANY", ["Consumer Discretionary"]],
  ["Hurricane season outlook raised for Gulf coast", "CNBC RSS", 58, "Skipped: Sector Score 49 below 55", "", "POSITIVE", "SECTOR", ["Energy", "Utilities"]],
  ["Bank regulators propose capital rule changes", "Reuters RSS", 63, "Skipped: Risk Officer veto, sector cap", "", "NEGATIVE", "SECTOR", ["Financials"]],
  ["Retail sales beat forecasts for November", "Federal Reserve", 66, "Pending analysis", "", "POSITIVE", "MACRO", ["Consumer Discretionary"]],
  ["Streaming firm announces price increase", "Alpaca News", 55, "Skipped: Event Score 55 below pass mark 60", "", "POSITIVE", "COMPANY", ["Communication Services"]],
  ["Copper hits 5-month high on supply disruption", "Reuters RSS", 61, "Skipped: Stock Score 57 below 60", "", "POSITIVE", "SECTOR", ["Materials"]],
  ["Drugmaker settles patent dispute", "SEC EDGAR", 59, "Skipped: Event Score 59 below pass mark 60", "", "POSITIVE", "COMPANY", ["Health Care"]],
  ["Housing starts drop to 18-month low", "Federal Reserve", 62, "Skipped: Sector Score 51 below 55", "", "NEGATIVE", "MACRO", ["Real Estate", "Industrials"]],
  ["Airline cuts Q1 capacity guidance", "CNBC RSS", 60, "Skipped: short not easy to borrow", "", "NEGATIVE", "COMPANY", ["Industrials"]],
  ["Oil majors discuss joint pipeline project", "Reuters RSS", 47, "Skipped: priced in", "", "NEUTRAL", "SECTOR", ["Energy"]],
  ["Semiconductor equipment export rules tighten", "Alpaca News", 68, "Pending analysis", "", "NEGATIVE", "SECTOR", ["Technology"]],
  ["Utility files rate case, seeks 6% increase", "SEC EDGAR", 50, "Skipped: Event Score 50 below pass mark 60", "", "NEUTRAL", "COMPANY", ["Utilities"]],
];
function minsAgo(m: number) { return iso(new Date(Date.now() - m * 60000)); }
const NEWS: NewsCard[] = (() => {
  const out: NewsCard[] = [];
  TRADES.forEach((t) => {
    const d: Direction = t.row.side === "LONG" ? "POSITIVE" : "NEGATIVE";
    const when = new Date(t.openTs.getTime() - 3 * 3600000);
    const s = SRC[t.row.source];
    out.push({ id: t.row.id, headline: t.row.headline, source: t.row.source, trust: s.trust, publishedAt: iso(when), url: t.row.newsUrl,
      scope: "COMPANY", direction: d, eventScore: 62 + (t.seed % 28), sectors: [t.row.sector], outcome: `Traded ${t.row.ticker}`, tradeId: t.row.id, tickers: [t.row.ticker] });
  });
  EXTRA_NEWS.forEach(([h, src, es, outcome, , dir, scope, secs], i) => {
    const id = 100 + i; const s = SRC[src];
    out.push({ id, headline: h, source: src, trust: s.trust, publishedAt: minsAgo(25 + i * 47), url: `https://example.com/demo/news/${id}`, scope, direction: dir,
      eventScore: outcome === "Pending analysis" ? null : es, sectors: secs, outcome, tradeId: null, tickers: [] });
  });
  // make the most recent items recent relative to now
  out.sort((a, b) => hash(String(a.id)) % 7 - hash(String(b.id)) % 7);
  const recent = [...TRADES].slice(-7).reverse();
  recent.forEach((t, i) => { const n = out.find((o) => o.id === t.row.id)!; n.publishedAt = minsAgo(60 + i * 38); });
  return out.sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt));
})();

// ---------- market ----------
function sectorTiles(): SectorTile[] {
  return Object.entries(SECTORS).map(([sector, etf]) => {
    const r = rng(hash(etf)); let p = 40 + r() * 200; const spark: number[] = [];
    for (let i = 0; i < 24; i++) { p *= 1 + (r() - 0.48) * 0.006; spark.push(r2(p)); }
    const changePct = r2((spark[23] / spark[0] - 1) * 100 * 1.4 + (r() - 0.5));
    return { sector, etf, price: spark[23], changePct, spark };
  });
}
const INDICES = [["SPY", 604.2, 0.34], ["QQQ", 519.7, 0.52], ["DIA", 441.3, -0.12]] as const;

// ---------- dashboard ----------
const closed = () => TRADES.filter((t) => t.row.status === "CLOSED");
const open = () => TRADES.filter((t) => t.row.status === "OPEN");

function dailyCurve() {
  // daily closes from 10 trading days ago to today
  const pts: { t: string; equity: number }[] = []; const dp: { d: string; pnl: number }[] = [];
  const openUnreal = open().reduce((s, t) => s + t.row.pnl, 0);
  let prev = START_EQUITY; const r = rng(7);
  for (let ago = 10; ago >= 0; ago--) {
    const realized = closed().filter((t) => DAYS[Math.max(0, ago)] >= new Date(DAYS[Math.max(0, t.row.closedAt ? daysAgoOf(t.row.closedAt) : 0)].getTime())).reduce((s, t) => s + t.row.pnl, 0);
    const unreal = ago === 0 ? openUnreal : openUnreal * (1 - ago / 12) * (0.6 + r() * 0.5);
    const eq = r2(START_EQUITY + realized + unreal);
    pts.push({ t: iso(new Date(DAYS[ago].getTime() + 20 * 3600000)), equity: eq });
    dp.push({ d: DAYS[ago].toISOString().slice(0, 10), pnl: r2(eq - prev) }); prev = eq;
  }
  return { pts, dp };
}
function daysAgoOf(isoStr: string) { const t = new Date(isoStr).getTime(); return DAYS.findIndex((d) => t >= d.getTime() && t < d.getTime() + DAY); }

function marketState() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit" }).formatToParts(now);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  const mins = (+g("hour") % 24) * 60 + +g("minute"); const wd = g("weekday");
  const isOpen = !["Sat", "Sun"].includes(wd) && mins >= 570 && mins < 960;
  // approximate next open/close in ISO using UTC offset of ET now
  const etOffsetMin = -Math.round((new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" })).getTime() - new Date(now.toLocaleString("en-US", { timeZone: "UTC" })).getTime()) / 60000);
  const todayEt = new Date(now.getTime() - etOffsetMin * 60000); todayEt.setUTCHours(0, 0, 0, 0);
  const at = (dayShift: number, m: number) => new Date(todayEt.getTime() + dayShift * DAY + m * 60000 + etOffsetMin * 60000);
  let nextOpen = at(0, 570); let k = 0;
  while (nextOpen <= now || [0, 6].includes(new Date(nextOpen.getTime() - etOffsetMin * 60000).getUTCDay())) { k++; nextOpen = at(k, 570); }
  const nextClose = isOpen ? at(0, 960) : new Date(nextOpen.getTime() + 390 * 60000);
  return { isOpen, nextOpen: iso(nextOpen), nextClose: iso(nextClose), label: isOpen ? "US market open" : "US market closed" };
}

function positions(): Position[] {
  return open().map((t) => {
    const r = t.row; const rg = rng(t.seed); const last = r.last!;
    const sign = r.side === "LONG" ? 1 : -1; let p = r.entry; const spark: number[] = [];
    for (let i = 0; i < 20; i++) { p += ((last - p) / (20 - i)) + (rg() - 0.5) * r.entry * 0.004; spark.push(r2(p)); }
    spark[19] = last;
    return { ticker: r.ticker, sector: r.sector, side: r.side, qty: r.qty, avg: r.entry, last, dayChangePct: r2((rg() - 0.45) * 2.2 * sign * 0.8),
      pnl: r.pnl, pnlPct: r.pnlPct, pctOfPortfolio: r2((last * r.qty / START_EQUITY) * 100), dayOfHold: r.dayOfHold, maxDays: 3,
      stop: r.stop, target: r.target, tradeId: r.id, spark };
  });
}

export async function getDashboard(view: View): Promise<DashboardData> {
  const { pts, dp } = dailyCurve(); const pos = positions();
  const share = view === "family" ? 1 / 14 : 1;
  const equity = r2(pts[pts.length - 1].equity);
  const long = pos.filter((p) => p.side === "LONG").reduce((s, p) => s + p.last * p.qty, 0);
  const short = pos.filter((p) => p.side === "SHORT").reduce((s, p) => s + p.last * p.qty, 0);
  const cash = r2(equity - long + short * 0.0 - short * 0);
  const cl = closed(); const wins = cl.filter((t) => t.row.pnl > 0).length;
  const dayPnl = r2(dp[dp.length - 1].pnl);
  const bySector = new Map<string, number>();
  pos.forEach((p) => bySector.set(p.sector, (bySector.get(p.sector) ?? 0) + p.pctOfPortfolio));
  const cashPct = r2((Math.max(0, equity - long - short) / equity) * 100);
  const allocation = [...bySector.entries()].map(([sector, pct]) => ({ sector, pct: r2(pct) }));
  allocation.push({ sector: "Cash", pct: cashPct });
  const sc = (n: number) => r2(n * share);
  const tradesList = rows().sort((a, b) => +new Date(b.openedAt) - +new Date(a.openedAt));
  const best = [...cl].sort((a, b) => b.row.pnl - a.row.pnl)[0]?.row ?? null;
  const worst = [...cl].sort((a, b) => a.row.pnl - b.row.pnl)[0]?.row ?? null;
  const scaleRow = (t: TradeRow): TradeRow => view === "family" ? { ...t, qty: Math.max(1, Math.round(t.qty * share)), pnl: sc(t.pnl) } : t;
  const hb = Date.now() - 18000;
  return {
    asOf: new Date().toISOString(), demo: true, market: marketState(),
    system: { status: "RUNNING", lastHeartbeat: iso(new Date(hb)), llm: "demo-model" },
    account: {
      equity: sc(equity), cash: sc(cash), startEquity: sc(START_EQUITY), dayPnl: sc(dayPnl), dayPnlPct: r2((dayPnl / (equity - dayPnl)) * 100),
      totalPnl: sc(equity - START_EQUITY), totalPnlPct: r2(((equity - START_EQUITY) / START_EQUITY) * 100), cashPct,
      grossExposurePct: r2(((long + short) / equity) * 100), largestPositionPct: Math.max(...pos.map((p) => p.pctOfPortfolio)),
      shortBookPct: r2((short / equity) * 100), winRate: cl.length ? r2((wins / cl.length) * 100) : null, completed: cl.length, target: 20,
    },
    equityCurve: pts.map((p) => ({ ...p, equity: sc(p.equity) })), dailyPnl: dp.map((d) => ({ ...d, pnl: sc(d.pnl) })),
    allocation, sectors: sectorTiles(), indices: INDICES.map(([sym, price, changePct]) => ({ sym, price, changePct })),
    positions: pos.map((p) => view === "family" ? { ...p, qty: Math.max(1, Math.round(p.qty * share)), pnl: sc(p.pnl) } : p),
    recentTrades: tradesList.slice(0, 8).map(scaleRow), bestTrade: best && scaleRow(best), worstTrade: worst && scaleRow(worst),
    quietBanner: open().some((t) => daysAgoOf(t.row.openedAt) === 0) ? null : "No new position today so far. 3 ideas reviewed, none cleared the Stock Score of 60 (best: 57).",
    statusParagraph: `The pilot is ${equity >= START_EQUITY ? "up" : "down"} ${Math.abs(r2(((equity - START_EQUITY) / START_EQUITY) * 100))}% since it started, with ${cl.length} of 20 trades completed and ${wins} of them profitable. ${pos.length} positions are open and ${cashPct.toFixed(0)}% of the money is in cash. No limits have been breached. All figures are simulated paper trades.`,
    funnel: { news: 212, events: 31, sectorChecks: 18, stockPicks: 9, trades: TRADES.length },
  };
}

// ---------- trades ----------
export async function getTrades(f: TradeFilters): Promise<TradeRow[]> {
  let list = rows();
  if (f.from) list = list.filter((t) => t.openedAt >= f.from!);
  if (f.to) list = list.filter((t) => t.openedAt <= f.to! + "T23:59:59Z");
  if (f.sector) list = list.filter((t) => t.sector === f.sector);
  if (f.ticker) list = list.filter((t) => t.ticker.toLowerCase() === f.ticker!.toLowerCase());
  if (f.result) list = list.filter((t) => t.status === "CLOSED" && (f.result === "win" ? t.pnl > 0 : t.pnl <= 0));
  if (f.source) list = list.filter((t) => t.source === f.source);
  if (f.status) list = list.filter((t) => t.status === f.status!.toUpperCase());
  if (f.q) { const q = f.q.toLowerCase(); list = list.filter((t) => [t.ticker, t.name, t.headline, t.sector, t.source].join(" ").toLowerCase().includes(q)); }
  const key = (f.sort ?? "openedAt") as keyof TradeRow; const dir = f.dir === "asc" ? 1 : -1;
  list.sort((a, b) => { const x = a[key] as any, y = b[key] as any; return (x == null ? -1 : y == null ? 1 : x < y ? -1 : x > y ? 1 : 0) * dir; });
  if (f.role === "family") list = list.map((t) => ({ ...t, qty: Math.max(1, Math.round(t.qty / 14)), pnl: r2(t.pnl / 14) }));
  return list;
}

function scoresFor(t: Internal): Scores {
  const r = rng(t.seed); const j = (b: number) => Math.max(20, Math.min(99, Math.round(b + (r() - 0.5) * 24)));
  const ts = t.row.tradeScore; const ev = j(ts + 4), se = j(ts - 4), st = j(ts);
  return {
    event: ev, sector: se, stock: st, trade: ts,
    eventParts: { materiality: j(ev), surprise: j(ev - 5), novelty: j(ev + 8), source_trust: Math.round(SRC[t.row.source].trust * 100), confidence: j(ev) },
    sectorParts: { news_alignment: j(se + 5), price_confirmation: j(se - 5), relative_strength: j(se), breadth: j(se - 2) },
    stockParts: { exposure: j(st + 6), momentum: j(st - 4), relative_strength: j(st), liquidity: j(90), not_priced_in: j(st - 6), risk_fit: j(st + 2) },
  };
}

export async function getTrade(id: number): Promise<TradeDetail | null> {
  const t = byId(id); if (!t) return null; const r = t.row; const sign = r.side === "LONG" ? 1 : -1; const s = SRC[r.source];
  const scores = scoresFor(t); const stopDist = Math.abs(r.entry - r.stop!); const rr = r2(Math.abs(r.target! - r.entry) / stopDist);
  const sizeUsd = r2(r.qty * r.entry);
  const news: NewsRef = { id: r.id, headline: r.headline, source: r.source, sourceKind: s.kind, url: r.newsUrl, publishedAt: iso(new Date(t.openTs.getTime() - 3 * 3600000)),
    trust: s.trust, summary: `Summary in our own words: ${r.headline.replace(/\.$/, "")}. The item was published before the US open and was picked up by the ingest agent within minutes.`,
    scope: "COMPANY", direction: sign > 0 ? "POSITIVE" : "NEGATIVE",
    corroboration: t.seed % 2 ? [{ source: "Reuters RSS", url: `https://example.com/demo/corroboration/${r.id}` }] : [] };
  const checks: RiskCheck[] = [
    { id: "cap", label: "Under the 10% per-stock cap", passed: true, detail: `${r.sizePct}% of portfolio` },
    { id: "cash", label: "Cash buffer of 5% kept", passed: true, detail: "Cash stayed above 5% after this order" },
    { id: "sector", label: "Sector under 25% cap", passed: true, detail: `${r.sector} at ${r2(r.sizePct + 6)}%` },
    { id: "link", label: "News link stored", passed: true, detail: "Source URL saved with the order" },
    { id: "paper", label: "Paper account only", passed: true, detail: "Order sent to Alpaca paper endpoint" },
    ...(r.side === "SHORT" ? [{ id: "borrow", label: "Easy to borrow", passed: true, detail: "Alpaca shortable and easy_to_borrow" }] : []),
  ];
  const o = t.openTs.getTime(); const mk = (min: number, step: string, agent: TimelineStep["agent"], note?: string): TimelineStep => ({ step, agent, at: iso(new Date(o + min * 60000)), note });
  const timeline: TimelineStep[] = [
    mk(-180, "News published", "news", r.source), mk(-172, "Analysed", "analyst", `Event Score ${scores.event}`), mk(-60, "Sector checked", "sector", `Sector Score ${scores.sector}`),
    mk(-30, "Stock picked", "stock", `Stock Score ${scores.stock}`), mk(-8, "Risk approved", "risk", `${checks.length} of ${checks.length} checks passed`),
    mk(0, "Order placed", "executor", `Bracket order, ${r.qty} shares`), mk(1, "Filled", "executor", `at $${r.entry.toFixed(2)}`),
  ];
  if (t.closeTs) {
    const c = t.closeTs.getTime();
    timeline.push({ step: "Exit triggered", agent: "manager", at: iso(new Date(c - 120000)), note: r.exitReason ?? "" }, { step: "Closed", agent: "executor", at: iso(t.closeTs), note: `at $${r.exit!.toFixed(2)}` });
  }
  const buy = r.side === "LONG" ? "buy" : "sell"; const sell = r.side === "LONG" ? "sell" : "buy";
  const fills = [{ t: iso(new Date(o + 60000)), side: buy, qty: r.qty, price: r.entry }, ...(t.closeTs ? [{ t: iso(t.closeTs), side: sell, qty: r.qty, price: r.exit! }] : [])];
  const learnDelta = r.pnl > 0 ? 0.02 : -0.03;
  return {
    ...r, why: t.spec[12], news, scores,
    plan: { entry: r.entry, stop: r.stop!, target: r.target!, qty: r.qty, sizePct: r.sizePct, sizeUsd, r: r2(stopDist), rewardRisk: rr, lastExitDay: iso(new Date(DAYS[Math.max(0, daysAgoOf(r.openedAt) - 2)])).slice(0, 10), riskUsd: r2(stopDist * r.qty) },
    checks, timeline,
    sectorContext: { etf: SECTORS[r.sector], etfReturnPct: r2(0.4 + (t.seed % 30) / 20 * sign), spyReturnPct: r2(0.2 + (t.seed % 10) / 25), note: `${r.sector} was ${sign > 0 ? "moving with" : "moving against"} the news and had not fully priced it in.` },
    learning: t.closeTs ? { source: r.source, before: s.trust, after: r2(s.trust + learnDelta), note: `${r.source} trust ${s.trust.toFixed(2)} to ${(s.trust + learnDelta).toFixed(2)} after a ${r.pnl > 0 ? "win" : "loss"}.` } : null,
    alpacaOrderIds: [`demo-${r.id}-parent`, `demo-${r.id}-stop`, `demo-${r.id}-target`], fills,
  };
}

export async function getNews(limit: number): Promise<NewsCard[]> { return NEWS.slice(0, limit); }

export async function getTicker(): Promise<TickerItem[]> {
  const out: TickerItem[] = []; const quotes: TickerItem[] = [
    ...INDICES.map(([sym, , c]) => ({ kind: "quote" as const, text: `${sym}`, sym, changePct: c })),
    ...sectorTiles().map((s) => ({ kind: "quote" as const, text: s.etf, sym: s.etf, changePct: s.changePct })),
  ];
  const news = NEWS.slice(0, 12);
  news.forEach((n, i) => { out.push({ kind: "news", text: n.headline, url: n.tradeId ? `/trade/${n.tradeId}` : n.url, at: n.publishedAt, direction: n.direction }); if (i % 2 === 1 && quotes.length) out.push(quotes.shift()!); });
  return out.concat(quotes);
}

// ---------- agent events (time-driven, deterministic) ----------
const CYCLE_MS = 60000;
const AGENTS: AgentName[] = ["ingest", "analyst", "sector", "stock", "risk", "executor", "manager", "learner", "reporter", "mail"];
// [agent, startSec, endSec, handoff to, label]
function cyclePlan(c: number) {
  const blocked = c % 3 === 1; const n = 6 + (c % 7);
  const p: { a: AgentName; s: number; e: number; to?: AgentName; label?: string; st: AgentStatus; sum: string; item: string | null }[] = [
    { a: "ingest", s: 0, e: 4, to: "analyst", label: `${n} new items`, st: "done", sum: `Fetched ${n} new news items from 5 sources`, item: null },
    { a: "analyst", s: 4, e: 10, to: "sector", label: `${Math.max(1, n % 4)} events`, st: "done", sum: `Classified ${n} items, ${Math.max(1, n % 4)} cleared the Event Score of 60`, item: `news-${c}` },
    { a: "sector", s: 10, e: 14, to: "stock", label: "2 sector checks", st: "done", sum: "Checked sector ETFs against the news direction", item: `news-${c}` },
    { a: "stock", s: 14, e: 19, to: "risk", label: "1 pick", st: "done", sum: `Picked ${TRADES[(c * 3) % TRADES.length].row.ticker} over its sector peers`, item: `cand-${c}` },
    blocked
      ? { a: "risk", s: 19, e: 22, st: "blocked", sum: "Vetoed: sector already at the 25% cap", item: `cand-${c}` }
      : { a: "risk", s: 19, e: 22, to: "executor", label: "1 approved order", st: "done", sum: "All risk checks passed", item: `cand-${c}` },
    ...(blocked ? [] : [{ a: "executor" as AgentName, s: 22, e: 26, to: undefined, label: undefined, st: "done" as AgentStatus, sum: "Bracket order accepted by Alpaca paper", item: `cand-${c}` }]),
    ...(c % 2 === 0 ? [{ a: "manager" as AgentName, s: 30, e: 33, st: "done" as AgentStatus, sum: "Checked 7 open positions against stops and targets", item: null }] : []),
    ...(c % 5 === 0 ? [{ a: "learner" as AgentName, s: 36, e: 40, st: "done" as AgentStatus, sum: "Updated source trust from closed trades", item: null }] : []),
    ...(c % 9 === 4 ? [{ a: "mail" as AgentName, s: 42, e: 45, st: "done" as AgentStatus, sum: "Checked inbox, no instructions pending", item: null }] : []),
  ];
  return p;
}
function eventsUpTo(nowMs: number, fromCycle: number): AgentEvent[] {
  const evs: AgentEvent[] = []; const cNow = Math.floor(nowMs / CYCLE_MS);
  for (let c = fromCycle; c <= cNow; c++) {
    const base = c * CYCLE_MS; const plan = cyclePlan(c);
    plan.forEach((p, i) => {
      const st = base + p.s * 1000, en = base + p.e * 1000;
      const id0 = c * 40 + i * 2;
      if (st <= nowMs) evs.push({ id: id0, agent: p.a, status: "running", startedAt: iso(new Date(st)), endedAt: null, itemId: p.item, summary: null, handoff: null });
      if (en <= nowMs) evs.push({ id: id0 + 1, agent: p.a, status: p.st, startedAt: iso(new Date(st)), endedAt: iso(new Date(en)), itemId: p.item, summary: p.sum, handoff: p.to ? { to: p.to, label: p.label! } : null });
    });
  }
  return evs.sort((a, b) => a.id - b.id);
}
function statsAt(nowMs: number): AgentStat[] {
  const evs = eventsUpTo(nowMs, Math.floor(nowMs / CYCLE_MS) - 6);
  const cyc = Math.floor(nowMs / CYCLE_MS); const sec = (nowMs % CYCLE_MS) / 1000;
  return AGENTS.map((a) => {
    const mine = evs.filter((e) => e.agent === a); const last = mine[mine.length - 1];
    const base = a === "ingest" ? 212 : a === "analyst" ? 212 : a === "sector" ? 31 : a === "stock" ? 18 : a === "risk" ? 9 : a === "executor" ? 6 : 1;
    const startSecs = cyclePlan(cyc).find((p) => p.a === a)?.s ?? 0;
    const next = a === "reporter" ? 3 * 3600 : a === "mail" ? 600 : a === "learner" ? 1800 : a === "manager" ? 900 : Math.max(1, Math.round(60 - sec + startSecs));
    return { agent: a, status: last ? last.status : "idle", processedToday: base + cyc % 9, lastRun: last ? last.endedAt ?? last.startedAt : minsAgo(30), nextRunInSec: last?.status === "running" ? null : next, lastSummary: [...mine].reverse().find((e) => e.summary)?.summary ?? null };
  });
}
export async function getAgentEvents(sinceId: number) {
  const now = Date.now(); const cNow = Math.floor(now / CYCLE_MS);
  const from = sinceId > 0 ? Math.max(cNow - 1, Math.floor(sinceId / 40)) : cNow - 2;
  const events = eventsUpTo(now, from).filter((e) => e.id > sinceId);
  const lastId = events.length ? events[events.length - 1].id : sinceId;
  return { events, stats: statsAt(now), lastId };
}
export async function getWorkflow(): Promise<WorkflowData> {
  const { events, stats, lastId } = await getAgentEvents(0); const d = await getDashboard("karthik");
  const open = marketState();
  return { agents: stats, recent: events.slice(-60), lastEventId: lastId, funnel: d.funnel,
    schedule: [
      { label: "Ingest and analyse news (every minute in demo)", at: null }, { label: "Pre-open candidate review", at: open.nextOpen },
      { label: "Position check", at: open.nextOpen }, { label: "Evening report email", at: null } ] };
}

// ---------- charts ----------
export async function getChart(symbol: string, tf: ChartData["tf"], tradeId?: number): Promise<ChartData> {
  const t = tradeId ? byId(tradeId) : TRADES.find((x) => x.row.ticker === symbol);
  const base = t?.row.entry ?? 100 + (hash(symbol) % 300); const r = rng(hash(symbol + tf));
  const step = tf === "1D" ? 300 : tf === "5D" ? 1800 : 86400; const n = tf === "1D" ? 78 : tf === "5D" ? 65 : 40;
  const times: number[] = [];
  if (tf === "1D") { const d0 = DAYS[0].getTime() / 1000 + (14 * 60 + 30) * 60; for (let i = 0; i < n; i++) times.push(d0 + i * step); }
  else if (tf === "5D") { for (let d = 4; d >= 0; d--) for (let i = 0; i < 13; i++) times.push(DAYS[d].getTime() / 1000 + (14 * 60 + 30) * 60 + i * step); }
  else { for (let d = n - 1; d >= 0; d--) times.push(DAYS[d].getTime() / 1000 + 14.5 * 3600); }
  const snap = (ts: number) => { let bi = 0, bd = Infinity; times.forEach((x, i) => { const dd = Math.abs(x - ts); if (dd < bd) { bd = dd; bi = i; } }); return bi; };
  const sign = t?.row.side === "SHORT" ? -1 : 1;
  const anchors: [number, number][] = [];
  const entryT = t ? t.openTs.getTime() / 1000 + 60 : 0; const exitT = t?.closeTs ? t.closeTs.getTime() / 1000 : 0;
  const inRange = (ts: number) => ts >= times[0] - step && ts <= times[times.length - 1] + step;
  const eI = t && inRange(entryT) ? snap(entryT) : -1; const xI = t?.closeTs && inRange(exitT) ? snap(exitT) : -1;
  const lastPrice = t ? (t.row.exit ?? t.row.last ?? base) : base;
  if (eI >= 0) anchors.push([eI, base]); if (xI >= 0) anchors.push([xI, t!.row.exit!]);
  anchors.push([n - 1, lastPrice]);
  if (eI < 0) anchors.unshift([0, base * (1 + sign * (-0.01 + r() * 0.02))]);
  anchors.sort((a, b) => a[0] - b[0]);
  const path: number[] = []; let w = 0;
  for (let i = 0; i < n; i++) { w += (r() - 0.5) * base * (tf === "1D" ? 0.0025 : 0.007); path.push(w); }
  // bridge noise so it hits anchors
  const target: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    let a = anchors[0], b = anchors[anchors.length - 1];
    for (let k = 0; k < anchors.length - 1; k++) if (i >= anchors[k][0] && i <= anchors[k + 1][0]) { a = anchors[k]; b = anchors[k + 1]; }
    const f = b[0] === a[0] ? 0 : (i - a[0]) / (b[0] - a[0]);
    const ba = path[a[0]], bb = path[b[0]]; const bridge = path[i] - (ba + (bb - ba) * f);
    target[i] = a[1] + (b[1] - a[1]) * f + (i < anchors[0][0] || i > anchors[anchors.length - 1][0] ? path[i] - path[anchors[0][0]] : bridge);
  }
  const candles: Candle[] = target.map((c, i) => {
    const o = i ? target[i - 1] : c * 0.998; const hi = Math.max(o, c) * (1 + r() * 0.0025), lo = Math.min(o, c) * (1 - r() * 0.0025);
    return { time: times[i], open: r2(o), high: r2(hi), low: r2(lo), close: r2(c), volume: Math.round(800000 * (0.6 + r()) * (tf === "1D" ? 1 : tf === "5D" ? 3 : 14)) };
  });
  const markers: ChartData["markers"] = []; const lines: ChartData["lines"] = [];
  if (t) {
    const buy = t.row.side === "LONG" ? "BUY" : "SHORT", sell = t.row.side === "LONG" ? "SELL" : "COVER";
    if (eI >= 0) markers.push({ time: times[eI], side: buy, price: t.row.entry, tradeId: t.row.id });
    if (xI >= 0) markers.push({ time: times[xI], side: sell, price: t.row.exit!, tradeId: t.row.id });
    lines.push({ kind: "entry", price: t.row.entry }, { kind: "stop", price: t.row.stop! }, { kind: "target", price: t.row.target! });
  }
  return { symbol, tf, candles, markers, lines };
}

// ---------- orders / skipped ----------
export async function getOrders(): Promise<OrderRow[]> {
  const out: OrderRow[] = [];
  TRADES.forEach((t) => {
    const r = t.row; const buy = r.side === "LONG" ? "buy" : "sell"; const sell = buy === "buy" ? "sell" : "buy";
    out.push({ id: `demo-${r.id}-parent`, symbol: r.ticker, side: buy, type: "limit", qty: r.qty, filledQty: r.qty, avgPrice: r.entry, status: "filled", orderClass: "bracket", submittedAt: iso(t.openTs), filledAt: iso(new Date(t.openTs.getTime() + 60000)), tradeId: r.id });
    if (t.closeTs) out.push({ id: `demo-${r.id}-exit`, symbol: r.ticker, side: sell, type: r.exitReason === "stop" ? "stop" : r.exitReason === "target" ? "limit" : "market", qty: r.qty, filledQty: r.qty, avgPrice: r.exit, status: "filled", orderClass: "bracket", submittedAt: iso(t.openTs), filledAt: iso(t.closeTs), tradeId: r.id });
    else out.push({ id: `demo-${r.id}-stop`, symbol: r.ticker, side: sell, type: "stop", qty: r.qty, filledQty: 0, avgPrice: null, status: "new", orderClass: "bracket", submittedAt: iso(t.openTs), filledAt: null, tradeId: r.id });
  });
  return out.sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt));
}
export async function getSkipped(): Promise<SkippedRow[]> {
  const gates = ["event", "sector", "stock", "risk"];
  return EXTRA_NEWS.filter((n) => n[3].startsWith("Skipped")).map(([h, , es, outcome], i) => ({
    id: 100 + i, at: minsAgo(40 + i * 53), ticker: ["INTC", "TGT", "SLB", "C", null, "NFLX", "FCX", "BMY", "PLD", "DAL"][i] ?? null, headline: h, url: `https://example.com/demo/news/${100 + i}`,
    gate: outcome.includes("Event") || outcome.includes("source") || outcome.includes("priced") ? gates[0] : outcome.includes("Sector") ? gates[1] : outcome.includes("Stock") ? gates[2] : gates[3],
    reason: outcome.replace("Skipped: ", ""), eventScore: es,
  }));
}

// ---------- costs / learning ----------
export async function getCosts(): Promise<CostsData> {
  const r = rng(11); let cum = 0;
  const days = DAYS.slice(0, 11).reverse().map((d) => { const llm = r2(0.8 + r() * 1.1); const host = 0; cum += llm + host; const calls = Math.round(90 + r() * 80);
    return { date: d.toISOString().slice(0, 10), llmUsd: llm, hostingUsd: host, totalUsd: r2(llm + host), tokensIn: calls * 3200, tokensOut: calls * 420, calls }; });
  return { days, cumulativeUsd: r2(cum), costPerTrade: r2(cum / TRADES.length), apiErrors: 3,
    heartbeats: AGENTS.map((a, i) => ({ agent: a, at: minsAgo(i < 6 ? 1 : 8 + i * 3) })),
    configHistory: [
      { at: minsAgo(60 * 30), key: "sizing.max_new_money_per_day_pct", from: 30, to: 25, source: "Email from Karthik" },
      { at: minsAgo(60 * 90), key: "gates.trade_entry_default", from: 65, to: 67, source: "Email from Karthik" } ],
    emails: [
      { dir: "out", at: minsAgo(60 * 15), party: "karthik@example.com", subject: "Anchorline daily report", status: "sent" },
      { dir: "in", at: minsAgo(60 * 30), party: "karthik@example.com", subject: "Lower daily new-money limit to 25%", status: "applied" },
      { dir: "out", at: minsAgo(60 * 39), party: "anand@example.com", subject: "Anchorline daily report", status: "sent" } ],
    db: { sizeMb: 41.3, limitMb: 512 } };
}
export async function getLearning(): Promise<LearningData> {
  const sources: TrustRow[] = Object.entries(SRC).map(([source, v]) => {
    const rg = rng(hash(source)); const cl = closed().filter((t) => t.row.source === source); const wins = cl.filter((t) => t.row.pnl > 0).length;
    let p = v.trust; const history = [p]; for (let i = 0; i < 10; i++) { p = Math.max(0.2, Math.min(1, p + (rg() - 0.5) * 0.05)); history.push(r2(p)); }
    return { source, category: v.kind, prior: v.trust, learned: history[10], closed: cl.length, wins, losses: cl.length - wins, history };
  });
  return { sources, log: [
    { at: minsAgo(60 * 20), line: "Alpaca News on earnings lowered 0.70 to 0.67 after loss on AMD" },
    { at: minsAgo(60 * 44), line: "SEC EDGAR raised 0.90 to 0.92 after win on LLY" },
    { at: minsAgo(60 * 70), line: "Reuters RSS unchanged at 0.65, fewer than 3 closed trades" } ] };
}

// ---------- rubrics ----------
export async function getRubrics(): Promise<RubricsView> {
  const root = process.cwd();
  const rubrics = YAML.parse(fs.readFileSync(path.join(root, "config/rubrics.yaml"), "utf8")) as Record<string, unknown>;
  const markdown = fs.readFileSync(path.join(root, "docs/RUBRICS.md"), "utf8");
  const prior = (rubrics.source_prior_trust ?? {}) as Record<string, number>;
  const l = await getLearning();
  const learnedTrust = Object.entries(prior).map(([source, p]) => { const f = l.sources.find((s) => s.category === source); return { source, prior: p, learned: f ? f.learned : p }; });
  return { rubrics, learnedTrust, markdown, pdfAvailable: fs.existsSync(path.join(root, "public/Anchorline_Scoring_Rubrics.pdf")) };
}
export async function getHealth() { return { ok: true, checks: { database: "ok (demo)", alpaca: "ok (demo)", llm: "ok (demo)", news: "ok (demo)" }, at: new Date().toISOString() }; }
