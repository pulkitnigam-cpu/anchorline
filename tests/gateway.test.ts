import { describe, it, expect, beforeEach, vi } from "vitest";
const submit = vi.fn(); const byClient = vi.fn();
vi.mock("@/lib/alpaca", () => ({ alpaca: { orderByClientId: (...a: any[]) => byClient(...a), submitOrder: (...a: any[]) => submit(...a) } }));
import { placeEntry } from "@/lib/gateway";
import { resetDriverForTests, q } from "@/lib/db";
import type { OrderIntent, PortfolioCtx } from "@/lib/risk";

const news = { url: "https://example.com/a", headline: "ExampleBio wins FDA approval", publishedAt: new Date().toISOString(), source: "Alpaca News", trust: 0.7 };
const intent = (o: Partial<OrderIntent> = {}): OrderIntent => ({ ticker: "XBIO", sector: "Health Care", side: "LONG", qty: 120, limit: 50, stop: 48, target: 54, newsEventId: 1, news, tradeScore: 80, atrPct: 3, ...o });
const ctx: PortfolioCtx = { equity: 100000, cash: 100000, positions: [], newMoneyTodayUsd: 0, dayPnlPct: 0 };
const meta = (id: number) => ({ decisionId: id, eventId: 1, newsId: 1, scores: {}, plan: { entry: 50 }, why: "because", source: "Alpaca News", category: "regulatory", hardExitDay: "2026-12-17", entryDay: "2026-12-15" });
beforeEach(async () => { resetDriverForTests(); submit.mockReset(); byClient.mockReset(); process.env.ALPACA_BASE_URL = "https://paper-api.alpaca.markets"; process.env.ALPACA_API_KEY_ID = "PKTEST";
  await q("insert into news_items(id, source, source_kind, headline, url, published_at, dedupe_key) values(1,'Alpaca News','alpaca_news','h','https://example.com/a', now(), 'k') on conflict do nothing"); await q("insert into events(id, news_id, scope, direction) values(1,1,'COMPANY','POSITIVE') on conflict do nothing"); });
const order = { id: "o1", client_order_id: "anch-d1", symbol: "XBIO", side: "buy", type: "limit", qty: "120", filled_qty: "0", filled_avg_price: null, status: "accepted", order_class: "bracket", submitted_at: new Date().toISOString(), filled_at: null, legs: [{ id: "l1" }, { id: "l2" }] };

describe("order gateway", () => {
  it("sends ONE bracket order (limit entry + stop + target, whole shares, gtc) with a client_order_id", async () => {
    byClient.mockResolvedValue(null); submit.mockResolvedValue(order);
    const r = await placeEntry(intent(), ctx, meta(1)); expect(r.placed).toBe(true);
    const body = submit.mock.calls[0][0]; expect(body).toMatchObject({ symbol: "XBIO", side: "buy", type: "limit", limit_price: "50", time_in_force: "gtc", order_class: "bracket", client_order_id: "anch-d1", take_profit: { limit_price: "54" }, stop_loss: { stop_price: "48" } });
    expect(Number.isInteger(Number(body.qty))).toBe(true);
  });
  it("short = SELL with stop above and target below", async () => {
    byClient.mockResolvedValue(null); submit.mockResolvedValue({ ...order, side: "sell" });
    const r = await placeEntry(intent({ ticker: "XTEC", sector: "Technology", side: "SHORT", qty: 38, limit: 78.84, stop: 81.21, target: 75.29 }), { ...ctx, asset: { shortable: true, easyToBorrow: true, price: 80, avgDollarVolume: 2e8, downTodayPct: 0, up20dPct: 2, atrPct: 2.5, earningsInWindow: false } }, meta(2));
    expect(r.placed).toBe(true); const b = submit.mock.calls[0][0]; expect(b.side).toBe("sell"); expect(Number(b.stop_loss.stop_price)).toBeGreaterThan(78.84); expect(Number(b.take_profit.limit_price)).toBeLessThan(78.84);
  });
  it("NEVER submits when the risk officer blocks (no news id)", async () => { const r = await placeEntry(intent({ newsEventId: null }), ctx, meta(3)); expect(r.placed).toBe(false); expect(submit).not.toHaveBeenCalled(); });
  it("NEVER submits to a live endpoint", async () => { process.env.ALPACA_BASE_URL = "https://api.alpaca.markets"; await expect(placeEntry(intent(), ctx, meta(4))).rejects.toThrow(/H1/); expect(submit).not.toHaveBeenCalled(); });
  it("restart safety: an existing client_order_id is reused, no duplicate order is sent", async () => {
    byClient.mockResolvedValue(order); const r = await placeEntry(intent(), ctx, meta(1)); expect(r.placed).toBe(true); expect(submit).not.toHaveBeenCalled();
    const again = await placeEntry(intent(), ctx, meta(1)); expect(again.placed).toBe(true); expect((await q("select id from trades where client_order_id='anch-d1'")).length).toBe(1);
  });
});
