import { describe, it, expect } from "vitest";
import { riskCheck, mustBeFlat, type OrderIntent, type PortfolioCtx } from "@/lib/risk";
import { baseConfig, WHITELIST } from "@/lib/config";
import { assertPaperOnly } from "@/lib/env";
import { dayOfHold, hardExitDay } from "@/lib/time";

const cfg = baseConfig();
const news = { url: "https://example.com/a", headline: "ExampleBio wins FDA approval", publishedAt: new Date().toISOString(), source: "Alpaca News", trust: 0.7 };
const intent = (o: Partial<OrderIntent> = {}): OrderIntent => ({ ticker: "XBIO", sector: "Health Care", side: "LONG", qty: 120, limit: 50, stop: 48, target: 54, newsEventId: 1, news, tradeScore: 80, atrPct: 3, ...o });
const ctx = (c: Partial<PortfolioCtx> = {}): PortfolioCtx => ({ equity: 100000, cash: 100000, positions: [], newMoneyTodayUsd: 0, dayPnlPct: 0, env: { ALPACA_BASE_URL: "https://paper-api.alpaca.markets", ALPACA_API_KEY_ID: "PKTEST" } as any, ...c });
const goodAsset = { shortable: true, easyToBorrow: true, price: 80, avgDollarVolume: 200e6, downTodayPct: 0, up20dPct: 3, atrPct: 2.5, earningsInWindow: false };

