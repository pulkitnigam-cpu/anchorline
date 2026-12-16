// Real read-side for the dashboard: Neon (what the agents recorded) + Alpaca (account/positions/prices). Cached so pages still render if Alpaca is slow.
import { estimateCosts } from "./costs-estimate";
import fs from "node:fs";
import path from "node:path";
import { alpaca, mid } from "./alpaca";
import { q, kvGet, kvSet } from "./db";
import { getConfig } from "./config";
import { rubricsRaw } from "./rubrics";
import { llmConfigured } from "./llm";
import { mailConfigured } from "./mailer";
import { env } from "./env";
import { dayOfHold, etDate } from "./time";
import { getSession, tradingCalendar } from "./session";
import { dailyBars, snaps } from "./agents/market";
import { universe, sectorOf, SECTOR_ETFS } from "./sources";
import type * as T from "./types";

const N = (x: unknown, d = 0) => (x === null || x === undefined || x === "" ? d : Number(x));
const iso = (x: unknown) => (x ? new Date(x as string).toISOString() : "");
async function cachedAlpaca<V>(key: string, fn: () => Promise<V>, fallback: V): Promise<V> {
  try { const v = await Promise.race([fn(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("slow")), 8000))]); await kvSet(key, v); return v; }
  catch { return (await kvGet<V>(key)) ?? fallback; }
}
// Falls back to plain weekdays (no holiday knowledge) if the broker calendar is unreachable, so read-only pages still render.
const tradingDays = async () => {
  try { return (await tradingCalendar()).map((d) => d.date); }
  catch { const out: string[] = []; for (let i = -20; i <= 25; i++) { const d = new Date(Date.now() + i * 86400e3); if (d.getUTCDay() % 6 !== 0) out.push(d.toISOString().slice(0, 10)); } return out; }
};

function rowToTrade(t: any, days: string[], today: string, last?: number | null): T.TradeRow {
  const open = t.status === "OPEN" || t.status === "PENDING"; const entryDay = String(t.entry_day ?? today).slice(0, 10);
  const closedDay = t.closed_at ? etDate(t.closed_at) : today; const dh = dayOfHold(entryDay, open ? today : closedDay, days);
  const dir = t.side === "SHORT" ? -1 : 1; const entry = N(t.entry ?? t.plan?.entry);
  const pnl = open ? (last && entry ? dir * (last - entry) * N(t.qty) : 0) : N(t.pnl); const pnlPct = open ? (last && entry ? (dir * (last - entry)) / entry * 100 : 0) : N(t.pnl_pct);
  return { id: Number(t.id), ticker: t.ticker, name: t.name ?? undefined, sector: t.sector ?? "", side: t.side, status: open ? "OPEN" : "CLOSED", openedAt: iso(t.opened_at ?? t.created_at), closedAt: t.closed_at ? iso(t.closed_at) : null, qty: N(t.qty), entry, exit: t.exit == null ? null : N(t.exit), last: last ?? null, pnl, pnlPct, daysHeld: dh, dayOfHold: dh, exitReason: (t.exit_reason ?? null) as T.ExitReason, headline: t.headline ?? "", source: t.source ?? "", newsUrl: t.url ?? "", tradeScore: N(t.trade_score), stop: t.stop == null ? null : N(t.stop), target: t.target == null ? null : N(t.target), sizePct: N(t.size_pct) };
}
const TRADE_SQL = "select t.*, n.headline, n.url from trades t join news_items n on n.id=t.news_id";

