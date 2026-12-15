// Pilot cost model. Prices come from config (llm_price_per_mtok); token sizes per call are MEASURED where noted
// (real Gemini dry run on live Alpaca news: 4 analyst calls, 5 headlines each, 3,440 in / 4,741 out) and labelled as assumptions otherwise.
import type { CostEstimate } from "./types";

export interface EstimateInput { priceIn: number; priceOut: number; hostingPerDay: number; pilotDays: number; targetTrades: number; model: string }
const mtok = (tin: number, tout: number, p: { priceIn: number; priceOut: number }) => (tin * p.priceIn + tout * p.priceOut) / 1e6;

export function estimateCosts(i: EstimateInput): CostEstimate {
  const analystBatch = mtok(860, 1185, i), headline = analystBatch / 5;
  const reason = mtok(700, 250, i), report = mtok(1500, 500, i), mail = mtok(1200, 200, i);
  const scen = (label: string, headlinesPerDay: number) => {
    const llm = i.pilotDays * (headlinesPerDay * headline + report) + i.targetTrades * reason + 10 * mail;
    const hosting = i.pilotDays * i.hostingPerDay, total = llm + hosting;
    return { label, headlinesPerDay, llmUsd: llm, hostingUsd: hosting, totalUsd: total, perTradeUsd: total / Math.max(1, i.targetTrades), perDayUsd: total / i.pilotDays };
  };
  return {
    model: i.model, pilotDays: i.pilotDays, targetTrades: i.targetTrades, priceIn: i.priceIn, priceOut: i.priceOut,
    units: [
      { label: "Analyse one headline", usd: headline, basis: "measured" },
      { label: "Analyst call (5 headlines)", usd: analystBatch, basis: "measured" },
      { label: "Write a trade's plain-language reason", usd: reason, basis: "assumed" },
      { label: "Daily report 'our take'", usd: report, basis: "assumed" },
      { label: "Read and classify one email", usd: mail, basis: "assumed" },
    ],
    scenarios: [scen("Quiet news", 200), scen("Typical", 500), scen("Heavy (analyst cap)", 1560)],
    notes: ["Neon, Vercel and GitHub Actions run on free tiers ($0).", "Hosting is a flat configured allowance per day.", "The analyst reads at most 20 new headlines per 5-minute run, about 1,560 per trading day."],
  };
}