describe("H3 — news event required", () => {
  it("rejects an order without news_event_id", () => { const r = riskCheck(intent({ newsEventId: null }), ctx(), cfg); expect(r.approved).toBe(false); expect(r.blockedBy).toContain("news_link"); });
  it("rejects a news record with no URL", () => expect(riskCheck(intent({ news: { ...news, url: "" } }), ctx(), cfg).approved).toBe(false));
  it("rejects when no source has trust >= 0.6", () => expect(riskCheck(intent({ news: { ...news, trust: 0.3 } }), ctx(), cfg).blockedBy).toContain("source_trust"));
  it("approves a clean order", () => expect(riskCheck(intent(), ctx(), cfg).approved).toBe(true));
});
describe("H5 — 10% absolute cap", () => {
  it("resizes an oversized order down to the cap (<= 8% long target)", () => { const r = riskCheck(intent({ qty: 400 }), ctx(), cfg); expect(r.resized).toBe(true); expect(r.qty * 50 / 100000).toBeLessThanOrEqual(0.08); });
  it("an emailed lower cap (5%) is enforced", () => { const r = riskCheck(intent({ qty: 200 }), ctx(), { ...cfg, max_position_pct: 5 }); expect(r.qty * 50 / 100000).toBeLessThanOrEqual(0.05 + 1e-9); });
  it("cap can never be raised above 10% by config", () => { expect((WHITELIST.max_position_pct(15, cfg) as any).ok).toBe(false); expect((WHITELIST.max_position_pct(5, cfg) as any).ok).toBe(true); });
});
describe("H6 — never out of cash, gross <= 95%", () => {
  const held = (n: number, mv: number) => Array.from({ length: n }, (_, i) => ({ symbol: "H" + i, side: "LONG" as const, marketValue: mv, sector: "S" + i }));
  it("rejects an order that would push gross exposure above 95%", () => { const r = riskCheck(intent({ qty: 100 }), ctx({ positions: held(10, 9400).map((p, i) => ({ ...p, sector: "S" + i })), cash: 6000 }), cfg); expect(r.approved).toBe(false); });
  it("resizes to leave >= 5% cash", () => { const r = riskCheck(intent({ qty: 160 }), ctx({ positions: held(9, 9500).map((p, i) => ({ ...p, sector: "S" + i })), cash: 14500 }), cfg); expect(r.qty * 50).toBeLessThanOrEqual(14500 - 5000 + 1); });
  it("circuit breaker stops new entries after a -3% day", () => expect(riskCheck(intent(), ctx({ dayPnlPct: -3.2 }), cfg).blockedBy).toContain("circuit_breaker"));
  it("sector cap 25% resizes/blocks", () => { const r = riskCheck(intent(), ctx({ positions: [{ symbol: "AA", side: "LONG", marketValue: 24500, sector: "Health Care" }] }), cfg); expect(r.approved).toBe(false); });
});
describe("shorting rules", () => {
  const sh = (o: Partial<OrderIntent> = {}) => intent({ ticker: "XTEC", sector: "Technology", side: "SHORT", qty: 38, limit: 78.84, stop: 81.21, target: 75.29, ...o });
  it("approves a fully eligible short", () => expect(riskCheck(sh(), ctx({ asset: goodAsset }), cfg).approved).toBe(true));
  for (const [name, patch] of [["not shortable", { shortable: false }], ["hard to borrow", { easyToBorrow: false }], ["price < $10", { price: 8 }], ["dollar volume < $50M", { avgDollarVolume: 10e6 }], ["down > 10% today", { downTodayPct: 12 }], ["up > 25% in 20d", { up20dPct: 40 }], ["ATR > 6%", { atrPct: 7 }], ["earnings in window", { earningsInWindow: true }]] as const)
    it(`rejects: ${name}`, () => expect(riskCheck(sh(), ctx({ asset: { ...goodAsset, ...patch } }), cfg).approved).toBe(false));
  it("rejects when asset data is missing", () => expect(riskCheck(sh(), ctx(), cfg).approved).toBe(false));
  it("rejects a short when we hold a long in the same stock", () => expect(riskCheck(sh(), ctx({ asset: goodAsset, positions: [{ symbol: "XTEC", side: "LONG", marketValue: 4000, sector: "Technology" }] }), cfg).approved).toBe(false));
  it("rejects a 5th short", () => { const four = ["A", "B", "C", "D"].map((s, i) => ({ symbol: s, side: "SHORT" as const, marketValue: 2000, sector: "Sec" + i })); expect(riskCheck(sh(), ctx({ asset: goodAsset, positions: four }), cfg).blockedBy).toContain("short_count"); });
  it("short size is capped at 5% (resized)", () => { const r = riskCheck(sh({ qty: 120 }), ctx({ asset: goodAsset }), cfg); expect(r.qty * 78.84 / 100000).toBeLessThanOrEqual(0.05 + 1e-9); });
  it("short book > 25% is blocked", () => { const book = [1, 2, 3].map((i) => ({ symbol: "S" + i, side: "SHORT" as const, marketValue: 8400, sector: "Sec" + i })); const r = riskCheck(sh(), ctx({ asset: goodAsset, positions: book }), cfg); expect(r.qty).toBe(0); expect(r.approved).toBe(false); });
  it("stop below entry on a short is invalid", () => expect(riskCheck(sh({ stop: 75, target: 81 }), ctx({ asset: goodAsset }), cfg).blockedBy).toContain("price_plan_valid"));
  it("shorting_enabled=false blocks shorts", () => expect(riskCheck(sh(), ctx({ asset: goodAsset }), { ...cfg, shorting_enabled: false }).blockedBy).toContain("shorting_enabled"));
});
describe("H1 — paper only", () => {
  it("refuses a live endpoint", () => expect(() => assertPaperOnly({ ALPACA_BASE_URL: "https://api.alpaca.markets" } as any)).toThrow(/H1/));
  it("refuses a non-paper key id", () => expect(() => assertPaperOnly({ ALPACA_BASE_URL: "https://paper-api.alpaca.markets", ALPACA_API_KEY_ID: "AKLIVE123" } as any)).toThrow(/H1/));
  it("accepts paper", () => expect(() => assertPaperOnly({ ALPACA_BASE_URL: "https://paper-api.alpaca.markets/v2", ALPACA_API_KEY_ID: "PKX" } as any)).not.toThrow());
  it("risk officer blocks when the live endpoint is configured", () => expect(riskCheck(intent(), ctx({ env: { ALPACA_BASE_URL: "https://api.alpaca.markets" } as any }), cfg).blockedBy).toContain("paper_only"));
});
describe("H4 — day-3 forced exit", () => {
  const days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
  it("entry day is day 1; day 3 must be flat", () => { expect(dayOfHold("2026-12-14", "2026-12-14", days)).toBe(1); expect(dayOfHold("2026-12-14", "2026-12-16", days)).toBe(3); expect(mustBeFlat(3, 3)).toBe(true); expect(mustBeFlat(2, 3)).toBe(false); });
  it("hard exit day = third trading day, skipping weekends", () => { expect(hardExitDay("2026-12-17", 3, ["2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"])).toBe("2026-12-21"); });
  it("a day-4 holding is detected as overdue", () => expect(mustBeFlat(dayOfHold("2026-12-14", "2026-12-17", days), 3)).toBe(true));
});
describe("emailed config changes are whitelisted and validated", () => {
  it("min_trade_score cannot go below the floor", () => { expect((WHITELIST.min_trade_score(40, cfg) as any).ok).toBe(false); expect((WHITELIST.min_trade_score(72, cfg) as any).ok).toBe(true); });
  it("max_hold_days cannot exceed 3", () => { expect((WHITELIST.max_hold_days(5, cfg) as any).ok).toBe(false); expect((WHITELIST.max_hold_days(2, cfg) as any).ok).toBe(true); });
  it("no whitelist entry exists for paper/live or secrets", () => { for (const k of ["alpaca_base_url", "live", "api_key", "smtp_pass", "ALPACA_BASE_URL"]) expect(WHITELIST[k]).toBeUndefined(); });
  it("rejects unknown sectors", () => expect((WHITELIST.banned_sectors(["Crypto"], cfg) as any).ok).toBe(false));
});