export const getTrades: T.DataApi["getTrades"] = async (f) => {
  const days = await tradingDays(); const today = etDate(); const where: string[] = ["t.status in ('OPEN','CLOSED')"]; const p: unknown[] = [];
  const add = (sql: string, v: unknown) => { p.push(v); where.push(sql.replace("?", `$${p.length}`)); };
  if (f.sector) add("t.sector = ?", f.sector); if (f.ticker) add("t.ticker = ?", f.ticker.toUpperCase()); if (f.source) add("t.source = ?", f.source);
  if (f.status === "open") where.push("t.status='OPEN'"); if (f.status === "closed") where.push("t.status='CLOSED'");
  if (f.result === "win") where.push("t.status='CLOSED' and t.pnl > 0"); if (f.result === "loss") where.push("t.status='CLOSED' and t.pnl <= 0");
  if (f.from) add("coalesce(t.opened_at, t.created_at) >= ?::timestamptz", f.from); if (f.to) add("coalesce(t.opened_at, t.created_at) <= ?::timestamptz", f.to + "T23:59:59Z");
  if (f.q) { p.push(`%${f.q}%`); const i = p.length; where.push(`(t.ticker ilike $${i} or n.headline ilike $${i} or t.source ilike $${i})`); }
  const cols: Record<string, string> = { opened: "t.opened_at", closed: "t.closed_at", ticker: "t.ticker", pnl: "t.pnl", score: "t.trade_score", sector: "t.sector" };
  const order = `${cols[f.sort ?? "opened"] ?? "t.opened_at"} ${f.dir === "asc" ? "asc" : "desc"} nulls last`;
  const sql = `${TRADE_SQL} where ${where.join(" and ")} order by ${order} limit 500`;
  const rows = await q<any>(sql, p);
  const open = rows.filter((r) => r.status === "OPEN").map((r) => r.ticker); const sn = open.length ? await snaps(open).catch(() => ({})) : {};
  return rows.map((r) => rowToTrade(r, days, today, mid((sn as any)[r.ticker]) || null));
};

export const getTrade: T.DataApi["getTrade"] = async (id) => {
  const r = (await q<any>(`${TRADE_SQL} where t.id=$1`, [id]))[0]; if (!r) return null;
  const days = await tradingDays(); const today = etDate();
  const ev = (await q<any>("select * from events where id=$1", [r.event_id]))[0]; const news = (await q<any>("select * from news_items where id=$1", [r.news_id]))[0];
  const dups = await q<any>("select source, url from news_items where duplicate_of=$1 limit 3", [r.news_id]);
  const tl = await q<any>("select step, agent, at, note from trade_timeline where trade_id=$1 order by at, id", [id]);
  const fills = await q<any>("select at, side, qty, price from fills where trade_id=$1 order by at", [id]); const ords = await q<any>("select id from orders where trade_id=$1", [id]);
  const learning = (await q<any>("select source, before, after, note from trust_updates where trade_id=$1 order by id limit 1", [id]))[0];
  const sig = (await q<any>("select * from sector_signals where event_id=$1 order by id desc limit 1", [r.event_id]))[0];
  const sc = r.scores ?? {}; const plan = r.plan ?? {}; const last = r.status === "OPEN" ? mid((await snaps([r.ticker]).catch(() => ({})) as any)[r.ticker]) : null;
  const base = rowToTrade(r, days, today, Number.isFinite(last) ? last : null);
  return {
    ...base, why: r.why ?? "",
    news: { id: Number(news.id), headline: news.headline, source: news.source, sourceKind: news.source_kind, url: news.url, publishedAt: iso(news.published_at), trust: N(ev?.source_trust, 0.7), summary: ev?.summary ?? news.summary ?? "", scope: ev?.scope, direction: ev?.direction, corroboration: dups.map((d) => ({ source: d.source, url: d.url })) },
    scores: { event: N(sc.event), sector: N(sc.sector), stock: N(sc.stock), trade: N(sc.trade, N(r.trade_score)), eventParts: sc.eventParts && Object.keys(sc.eventParts).length ? sc.eventParts : { materiality: N(ev?.materiality), surprise: N(ev?.surprise), novelty: N(ev?.novelty), source_trust: N(ev?.source_trust) * 100, confidence: N(ev?.confidence) }, sectorParts: sc.sectorParts ?? sig?.parts ?? {}, stockParts: sc.stockParts ?? {} },
    plan: { entry: N(plan.entry), stop: N(r.stop ?? plan.stop), target: N(r.target ?? plan.target), qty: N(r.qty ?? plan.qty), sizePct: N(r.size_pct), sizeUsd: N(plan.sizeUsd), r: N(plan.r), rewardRisk: N(plan.rewardRisk), lastExitDay: String(r.hard_exit_day ?? "").slice(0, 10), riskUsd: N(plan.riskUsd) },
    checks: r.checks ?? [], timeline: tl.map((s) => ({ step: s.step, agent: s.agent, at: iso(s.at), note: s.note ?? undefined })),
    sectorContext: { etf: sig?.etf ?? plan.etf ?? "", etfReturnPct: N(plan.etfReturnPct), spyReturnPct: N(plan.spyReturnPct), note: sig?.note ?? plan.sectorNote ?? "" },
    learning: learning ? { source: learning.source, before: N(learning.before), after: N(learning.after), note: learning.note } : null,
    alpacaOrderIds: ords.map((o) => o.id), fills: fills.map((f) => ({ t: iso(f.at), side: f.side, qty: N(f.qty), price: N(f.price) })),
  };
};

