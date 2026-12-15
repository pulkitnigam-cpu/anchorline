// 6. EXECUTOR — places approved entries after the open (O+5 min) using LIVE quotes, through the order gateway (which re-runs the Risk Officer).
import { q } from "../db";
import { snaps } from "./market";
import { mid, spreadPct } from "../alpaca";
import { getConfig } from "../config";
import { getRubrics } from "../rubrics";
import { getSession } from "../session";
import { pricePlan } from "../scoring";
import { placeEntry } from "../gateway";
import { portfolioCtx } from "./portfolio";
import { startEvent, endEvent, tracked, log, timeline } from "../events";
import { hardExitDay } from "../time";

export async function runExecute() {
  const sess = await getSession(); const R = getRubrics(); const cfg = await getConfig();
  const E = R.price_plan.entry;
  if (!sess.isOpen || sess.minutesSinceOpen == null || sess.minutesToClose == null) return { placed: 0, note: "market closed" };
  if (sess.minutesSinceOpen < 5) return { placed: 0, note: "waiting for O+5 min" };
  if (sess.minutesToClose < E.no_new_entries_last_minutes) return { placed: 0, note: "no new entries in the last 90 min" };
  const rows = await q<any>("select d.*, e.news_id, n.headline, n.url, n.source, n.published_at, e.source_trust, e.category from decisions d join events e on e.id=d.event_id join news_items n on n.id=e.news_id where d.decision='approved' and d.created_at > now() - interval '36 hours' order by d.trade_score desc limit 6");
  if (!rows.length) return { placed: 0, note: "nothing approved" };
  return tracked("executor", `Placing ${rows.length} approved idea(s)`, async () => {
    let placed = 0, dropped = 0; const notes: string[] = [];
    for (const d of rows) {
      const plan0 = d.plan; const sn = (await snaps([d.ticker]))[d.ticker]; const live = mid(sn);
      const skipIt = async (why: string) => { await q("update decisions set decision='skipped_at_open', reason=reason where id=$1", [d.id]); await q("insert into skipped_ideas(event_id, news_id, ticker, headline, url, gate, reason, scores) values($1,$2,$3,$4,$5,'execution',$6,$7::jsonb)", [d.event_id, d.news_id, d.ticker, d.headline, d.url, why, JSON.stringify({ event: d.event_score, sector: d.sector_score, stock: d.stock_score, trade: d.trade_score })]); dropped++; notes.push(`${d.ticker}: ${why}`); };
      if (!Number.isFinite(live)) { await skipIt("no live quote — never trade on missing data"); continue; }
      if (spreadPct(sn) > E.max_spread_pct) { await skipIt(`spread ${spreadPct(sn).toFixed(2)}% above ${E.max_spread_pct}%`); continue; }
      const ctx = await portfolioCtx();
      const p = pricePlan({ side: d.side, live, p0: Number(plan0.p0), prevClose: Number(plan0.prevClose), atrPct: Number(plan0.atrPct), score: Number(d.trade_score), equity: ctx.equity, maxPositionPct: cfg.max_position_pct });
      if (!p.ok) { await skipIt(p.reason); continue; }
      // shorts: asset facts were checked at decision time; re-fetch them for the final risk check
      let asset: any;
      if (d.side === "SHORT") {
        const { alpaca } = await import("../alpaca"); const a = await alpaca.asset(d.ticker); const prevC = sn?.prevDailyBar?.c ?? Number(plan0.prevClose);
        asset = { shortable: a.shortable, easyToBorrow: a.easy_to_borrow, price: live, avgDollarVolume: (sn?.dailyBar?.v ?? 0) * cfg.iex_volume_scale * live, downTodayPct: Math.max(0, ((prevC - live) / prevC) * 100), up20dPct: Number(plan0.up20dPct ?? 0), atrPct: Number(plan0.atrPct), earningsInWindow: false };
        // dollar volume today is partial early in the session; fall back to the decision-time check which used 20-day averages
        asset.avgDollarVolume = Math.max(asset.avgDollarVolume, Number(plan0.avgDollarVolume ?? 0));
        const dec = (d.checks as any[]).find((c) => c.id === "short_liquidity"); if (dec?.passed) asset.avgDollarVolume = Math.max(asset.avgDollarVolume, R.short.eligibility.min_avg_dollar_volume);
        const er = (d.checks as any[]).find((c) => c.id === "short_earnings"); asset.earningsInWindow = er ? !er.passed : true;
      }
      const scores = { event: Number(d.event_score), sector: Number(d.sector_score), stock: Number(d.stock_score), trade: Number(d.trade_score), eventParts: plan0.eventParts ?? {}, sectorParts: plan0.sectorParts ?? {}, stockParts: plan0.stockParts ?? {} };
      const nameRow = await q<{ name: string }>("select name from trades where ticker=$1 and name is not null limit 1", [d.ticker]);
      const res = await placeEntry({ ticker: d.ticker, sector: plan0.sector, side: d.side, qty: p.plan.qty, limit: p.plan.entry, stop: p.plan.stop, target: p.plan.target, newsEventId: Number(d.event_id), news: { url: d.url, headline: d.headline, publishedAt: new Date(d.published_at).toISOString(), source: d.source, trust: Number(d.source_trust) }, tradeScore: Number(d.trade_score), atrPct: Number(plan0.atrPct) },
        { ...ctx, asset }, { decisionId: Number(d.id), eventId: Number(d.event_id), newsId: Number(d.news_id), name: nameRow[0]?.name, scores, plan: { ...p.plan, ...plan0, entry: p.plan.entry, stop: p.plan.stop, target: p.plan.target, qty: p.plan.qty, r: p.plan.r, riskUsd: p.plan.riskUsd }, why: d.reason, source: d.source, category: d.category, hardExitDay: plan0.hardExitDay ?? hardExitDay(sess.today, cfg.max_hold_days, sess.tradingDays), entryDay: sess.today });
      if (res.placed) {
        placed++; notes.push(`${d.side === "SHORT" ? "SHORT" : "BUY"} ${res.qty} ${d.ticker}`);
        await timeline(res.tradeId!, "News published", "news", d.headline, new Date(d.published_at));
        await timeline(res.tradeId!, "Event scored", "analyst", `Event Score ${Number(d.event_score).toFixed(0)}`);
        await timeline(res.tradeId!, "Sector checked", "sector", plan0.sectorNote);
        await timeline(res.tradeId!, "Stock picked", "stock", `Stock Score ${Number(d.stock_score).toFixed(0)} · Trade Score ${Number(d.trade_score).toFixed(1)}`);
      } else { await q("update decisions set decision='blocked' where id=$1", [d.id]); await q("insert into skipped_ideas(event_id, news_id, ticker, headline, url, gate, reason, scores) values($1,$2,$3,$4,$5,'risk',$6,$7::jsonb)", [d.event_id, d.news_id, d.ticker, d.headline, d.url, `Risk Officer veto at order time: ${res.blockedBy.join(", ")}`, JSON.stringify(scores)]); dropped++; notes.push(`${d.ticker}: vetoed (${res.blockedBy.join(", ")})`); }
    }
    return { result: { placed, dropped }, summary: `${placed} placed, ${dropped} dropped — ${notes.join("; ")}`.slice(0, 380), handoff: { to: "manager" as const, label: `${placed} positions → Position Manager` }, blocked: placed === 0 && dropped > 0 };
  });
}
void startEvent; void endEvent; void log;
