// Local dry run (NO orders): ingest -> analyst(mock) -> decide against the live Alpaca paper data feed, using in-memory PGlite.
import { runIngest } from "../src/lib/agents/ingest";
import { runAnalyst } from "../src/lib/agents/analyst";
import { runDecide } from "../src/lib/agents/decide";
import { q } from "../src/lib/db";
(async () => {
  console.log("ingest:", JSON.stringify(await runIngest()));
  console.log("analyst:", JSON.stringify(await runAnalyst(20)));
  console.log("decide:", JSON.stringify(await runDecide()));
  console.log("events:", await q("select id, scope, direction, round(event_score::numeric,1) score, outcome from events order by id desc limit 12"));
  console.log("decisions:", await q("select ticker, side, round(trade_score::numeric,1) ts, decision from decisions"));
  console.log("skipped:", await q("select gate, left(reason,90) r, ticker from skipped_ideas order by id desc limit 10"));
  console.log("agent_events:", await q("select agent, status, left(summary,80) s from agent_events order by id desc limit 10"));
  process.exit(0);
})().catch((e) => { console.error("FAILED", e.message); process.exit(1); });