export const getNews: T.DataApi["getNews"] = async (limit) => {
  const rows = await q<any>(`select n.id, n.headline, n.source, n.url, n.published_at, n.tickers, e.id eid, e.scope, e.direction, e.event_score, e.sectors, e.source_trust, e.outcome, e.tickers_named, t.id tid, t.ticker tticker
    from news_items n left join events e on e.news_id=n.id left join trades t on t.event_id=e.id and t.status in ('OPEN','CLOSED','PENDING') where n.duplicate_of is null order by n.published_at desc limit $1`, [limit]);
  return rows.map((r) => ({ id: Number(r.id), headline: r.headline, source: r.source, trust: N(r.source_trust, 0.65), publishedAt: iso(r.published_at), url: r.url, scope: r.scope ?? null, direction: r.direction ?? null, eventScore: r.event_score == null ? null : N(r.event_score), sectors: (r.sectors ?? []).map((s: any) => s.sector), outcome: r.tid ? `Traded ${r.tticker}` : r.eid ? (r.outcome === "pending" ? "Analysed — waiting for next check" : String(r.outcome).replace(/^approved: /, "Approved: ")) : "Pending analysis", tradeId: r.tid ? Number(r.tid) : null, tickers: r.tickers_named ?? r.tickers ?? [] }));
};

export const getTicker: T.DataApi["getTicker"] = async () => {
  const u = universe(); const syms = [...u.index_proxies, ...Object.values(u.sectors).map((s) => s.etf)];
  const items: T.TickerItem[] = []; const bars = await dailyBars(syms).catch(() => ({} as any)); const sn = await snaps(syms).catch(() => ({} as any));
  for (const s of syms) { const px = mid((sn as any)[s]); const pc = (sn as any)[s]?.prevDailyBar?.c ?? (bars[s]?.[bars[s].length - 2]?.c); if (Number.isFinite(px) && pc) items.push({ kind: "quote", text: s, sym: s, changePct: ((px - pc) / pc) * 100 }); }
  const news = await getNews(14);
  const nitems = news.filter((n) => n.eventScore !== null || true).slice(0, 12).map<T.TickerItem>((n) => ({ kind: "news", text: n.headline, url: n.url, at: n.publishedAt, direction: n.direction }));
  const out: T.TickerItem[] = []; const qs = [...items];
  nitems.forEach((n, i) => { out.push(n); if (i % 3 === 2 && qs.length) out.push(qs.shift()!); }); out.push(...qs);
  return out;
};

