import { describe, it, expect } from "vitest";
import { eventScore, tradeScore, pricePlan, priceConfirmation, entryThreshold, sizePct, stockScore, manageStop, updateTrust, outcomeFor, noveltyFromAge } from "@/lib/scoring";
import { getRubrics } from "@/lib/rubrics";

describe("rubrics loader", () => {
  it("weights sum to 1 and values come from yaml", () => {
    const r = getRubrics();
    for (const k of ["event", "sector", "stock", "trade"] as const) expect(Object.values(r.weights[k]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(r.gates.trade_absolute_floor).toBe(55);
  });
});
describe("worked examples (Part 2)", () => {
  it("long event score", () => expect(eventScore({ materiality: 85, surprise: 70, novelty: 100, source_trust: 90, confidence: 85 }).score).toBeCloseTo(85.75, 2));
  it("long trade score", () => expect(tradeScore(85.8, 74.8, 78.3)).toBeCloseTo(80.43, 1));
  it("short event + trade score", () => { expect(eventScore({ materiality: 80, surprise: 75, novelty: 85, source_trust: 70, confidence: 80 }).score).toBeCloseTo(78.5, 1); expect(tradeScore(78.5, 69.2, 81.5)).toBeCloseTo(77.2, 0); });
  it("XBIO long price plan", () => {
    const p = pricePlan({ side: "LONG", live: 49.9, p0: 49.8, prevClose: 49.2, atrPct: 3, score: 80.4, equity: 100000 });
    expect(p.ok).toBe(true); if (!p.ok) return;
    expect(p.plan.entry).toBe(50); expect(p.plan.stop).toBe(48); expect(p.plan.target).toBe(54); expect(p.plan.qty).toBe(120); expect(p.plan.riskUsd).toBe(240);
  });
  it("XTEC short price plan (stop above, target below)", () => {
    const p = pricePlan({ side: "SHORT", live: 79.0, p0: 79.2, prevClose: 80.0, atrPct: 2.5, score: 77.2, equity: 100000 });
    expect(p.ok).toBe(true); if (!p.ok) return;
    expect(p.plan.entry).toBe(78.84); expect(p.plan.stop).toBeCloseTo(81.21, 2); expect(p.plan.target).toBeLessThan(p.plan.entry); expect(p.plan.stop).toBeGreaterThan(p.plan.entry); expect(p.plan.qty).toBe(38);
  });
});
describe("gates & bands", () => {
  it("price confirmation bands", () => { expect(priceConfirmation(-2)).toBe(0); expect(priceConfirmation(5)).toBe(30); expect(priceConfirmation(0.875)).toBeCloseTo(80, 5); expect(priceConfirmation(1.5)).toBeCloseTo(100, 5) });
  it("novelty by age", () => { expect(noveltyFromAge(10)).toBe(100); expect(noveltyFromAge(60)).toBe(85); expect(noveltyFromAge(2000)).toBe(15); });
  it("threshold never goes below the floor (pace)", () => {
    expect(entryThreshold("LONG", 0, null).threshold).toBe(65); expect(entryThreshold("LONG", 3, null).threshold).toBe(59); expect(entryThreshold("LONG", 50, null).threshold).toBe(55);
    expect(entryThreshold("SHORT", 50, null).threshold).toBe(60); expect(entryThreshold("LONG", 0, 70).threshold).toBe(70);
  });
  it("size tiers", () => { expect(sizePct("LONG", 70)).toBe(4); expect(sizePct("LONG", 80)).toBe(6); expect(sizePct("LONG", 90)).toBe(8); expect(sizePct("LONG", 60)).toBe(4); expect(sizePct("LONG", 54)).toBe(0); expect(sizePct("SHORT", 62)).toBe(3); expect(sizePct("SHORT", 59)).toBe(0); expect(sizePct("SHORT", 75)).toBe(3); expect(sizePct("SHORT", 95)).toBe(5); });
  it("gap rules: skip >3%, half size 1.5-3%", () => {
    expect(pricePlan({ side: "LONG", live: 51, p0: 50, prevClose: 49, atrPct: 2, score: 80, equity: 100000 }).ok).toBe(false);
    const h = pricePlan({ side: "LONG", live: 50, p0: 50, prevClose: 49, atrPct: 2, score: 80, equity: 100000 }); expect(h.ok && h.plan.halfSize).toBe(true);
  });
  it("stock score rejects illiquid / high ATR names", () => {
    const base = { side: "LONG" as const, exposure: "subject" as const, price: 50, sma20: 48, ret5: 2, ret20: 5, volRatio: 1.6, rsi: 55, sectorRet20: 1, avgVolume: 8e6, spreadPct: 0.02, moveSinceNewsPct: 0.5, materiality: 85, atrPct: 2, earningsInWindow: false };
    expect(stockScore(base).reject).toBeNull(); expect(stockScore({ ...base, avgVolume: 5e5 }).reject).toMatch(/illiquid/); expect(stockScore({ ...base, atrPct: 9 }).reject).toMatch(/ATR/);
    expect(stockScore({ ...base, moveSinceNewsPct: 9 }).parts.not_priced_in).toBe(10);
  });
  it("break-even at +1R then trail 0.5R (long and short)", () => {
    expect(manageStop("LONG", 50, 48, 2, 51)).toBeNull(); expect(manageStop("LONG", 50, 48, 2, 52)).toBeCloseTo(51, 2); // trail 0.5R=1.0 under 52
    expect(manageStop("SHORT", 78.84, 81.21, 2.37, 76.47)).toBeCloseTo(77.66, 1);
  });
  it("learning: trust moves by eta toward outcome, clipped", () => {
    expect(updateTrust(0.7, 1)).toBeCloseTo(0.745, 3); expect(updateTrust(0.7, 0)).toBeCloseTo(0.595, 3); expect(updateTrust(0.2, 0)).toBe(0.2);
    expect(outcomeFor("LONG", 100, 101)).toBe(1); expect(outcomeFor("SHORT", 100, 101)).toBe(0); expect(outcomeFor("LONG", 100, 100.1)).toBe(0.5);
  });
});

describe("price plan: cent rounding must not fail the 1.5 reward:risk floor", () => {
  it("a 1.5R target is accepted at every price (regression: AAPL and PG rejected as '1.5 below 1.5')", () => {
    const bad: number[] = [];
    for (let live = 20; live <= 600; live += 0.37) {
      const p = pricePlan({ side: "LONG", live, p0: live, prevClose: live, atrPct: 2.2096592390855827, score: 74.69, equity: 100000 });
      if (!p.ok && p.reason.startsWith("reward:risk")) bad.push(live);
    }
    expect(bad).toEqual([]);
  });
});
