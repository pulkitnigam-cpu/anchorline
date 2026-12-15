// ORDER GATEWAY — the only code path that can send an entry order. Re-verifies every hard constraint immediately before submitting.
import { alpaca, type AlpacaOrder } from "./alpaca";
import { q } from "./db";
import { riskCheck, type OrderIntent, type PortfolioCtx } from "./risk";
import { getConfig } from "./config";
import { getRubrics } from "./rubrics";
import { assertPaperOnly } from "./env";
import { timeline } from "./events";
import type { RiskCheck } from "./types";

export interface GatewayResult { placed: boolean; tradeId?: number; orderId?: string; qty?: number; checks: RiskCheck[]; blockedBy: string[] }
export async function placeEntry(intent: OrderIntent, ctx: PortfolioCtx, meta: { decisionId: number; eventId: number; newsId: number; name?: string; scores: unknown; plan: unknown; why: string; source: string; category: string | null; hardExitDay: string; entryDay: string }): Promise<GatewayResult> {
  assertPaperOnly(); // H1 — first line of the only order path
  const cfg = await getConfig(); const r = riskCheck(intent, ctx, cfg, getRubrics());
  if (!r.approved) return { placed: false, checks: r.checks, blockedBy: r.blockedBy };
  const short = intent.side === "SHORT"; const cid = `anch-d${meta.decisionId}`;
  const existing = await alpaca.orderByClientId(cid); // idempotency: a restart or double-trigger never duplicates an order
  let order: AlpacaOrder;
  if (existing) order = existing;
  else order = await alpaca.submitOrder({ symbol: intent.ticker, qty: String(r.qty), side: short ? "sell" : "buy", type: "limit", limit_price: String(intent.limit), time_in_force: "gtc", order_class: "bracket", take_profit: { limit_price: String(intent.target) }, stop_loss: { stop_price: String(intent.stop) }, client_order_id: cid });
  const t = await q<{ id: string }>(`insert into trades(ticker, name, sector, side, status, news_id, event_id, decision_id, qty, stop, target, entry_day, hard_exit_day, scores, plan, checks, why, trade_score, source, category, size_pct, client_order_id, entry_order_id, bracket_order_ids)
    values($1,$2,$3,$4,'PENDING',$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16,$17,$18,$19,$20,$21,$22,$23::jsonb)
    on conflict (client_order_id) do update set qty=excluded.qty returning id`,
    [intent.ticker, meta.name ?? null, intent.sector, intent.side, meta.newsId, meta.eventId, meta.decisionId, r.qty, intent.stop, intent.target, meta.entryDay, meta.hardExitDay, JSON.stringify(meta.scores), JSON.stringify({ ...(meta.plan as object), qty: r.qty }), JSON.stringify(r.checks), meta.why, intent.tradeScore, meta.source, meta.category, ((r.qty * intent.limit) / ctx.equity) * 100, cid, order.id, JSON.stringify((order.legs ?? []).map((l) => l.id))]);
  const tradeId = Number(t[0].id);
  await q("insert into orders(id, client_order_id, trade_id, symbol, side, type, qty, status, order_class, submitted_at, raw) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb) on conflict (id) do update set status=excluded.status, trade_id=excluded.trade_id", [order.id, cid, tradeId, intent.ticker, order.side, order.type, r.qty, order.status, order.order_class, order.submitted_at, JSON.stringify(order)]);
  await q("update decisions set decision='placed' where id=$1", [meta.decisionId]);
  await timeline(tradeId, "Risk Officer approved", "risk", r.checks.filter((c) => !c.passed).length ? "blocked" : `all ${r.checks.length} checks passed${r.resized ? " (resized to fit caps)" : ""}`);
  await timeline(tradeId, "Order placed (bracket: entry + stop + target)", "executor", `${short ? "SELL SHORT" : "BUY"} ${r.qty} ${intent.ticker} limit ${intent.limit} · stop ${intent.stop} · target ${intent.target}`);
  return { placed: true, tradeId, orderId: order.id, qty: r.qty, checks: r.checks, blockedBy: [] };
}
