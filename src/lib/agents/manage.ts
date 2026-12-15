// 7. POSITION MANAGER — reconciles from Alpaca (the source of truth, never memory), manages stops, thesis exits, day-2 / day-3 rules.
// H4: no position survives day 3. Entry day = day 1; day-3 exits start 15 min after the open; forced sweep at close − 60 min; flat confirmed at close − 30 min.
import { alpaca, type AlpacaOrder, type AlpacaPosition } from "../alpaca";
import { q } from "../db";
import { getConfig } from "../config";
import { getRubrics } from "../rubrics";
import { getSession, type Session } from "../session";
import { dayOfHold } from "../time";
import { manageStop } from "../scoring";
import { snaps } from "./market";
import { sectorEtfStats } from "./market";
import { tracked, log, timeline } from "../events";
import { learnFromClose } from "./learn";
import { universe, sectorOf } from "../sources";
import type { ExitReason, Side } from "../types";

const flat = (o: AlpacaOrder[]) => o.flatMap((x) => [x, ...(x.legs ?? [])]);

async function syncOrders(orders: AlpacaOrder[]) {
  for (const o of flat(orders)) {
    const trade = await q<{ id: string }>("select id from trades where client_order_id=$1 or entry_order_id=$2 or bracket_order_ids ? $2 limit 1", [o.client_order_id, o.id]);
    await q(`insert into orders(id, client_order_id, trade_id, symbol, side, type, qty, filled_qty, filled_avg_price, status, order_class, submitted_at, filled_at, raw)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
      on conflict (id) do update set status=excluded.status, filled_qty=excluded.filled_qty, filled_avg_price=excluded.filled_avg_price, filled_at=excluded.filled_at, trade_id=coalesce(orders.trade_id, excluded.trade_id), raw=excluded.raw`,
      [o.id, o.client_order_id, trade[0] ? Number(trade[0].id) : null, o.symbol, o.side, o.type, o.qty, o.filled_qty, o.filled_avg_price, o.status, o.order_class, o.submitted_at, o.filled_at, JSON.stringify({ id: o.id, status: o.status, type: o.type, limit_price: o.limit_price, stop_price: o.stop_price, parent: o.parent_order_id ?? null })]);
    if (Number(o.filled_qty) > 0 && o.filled_at) await q("insert into fills(id, order_id, trade_id, symbol, side, qty, price, at) values($1,$1,$2,$3,$4,$5,$6,$7) on conflict (id) do update set qty=excluded.qty, price=excluded.price", [o.id, trade[0] ? Number(trade[0].id) : null, o.symbol, o.side, o.filled_qty, o.filled_avg_price, o.filled_at]);
  }
}

async function cancelOpenFor(symbol: string) {
  const open = await alpaca.orders("open", 100);
  for (const o of flat(open)) if (o.symbol === symbol && !["filled", "canceled", "expired", "rejected"].includes(o.status)) await alpaca.cancelOrder(o.id);
}

/** Cancel protective legs, then send a market order to flatten. Idempotent via client_order_id; verified flat on the next run. */
export async function exitPosition(trade: any, pos: AlpacaPosition, reason: ExitReason, note: string) {
  await cancelOpenFor(trade.ticker);
  const side = pos.side === "short" ? "buy" : "sell"; let n = 1, placed: AlpacaOrder | null = null;
  while (n <= 5) {
    const cid = `anch-t${trade.id}-x${n}`; const ex = await alpaca.orderByClientId(cid);
    if (!ex) { placed = await alpaca.submitOrder({ symbol: trade.ticker, qty: String(Math.abs(Number(pos.qty))), side, type: "market", time_in_force: "day", client_order_id: cid }); break; }
    if (["canceled", "expired", "rejected"].includes(ex.status)) { n++; continue; } // retry with a fresh id
    placed = ex; break; // already in flight / filled
  }
  await q("update trades set exit_reason=coalesce(exit_reason,$2) where id=$1", [trade.id, reason]);
  if (placed) await timeline(Number(trade.id), "Exit order sent", "manager", `${note} → ${side.toUpperCase()} ${Math.abs(Number(pos.qty))} at market`);
  return placed;
}