const AGENTS: T.AgentName[] = ["ingest", "analyst", "sector", "stock", "risk", "executor", "manager", "learner", "reporter", "mail"];
export const getAgentEvents: T.DataApi["getAgentEvents"] = async (sinceId) => {
  const rows = await q<any>("select * from agent_events where id > $1 order by id asc limit 120", [sinceId]);
  const events = rows.map<T.AgentEvent>((r) => ({ id: Number(r.id), agent: r.agent, status: r.status, startedAt: iso(r.started_at), endedAt: r.ended_at ? iso(r.ended_at) : null, itemId: r.item_id, summary: r.summary, handoff: r.handoff_to ? { to: r.handoff_to, label: r.handoff_label ?? "" } : null }));
  const last = await q<any>("select coalesce(max(id),0) m from agent_events");
  const hb = await q<any>("select at from heartbeats where agent='orchestrator'"); const since = hb[0] ? (Date.now() - new Date(hb[0].at).getTime()) / 1000 : null;
  const stats: T.AgentStat[] = [];
  for (const a of AGENTS) {
    const l = (await q<any>("select status, started_at, ended_at, summary from agent_events where agent=$1 order by id desc limit 1", [a]))[0]; const c = await q<any>("select count(*) n from agent_events where agent=$1 and started_at::date = now()::date", [a]);
    stats.push({ agent: a, status: l ? (l.status === "running" && Date.now() - new Date(l.started_at).getTime() > 5 * 60000 ? "failed" : l.status) : "idle", processedToday: Number(c[0].n), lastRun: l ? iso(l.ended_at ?? l.started_at) : null, nextRunInSec: since == null ? null : Math.max(0, Math.round(300 - since)), lastSummary: l?.summary ?? null });
  }
  return { events, stats, lastId: Number(last[0].m) };
};

export const getWorkflow: T.DataApi["getWorkflow"] = async () => {
  const [ev, sess] = await Promise.all([getAgentEvents(Math.max(0, 0)), getSession().catch(() => null)]);
  const recent = (await q<any>("select * from agent_events order by id desc limit 60")).reverse().map<T.AgentEvent>((r) => ({ id: Number(r.id), agent: r.agent, status: r.status, startedAt: iso(r.started_at), endedAt: r.ended_at ? iso(r.ended_at) : null, itemId: r.item_id, summary: r.summary, handoff: r.handoff_to ? { to: r.handoff_to, label: r.handoff_label ?? "" } : null }));
  return { agents: ev.stats, recent, lastEventId: ev.lastId, funnel: await funnel(), schedule: scheduleOf(sess) };
};
function scheduleOf(s: Awaited<ReturnType<typeof getSession>> | null) {
  const o = s?.openAt ?? s?.nextOpen ?? null, c = s?.closeAt ?? s?.nextClose ?? null; const at = (d: Date | null, m: number) => (d ? new Date(d.getTime() + m * 60000).toISOString() : null);
  return [{ label: "Every ~5 min: ingest news, check inbox", at: null }, { label: "Open − 120 min: overnight sweep and analysis", at: at(o, -120) }, { label: "Open − 60 min: daily investor report", at: at(o, -60) }, { label: "Open + 5 min: place approved entries", at: at(o, 5) }, { label: "Market hours: manage stops, targets, thesis", at: null }, { label: "Close − 60 min: day-3 forced-exit sweep", at: at(c, -60) }, { label: "After close: learn from closed trades", at: at(c, 15) }];
}
async function funnel() {
  const d = etDate(); const one = async (s: string) => Number((await q<any>(s, [d]))[0].n);
  return { news: await one("select count(*) n from news_items where published_at::date = $1::date or fetched_at::date = $1::date"), events: await one("select count(*) n from events where created_at::date = $1::date"), sectorChecks: await one("select count(*) n from sector_signals where created_at::date = $1::date"), stockPicks: await one("select count(*) n from decisions where created_at::date = $1::date"), trades: await one("select count(*) n from trades where created_at::date = $1::date and status <> 'CANCELLED'") };
}

