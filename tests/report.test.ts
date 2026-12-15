import { describe, it, expect } from "vitest";
import { renderHtml, type ReportData } from "@/lib/report";
import { renderPdf } from "@/lib/pdf";

const base: ReportData = { date: "2026-12-16", dateLong: "Wednesday, 16 December 2026", sentIst: "Wed, 16 Dec, 7:00 pm IST", salutation: "Dear Investor", subject: "Anchorline Pilot — Daily Report Wed 16 Dec | P&L +$612 (+0.60%) | No trades today", oneLine: "Here is your daily update.", quiet: true,
  kpis: { equity: 103420, yPnl: 612, yPnlPct: 0.6, totalPnl: 3420, totalPnlPct: 3.42, cashPct: 38, exposurePct: 62, completed: 11, target: 20, winRate: 64 },
  market: [{ sym: "SPY", name: "S&P 500 (SPY)", close: 608.4, chg: 3.12, pct: 0.52 }], sectorsBest: "Energy +1.40%", sectorsWorst: "Technology −0.60%", mood: "7 of 11 sectors up", did: [], quietReasons: ["3× the sector was not confirming the news"], positions: [], skipped: [{ ticker: "XMAT", headline: "<script>alert(1)</script> Materials rally", reason: "priced in" }], take: "Calm day.", rules: ["Largest position 6.0% (cap 10%)"], learning: [], instructions: ["Applied: max_position_pct changed from 10 to 5."], otherEmails: [], costLine: "Cost yesterday $0.41", health: [], llmWarning: null };

describe("daily report", () => {
  it("quiet day still produces a branded email that says why", () => {
    const h = renderHtml(base); expect(h).toContain("Dear Investor,"); expect(h).toContain("No trades today — here is why"); expect(h).toContain("not confirming the news"); expect(h).toContain("Anchorline Capital — AI Pilot Desk"); expect(h).toContain("logo-mark-light.png"); expect(h).toContain("Applied: max_position_pct");
  });
  it("escapes untrusted headlines (no HTML injection)", () => { const h = renderHtml(base); expect(h).not.toContain("<script>alert"); expect(h).toContain("&lt;script&gt;"); });
  it("shows AI-provider warning when not configured", () => expect(renderHtml({ ...base, llmWarning: "AI provider not configured" })).toContain("AI provider not configured"));
  it("lists trades with links to /trade/<id>", () => { const h = renderHtml({ ...base, quiet: false, did: [{ action: "BUY", ticker: "XBIO", qty: 120, price: 50, sizePct: 6, stop: 48, target: 54, why: "Drug approved", url: "http://localhost:3000/trade/7", scores: "Event 86", tradeId: 7, side: "LONG" }] }); expect(h).toContain("/trade/7"); expect(h).toContain("XBIO"); });
  it("renders a one-page PDF", async () => { const b = await renderPdf(base); expect(Buffer.from(b).slice(0, 4).toString()).toBe("%PDF"); const { PDFDocument } = await import("pdf-lib"); expect((await PDFDocument.load(b)).getPageCount()).toBe(1); });
});