async function closeTrade(trade: any, exit: number, reason: ExitReason, at: Date) {
  const dir = trade.side === "SHORT" ? -1 : 1; const entry = Number(trade.entry), qty = Number(trade.qty);
  const pnl = dir * (exit - entry) * qty, pct = (dir * (exit - entry)) / entry * 100;
  await q("update trades set status='CLOSED', exit=$2, closed_at=$3, exit_reason=$4, pnl=$5, pnl_pct=$6 where id=$1", [trade.id, exit, at.toISOString(), reason, pnl, pct]);
  await timeline(Number(trade.id), `Closed — ${reason}`, "manager", `exit ${exit} · P&L ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} (${pct.toFixed(2)}%)`, at);
  await q("update events set outcome=outcome || ' · closed ' || $2 where id=$1 and outcome not like '% · closed %'", [trade.event_id, reason ?? ""]);
  await learnFromClose(Number(trade.id));
}

export async function runManage() {
  const sess = await getSession(); const R = getRubrics(); const cfg = await getConfig();
  return tracked("manager", "Reconciling with Alpaca", async () => {
    const [orders, positions] = await Promise.all([alpaca.orders("all", 200), alpaca.positions()]);
    await syncOrders(orders);
    const all = flat(orders); const byId = new Map(all.map((o) => [o.id, o])); const posBy = new Map(positions.map((p) => [p.symbol, p]));
    const actions: string[] = [];

    // ---- pending entries ----
    const pending = await q<any>("select * from trades where status='PENDING'");
    for (const t of pending) {
      const o = byId.get(t.entry_order_id) ?? (await alpaca.order(t.entry_order_id));
      const ageMin = (Date.now() - new Date(t.created_at).getTime()) / 60000; const E = R.price_plan.entry;
      if (o.status === "filled" || (o.status === "partially_filled" && ageMin >= E.cancel_unfilled_after_min)) {
        if (o.status === "partially_filled") await alpaca.cancelOrder(o.id); // accept the partial; legs resize; cancel the rest
        const entry = Number(o.filled_avg_price), qty = Number(o.filled_qty); const plan = t.plan ?? {};
        let stop = Number(t.stop), target = Number(t.target);
        if (Math.abs(entry - Number(plan.entry)) / Number(plan.entry) * 100 > R.price_plan.manage.recenter_if_fill_off_pct) { // re-centre stop/target around the actual fill, same distances
          const dir = t.side === "SHORT" ? -1 : 1; const sd = Number(plan.stopPct ?? 2) / 100, td = Number(plan.targetPct ?? 4) / 100;
          stop = Math.round(entry * (1 - dir * sd) * 100) / 100; target = Math.round(entry * (1 + dir * td) * 100) / 100;
          const legs = (byId.get(t.entry_order_id)?.legs ?? o.legs ?? []);
          for (const l of legs) { if (l.type === "stop") await alpaca.replaceOrder(l.id, { stop_price: String(stop) }).catch(() => {}); if (l.type === "limit") await alpaca.replaceOrder(l.id, { limit_price: String(target) }).catch(() => {}); }
        }
        const legIds = (o.legs ?? []).map((l) => l.id);
        await q("update trades set status='OPEN', entry=$2, qty=$3, opened_at=$4, stop=$5, target=$6, high_water=$2, bracket_order_ids=$7::jsonb where id=$1", [t.id, entry, qty, o.filled_at ?? new Date().toISOString(), stop, target, JSON.stringify(legIds)]);
        await timeline(Number(t.id), "Order filled", "executor", `${qty} @ ${entry}`, o.filled_at ? new Date(o.filled_at) : new Date());
        actions.push(`${t.ticker} filled`);
      } else if (["canceled", "expired", "rejected"].includes(o.status)) {
        await q("update trades set status='CANCELLED' where id=$1", [t.id]); actions.push(`${t.ticker} entry ${o.status}`);
      } else if (sess.minutesSinceOpen != null && (ageMin >= E.cancel_unfilled_after_min)) {
        await alpaca.cancelOrder(o.id);
        const retried = t.plan?.retried; const stillTime = sess.minutesSinceOpen < E.cancel_for_good_after_open_min;
        await q("update trades set status='CANCELLED' where id=$1", [t.id]);
        if (!retried && stillTime && t.decision_id) { await q("update decisions set decision='approved', plan = plan || '{\"retried\": true}'::jsonb where id=$1", [t.decision_id]); await q("update trades set client_order_id = client_order_id || '-x' where id=$1", [t.id]); actions.push(`${t.ticker} unfilled → re-check once`); }
        else actions.push(`${t.ticker} unfilled → cancelled for good`);
      }
    }

    // ---- open trades ----
    const open = await q<any>("select * from trades where status='OPEN'");
    const snapMap = open.length ? await snaps(open.map((t) => t.ticker)) : {};
    const etf = open.length ? await sectorEtfStats() : {};
    for (const t of open) {
      const pos = posBy.get(t.ticker); const entry = Number(t.entry); const dir = t.side === "SHORT" ? -1 : 1;
      if (!pos) { // closed at the broker: bracket leg hit, or exit order filled
        const legs = (byId.get(t.entry_order_id)?.legs ?? []).map((l) => byId.get(l.id) ?? l);
        const filledLeg = legs.find((l) => l.status === "filled");
        const exitOrd = all.filter((o) => o.client_order_id?.startsWith(`anch-t${t.id}-x`) && o.status === "filled")[0];
        const src = filledLeg ?? exitOrd;
        if (src) { const reason: ExitReason = filledLeg ? (filledLeg.type === "limit" ? "target" : "stop") : ((t.exit_reason as ExitReason) ?? "manual"); await closeTrade(t, Number(src.filled_avg_price), reason, new Date(src.filled_at ?? Date.now())); actions.push(`${t.ticker} closed (${reason})`); }
        continue;
      }
      const sn = snapMap[t.ticker]; const last = Number(pos.current_price); const day = dayOfHold(String(t.entry_day).slice(0, 10), sess.today, sess.tradingDays);
      const maxDays = Math.min(cfg.max_hold_days, R.exits.hard_exit_day); const Rv = Number(t.plan?.r ?? Math.abs(entry - Number(t.stop))) || 1; const gainR = (dir * (last - entry)) / Rv;
      const extreme = dir === 1 ? Math.max(Number(t.high_water ?? entry), last) : Math.min(Number(t.high_water ?? entry), last);
      await q("update trades set high_water=$2 where id=$1", [t.id, extreme]);
      let exit: { reason: ExitReason; note: string } | null = null;
      const msO = sess.minutesSinceOpen, msC = sess.minutesToClose;
      if (day > maxDays && sess.isOpen) exit = { reason: "time", note: `held past day ${maxDays} — immediate forced exit` };
      else if (day >= maxDays && sess.isOpen && msC != null && msC <= R.exits.final_sweep_minutes_before_close) exit = { reason: "time", note: `day-${maxDays} forced sweep (close − ${R.exits.final_sweep_minutes_before_close} min)` };
      else if (day >= maxDays && sess.isOpen && msO != null && msO >= R.exits.day3_start_after_open_min && gainR < R.price_plan.manage.breakeven_at_r) exit = { reason: "time", note: `day ${day}: time exit, gain ${gainR.toFixed(2)}R` };
      else if (day === R.exits.target_exit_day && sess.isOpen && msC != null && msC <= 30 && gainR < R.price_plan.manage.day2_close_min_gain_r) exit = { reason: "no_follow_through", note: `no follow-through at day-2 close (${gainR.toFixed(2)}R < ${R.price_plan.manage.day2_close_min_gain_r}R)` };
      if (!exit) { // thesis broken: contradicting news on this ticker/sector since we opened
        const contra = await q<{ id: string; headline: string }>("select e.id, n.headline from events e join news_items n on n.id=e.news_id where n.published_at > $1 and e.event_score >= $2 and e.direction = $3 and ($4 = any(e.tickers_named) or e.tickers_inferred @> array[$4]::text[]) order by e.id desc limit 1", [t.opened_at, R.gates.event_min, t.side === "SHORT" ? "POSITIVE" : "NEGATIVE", t.ticker]);
        if (contra[0] && sess.isOpen) exit = { reason: "thesis", note: `thesis broken by new ${t.side === "SHORT" ? "positive" : "negative"} news: ${contra[0].headline.slice(0, 90)}` };
      }
      if (!exit && t.side === "SHORT" && sess.isOpen) {
        const sec = sectorOf(t.ticker); const etfSym = sec ? universe().sectors[sec].etf : null; const e = etfSym ? (etf as any)[etfSym] : null; const spy = (etf as any)[universe().benchmark];
        if (e && spy && e.dayChangePct - spy.dayChangePct > R.short.extra_exits.sector_up_vs_spy_pct) exit = { reason: "thesis", note: `${etfSym} +${(e.dayChangePct - spy.dayChangePct).toFixed(1)}% vs SPY after entry` };
        const vr = sn?.dailyBar && sn.prevDailyBar ? sn.dailyBar.v / Math.max(1, sn.prevDailyBar.v) : 1;
        if (!exit && last >= entry * (1 + R.short.extra_exits.squeeze_jump_pct / 100) && vr >= R.short.extra_exits.squeeze_volume_multiple) exit = { reason: "squeeze", note: "squeeze alert: +3% above entry on heavy volume" };
      }
      if (exit) {
        // day-3 exceptions: not before the open+15 minutes except for forced/overdue/thesis cases
        await exitPosition(t, pos, exit.reason, exit.note); actions.push(`${t.ticker} exit: ${exit.reason}`); continue;
      }
      // stop management: break-even at +1R, then trail 0.5R
      const ns = manageStop(t.side as Side, entry, Number(t.stop), Rv, extreme);
      if (ns != null) {
        const legs = (byId.get(t.entry_order_id)?.legs ?? []).map((l) => byId.get(l.id) ?? l); const stopLeg = legs.find((l) => l.type === "stop" && !["filled", "canceled"].includes(l.status));
        if (stopLeg) { await alpaca.replaceOrder(stopLeg.id, { stop_price: String(ns) }).then(async () => { await q("update trades set stop=$2, breakeven_set=true where id=$1", [t.id, ns]); await timeline(Number(t.id), "Stop moved", "manager", `stop → ${ns}`); actions.push(`${t.ticker} stop → ${ns}`); }).catch((e) => log("manager", "warn", `stop replace failed: ${e.message}`)); }
      }
    }

    // ---- orphan positions (no news-backed trade): H3/H4 forbid them → flatten during the session ----
    const known = new Set((await q<{ ticker: string }>("select ticker from trades where status in ('OPEN','PENDING')")).map((r) => r.ticker));
    for (const p of positions) if (!known.has(p.symbol) && sess.isOpen) { await log("manager", "warn", `orphan position ${p.symbol} has no news-backed trade; flattening (H3/H4)`); await cancelOpenFor(p.symbol); await alpaca.closePosition(p.symbol).catch(() => {}); actions.push(`${p.symbol} orphan flattened`); }

    await snapshotEquity(sess);
    return { result: actions.length, summary: actions.length ? actions.join("; ").slice(0, 380) : `${open.length} open, ${pending.length} pending — all within rules`, handoff: { to: "learner" as const, label: "closed trades → Learner" } };
  });
}

async function snapshotEquity(sess: Session) {
  const a = await alpaca.account(); const eq = Number(a.equity);
  const last = await q<{ t: string }>("select t from equity_points order by t desc limit 1");
  if (!last[0] || Date.now() - new Date(last[0].t).getTime() > (sess.isOpen ? 4 : 55) * 60000) await q("insert into equity_points(t, equity) values(now(), $1) on conflict do nothing", [eq]);
  if (!sess.isOpen && sess.closeAt && sess.now.getTime() > sess.closeAt.getTime()) {
    await q("insert into daily_snapshots(date, equity, cash, long_mv, short_mv, day_pnl) values($1,$2,$3,$4,$5,$6) on conflict (date) do update set equity=excluded.equity, cash=excluded.cash, long_mv=excluded.long_mv, short_mv=excluded.short_mv, day_pnl=excluded.day_pnl", [sess.today, eq, Number(a.cash), Number(a.long_market_value), Math.abs(Number(a.short_market_value)), eq - Number(a.last_equity)]);
  }
}