export const getDashboard: T.DataApi["getDashboard"] = async (view) => {
  const cfg = await getConfig(); const [sess, days] = await Promise.all([getSession().catch(() => null), tradingDays()]);
  const scale = view === "family" ? cfg.family_share_pct / 100 : 1;
  const acct = await cachedAlpaca("cache:acct", () => alpaca.account(), null as any); const positions = await cachedAlpaca("cache:pos", () => alpaca.positions(), [] as any[]);
  const equity0 = acct ? Number(acct.equity) : cfg.paper_start_equity, lastEq = acct ? Number(acct.last_equity) || equity0 : equity0, cash0 = acct ? Number(acct.cash) : equity0;
  const u = universe(); const etfs = SECTOR_ETFS(); const syms = [...u.index_proxies, ...Object.values(etfs), ...positions.map((p: any) => p.symbol)];
  const bars = await dailyBars(syms).catch(() => ({} as any)); const sn = await snaps(syms).catch(() => ({} as any));
  const chg = (s: string) => { const px = mid((sn as any)[s]); const pc = (sn as any)[s]?.prevDailyBar?.c ?? bars[s]?.[bars[s].length - 2]?.c; return { price: Number.isFinite(px) ? px : (bars[s]?.at(-1)?.c ?? 0), pct: Number.isFinite(px) && pc ? ((px - pc) / pc) * 100 : 0 }; };
  const spark = (s: string) => (bars[s] ?? []).slice(-20).map((b: any) => b.c);
  const trades = await getTrades({ sort: "opened", dir: "desc" }); const tradeByTicker = new Map(trades.filter((t) => t.status === "OPEN").map((t) => [t.ticker, t]));
  const pos: T.Position[] = positions.map((p: any) => { const dir = p.side === "short" ? -1 : 1; const t = tradeByTicker.get(p.symbol); const mv = Math.abs(Number(p.market_value)); return { ticker: p.symbol, sector: sectorOf(p.symbol) ?? "—", side: dir === -1 ? "SHORT" : "LONG", qty: Math.abs(Number(p.qty)) * scale, avg: Number(p.avg_entry_price), last: Number(p.current_price), dayChangePct: Number(p.change_today) * 100, pnl: Number(p.unrealized_pl) * scale, pnlPct: Number(p.unrealized_plpc) * 100, pctOfPortfolio: (mv / equity0) * 100, dayOfHold: t?.dayOfHold ?? 1, maxDays: cfg.max_hold_days, stop: t?.stop ?? null, target: t?.target ?? null, tradeId: t?.id ?? null, spark: spark(p.symbol) }; });
  const longMV = acct ? Number(acct.long_market_value) : 0, shortMV = acct ? Math.abs(Number(acct.short_market_value)) : 0;
  const closed = trades.filter((t) => t.status === "CLOSED"); const wins = closed.filter((t) => t.pnl > 0).length;
  const curve = await q<any>("select t, equity from equity_points order by t"); const step = Math.max(1, Math.ceil(curve.length / 400));
  const equityCurve = [{ t: iso(curve[0]?.t ?? new Date(Date.now() - 3600e3)), equity: cfg.paper_start_equity * scale }, ...curve.filter((_, i) => i % step === 0).map((c: any) => ({ t: iso(c.t), equity: N(c.equity) * scale }))];
  const dp = await q<any>("select date::text d, day_pnl from daily_snapshots order by date");
  const bySector = new Map<string, number>(); for (const p of pos) bySector.set(p.sector, (bySector.get(p.sector) ?? 0) + p.pctOfPortfolio);
  const sectors = Object.entries(u.sectors).map<T.SectorTile>(([sector, v]) => ({ sector, etf: v.etf, price: chg(v.etf).price, changePct: chg(v.etf).pct, spark: spark(v.etf) }));
  const fn = await funnel(); const todayTrades = trades.filter((t) => etDate(t.openedAt) === etDate());
  let banner: string | null = null;
  if (sess?.isTradingDay && !todayTrades.length && sess.openAt && sess.now > new Date(sess.openAt.getTime() - 55 * 60000)) {
    const why = (await q<any>("select gate, count(*) n from skipped_ideas where created_at > now() - interval '24 hours' group by gate order by n desc limit 1"))[0];
    banner = `No trade yet today — ${why ? `most ideas stopped at the ${why.gate} check` : "nothing has passed the quality bar"}. A trade without a good reason is worse than no trade.`;
  }
  const hb = (await q<any>("select at from heartbeats where agent='orchestrator'"))[0]; const age = hb ? (Date.now() - new Date(hb.at).getTime()) / 60000 : Infinity;
  const totalPnl = (equity0 - cfg.paper_start_equity) * scale, dayPnl = (equity0 - lastEq) * scale;
  const best = [...closed].sort((a, b) => b.pnl - a.pnl)[0] ?? null, worst = [...closed].sort((a, b) => a.pnl - b.pnl)[0] ?? null;
  const status = `The portfolio is ${usd(equity0 * scale)}, ${totalPnl >= 0 ? "up" : "down"} ${Math.abs((totalPnl / (cfg.paper_start_equity * scale)) * 100).toFixed(2)}% since the start. ${closed.length} of ${cfg.target_completed_trades} required trades are complete (${closed.length ? Math.round((wins / closed.length) * 100) + "% winners" : "none closed yet"}) and ${pos.length} position${pos.length === 1 ? " is" : "s are"} open.`;
  return {
    asOf: new Date().toISOString(),
    market: { isOpen: !!sess?.isOpen, nextOpen: iso(sess?.nextOpen), nextClose: iso(sess?.nextClose), label: sess?.isOpen ? "Market open" : "Market closed" },
    system: { status: age < 15 ? "RUNNING" : age < 90 ? "DEGRADED" : "STALE", lastHeartbeat: hb ? iso(hb.at) : null, llm: llmConfigured().ok ? llmConfigured().provider : "not configured" },
    account: { equity: equity0 * scale, cash: cash0 * scale, startEquity: cfg.paper_start_equity * scale, dayPnl, dayPnlPct: lastEq ? ((equity0 - lastEq) / lastEq) * 100 : 0, totalPnl, totalPnlPct: (totalPnl / (cfg.paper_start_equity * scale)) * 100, cashPct: (cash0 / equity0) * 100, grossExposurePct: ((longMV + shortMV) / equity0) * 100, largestPositionPct: Math.max(0, ...pos.map((p) => p.pctOfPortfolio)), shortBookPct: (shortMV / equity0) * 100, winRate: closed.length ? (wins / closed.length) * 100 : null, completed: closed.length, target: cfg.target_completed_trades },
    equityCurve, dailyPnl: dp.map((d: any) => ({ d: d.d, pnl: N(d.day_pnl) * scale })), allocation: [...bySector].map(([sector, pct]) => ({ sector, pct })), sectors,
    indices: u.index_proxies.map((s) => ({ sym: s, price: chg(s).price, changePct: chg(s).pct })), positions: pos, recentTrades: trades.slice(0, 8), bestTrade: best, worstTrade: worst, quietBanner: banner, statusParagraph: status, funnel: fn,
  };
};
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export const getChart: T.DataApi["getChart"] = async (symbol, tf, tradeId) => {
  const cfg = tf === "1D" ? { tfm: "5Min", days: 4 } : tf === "5D" ? { tfm: "30Min", days: 9 } : { tfm: "1Day", days: 45 };
  const start = new Date(Date.now() - cfg.days * 86400e3).toISOString(); const b = (await alpaca.bars([symbol], cfg.tfm, start).catch(() => ({} as Record<string, any[]>)))[symbol] ?? [];
  let candles = b.map((x) => ({ time: Math.floor(new Date(x.t).getTime() / 1000), open: x.o, high: x.h, low: x.l, close: x.c, volume: x.v }));
  if (tf === "1D" && candles.length) { const lastDay = etDate(candles[candles.length - 1].time * 1000); candles = candles.filter((c) => etDate(c.time * 1000) === lastDay); }
  const fills = await q<any>(tradeId ? "select f.*, t.side tside from fills f join trades t on t.id=f.trade_id where f.trade_id=$1" : "select f.*, t.side tside from fills f join trades t on t.id=f.trade_id where f.symbol=$1", [tradeId ?? symbol]);
  const markers = fills.map((f: any) => { const short = f.tside === "SHORT"; const entry = f.side === (short ? "sell" : "buy"); return { time: Math.floor(new Date(f.at).getTime() / 1000), side: (entry ? (short ? "SHORT" : "BUY") : short ? "COVER" : "SELL") as "BUY", price: N(f.price), tradeId: f.trade_id ? Number(f.trade_id) : null }; });
  const lines: T.ChartData["lines"] = []; if (tradeId) { const t = (await q<any>("select entry, stop, target, plan from trades where id=$1", [tradeId]))[0]; if (t) { lines.push({ kind: "entry", price: N(t.entry ?? t.plan?.entry) }, { kind: "stop", price: N(t.stop) }, { kind: "target", price: N(t.target) }); } }
  return { symbol, tf, candles, markers, lines };
};

