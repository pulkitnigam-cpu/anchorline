// 8. LEARNER — after a trade closes, attribute the outcome to the source (overall and within its news category) and update trust (rubrics 2.13).
import { q, one } from "../db";
import { getRubrics } from "../rubrics";
import { outcomeFor, updateTrust } from "../scoring";
import { priorFor } from "../sources";
import { startEvent, endEvent, timeline } from "../events";
import type { Side } from "../types";

export async function learnFromClose(tradeId: number) {
  const t = await one<any>("select t.*, n.source_kind from trades t join news_items n on n.id=t.news_id where t.id=$1", [tradeId]);
  if (!t || t.status !== "CLOSED") return null;
  const done = await one("select 1 from trust_updates where trade_id=$1 limit 1", [tradeId]); if (done) return null; // idempotent
  const ev = await startEvent("learner", String(tradeId), `Learning from ${t.ticker}`);
  const outcome = outcomeFor(t.side as Side, Number(t.entry), Number(t.exit)); const L = getRubrics().learning; const lines: string[] = [];
  for (const cat of ["*", t.category ?? "general"]) {
    const prior = priorFor(t.source_kind);
    await q("insert into source_trust(source, category, prior, learned) values($1,$2,$3,$3) on conflict do nothing", [t.source, cat, prior]);
    const row = await one<any>("select * from source_trust where source=$1 and category=$2", [t.source, cat]);
    const before = Number(row.learned); const after = updateTrust(before, outcome);
    await q("update source_trust set learned=$3, closed=closed+1, wins=wins+$4, losses=losses+$5 where source=$1 and category=$2", [t.source, cat, after, outcome === 1 ? 1 : 0, outcome === 0 ? 1 : 0]);
    const note = `${t.source}${cat === "*" ? "" : ` on ${cat}`}: trust ${before.toFixed(2)} → ${after.toFixed(2)} after ${outcome === 1 ? "a win" : outcome === 0 ? "a loss" : "a flat result"} on ${t.ticker}`;
    await q("insert into trust_updates(source, category, before, after, outcome, trade_id, note) values($1,$2,$3,$4,$5,$6,$7)", [t.source, cat, before, after, outcome, tradeId, note]);
    lines.push(note);
  }
  void L;
  await timeline(tradeId, "Learner updated source trust", "learner", lines[0]);
  await endEvent(ev, "done", lines[0]);
  return lines;
}