export const getOrders: T.DataApi["getOrders"] = async () => (await q<any>("select * from orders order by submitted_at desc nulls last limit 300")).map((o) => ({ id: o.id, symbol: o.symbol, side: o.side, type: o.type, qty: N(o.qty), filledQty: N(o.filled_qty), avgPrice: o.filled_avg_price == null ? null : N(o.filled_avg_price), status: o.status, orderClass: o.order_class, submittedAt: iso(o.submitted_at), filledAt: o.filled_at ? iso(o.filled_at) : null, tradeId: o.trade_id ? Number(o.trade_id) : null }));
export const getSkipped: T.DataApi["getSkipped"] = async () => (await q<any>("select s.*, e.event_score from skipped_ideas s left join events e on e.id=s.event_id order by s.id desc limit 200")).map((s) => ({ id: Number(s.id), at: iso(s.created_at), ticker: s.ticker, headline: s.headline, url: s.url, gate: s.gate, reason: s.reason, eventScore: s.event_score == null ? null : N(s.event_score) }));

export const getCosts: T.DataApi["getCosts"] = async () => {
  const cfg = await getConfig(); const rows = await q<any>("select date::text d, llm_usd, tokens_in, tokens_out, calls from daily_costs order by date desc limit 30");
  const days = rows.map((r) => ({ date: r.d, llmUsd: N(r.llm_usd), hostingUsd: cfg.hosting_cost_per_day_usd, totalUsd: N(r.llm_usd) + cfg.hosting_cost_per_day_usd, tokensIn: N(r.tokens_in), tokensOut: N(r.tokens_out), calls: N(r.calls) }));
  const today = etDate(); if (!days.some((d) => d.date === today)) days.unshift({ date: today, llmUsd: 0, hostingUsd: cfg.hosting_cost_per_day_usd, totalUsd: cfg.hosting_cost_per_day_usd, tokensIn: 0, tokensOut: 0, calls: 0 });
  const done = Number((await q<any>("select count(*) n from trades where status='CLOSED'"))[0].n); const total = days.reduce((a, d) => a + d.totalUsd, 0);
  const errs = Number((await q<any>("select count(*) n from agent_logs where level='error' and at > now() - interval '7 days'"))[0].n);
  const hb = await q<any>("select agent, at from heartbeats"); const ch = await q<any>("select at, key, old_value, new_value, source from config_history order by id desc limit 30");
  const ein = await q<any>("select received_at at, from_addr, subject, action, sender_ok from emails_in order by id desc limit 15"), eout = await q<any>("select sent_at at, to_addr, subject, status from emails_out order by id desc limit 15");
  const size = await q<any>("select pg_database_size(current_database()) s").catch(() => [{ s: null }]);
  const estimate = estimateCosts({ priceIn: cfg.llm_price_per_mtok.input, priceOut: cfg.llm_price_per_mtok.output, hostingPerDay: cfg.hosting_cost_per_day_usd, pilotDays: cfg.pace_horizon_days, targetTrades: cfg.target_completed_trades, model: process.env.GEMINI_MODEL || "gemini-3-flash-preview" });
  return { estimate, days, cumulativeUsd: total, costPerTrade: done ? total / done : null, apiErrors: errs, heartbeats: AGENTS.map((a) => ({ agent: a, at: hb.find((h) => h.agent === a)?.at ? iso(hb.find((h) => h.agent === a)!.at) : null })), configHistory: ch.map((c) => ({ at: iso(c.at), key: c.key, from: c.old_value, to: c.new_value, source: c.source })), emails: [...ein.map((e) => ({ dir: "in" as const, at: iso(e.at), party: e.sender_ok ? e.from_addr : "Other sender", subject: e.sender_ok ? e.subject : "Hidden: not from Karthik", status: e.action })), ...eout.map((e) => ({ dir: "out" as const, at: iso(e.at), party: e.to_addr, subject: e.subject, status: e.status }))].sort((a, b) => +new Date(b.at) - +new Date(a.at)), db: { sizeMb: size[0]?.s ? Math.round(Number(size[0].s) / 1048576) : null, limitMb: 512 } };
};
export const getLearning: T.DataApi["getLearning"] = async () => {
  const rows = await q<any>("select * from source_trust order by source, category"); const ups = await q<any>("select source, category, after, at, note from trust_updates order by id");
  return { sources: rows.map((r) => ({ source: r.source, category: r.category === "*" ? null : r.category, prior: N(r.prior), learned: N(r.learned), closed: N(r.closed), wins: N(r.wins), losses: N(r.losses), history: [N(r.prior), ...ups.filter((u) => u.source === r.source && u.category === r.category).map((u) => N(u.after))] })), log: ups.slice(-40).reverse().map((u) => ({ at: iso(u.at), line: u.note })) };
};
export const getRubrics: T.DataApi["getRubrics"] = async () => {
  const learned = await q<any>("select source, prior, learned from source_trust where category='*' order by source");
  return { rubrics: rubricsRaw(), learnedTrust: learned.map((l) => ({ source: l.source, prior: N(l.prior), learned: N(l.learned) })), markdown: fs.readFileSync(path.join(process.cwd(), "docs", "RUBRICS.md"), "utf8"), pdfAvailable: fs.existsSync(path.join(process.cwd(), "public", "Anchorline_Scoring_Rubrics.pdf")) };
};
export const getHealth: T.DataApi["getHealth"] = async () => {
  const checks: Record<string, string> = {}; let ok = true; const set = (k: string, good: boolean, msg: string) => { checks[k] = good ? `ok: ${msg}` : `fail: ${msg}`; ok &&= good; };
  try { await q("select 1"); set("database", true, "connected"); } catch { set("database", false, "unreachable"); }
  try { const c = await alpaca.clock(); set("alpaca_paper", true, c.is_open ? "market open" : "market closed"); } catch { set("alpaca_paper", false, "unreachable"); }
  const l = llmConfigured(); checks.llm = l.ok ? `ok: ${l.provider}` : `warn: ${l.reason}`; checks.smtp = mailConfigured() ? "ok: configured" : "warn: SMTP not configured"; checks.imap = (env("IMAP_USER") || env("SMTP_USER")) && (env("IMAP_PASS") || env("SMTP_PASS")) ? "ok: configured" : "warn: IMAP not configured";
  const hb = (await q<any>("select at from heartbeats where agent='orchestrator'").catch(() => []))[0]; const age = hb ? (Date.now() - new Date(hb.at).getTime()) / 60000 : null;
  checks.scheduler = age === null ? "warn: no tick yet" : age < 20 ? `ok: last tick ${age.toFixed(0)} min ago` : `warn: last tick ${age.toFixed(0)} min ago`; checks.paper_only = "ok: paper-api.alpaca.markets";
  return { ok, checks, at: new Date().toISOString() };
};
