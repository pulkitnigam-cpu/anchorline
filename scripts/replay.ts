// Replay a fake news item through analyst -> sector -> stock -> risk (in-memory DB, NO orders) to exercise the approval path.
import { q } from "../src/lib/db";
import { runAnalyst } from "../src/lib/agents/analyst";
import { runDecide } from "../src/lib/agents/decide";
import { ensureTrustRows } from "../src/lib/sources";
(async () => {
  await ensureTrustRows();
  const t = process.argv[2] ?? "JPM", head = process.argv[3] ?? `${t} beats earnings estimates and raises full-year guidance`;
  await q("insert into news_items(source, source_kind, headline, url, summary, tickers, published_at, dedupe_key) values('Alpaca News','alpaca_news',$1,'https://example.com/replay',$1,$2,now() - interval '8 minutes','replay-1')", [head, [t]]);
  console.log("analyst:", JSON.stringify(await runAnalyst(5)));
  if (process.env.BOOST) await q("update events set materiality=90, surprise=80, confidence=90, event_score=86");
  console.log("decide:", JSON.stringify(await runDecide()));
  console.log(await q("select ticker, side, round(event_score::numeric,1) e, round(sector_score::numeric,1) s, round(stock_score::numeric,1) k, round(trade_score::numeric,1) t, decision, left(reason,200) why, plan->>'entry' entry, plan->>'stop' stop, plan->>'target' target, plan->>'qty' qty from decisions"));
  console.log(await q("select gate, reason from skipped_ideas"));
  console.log(await q("select agent, status, summary from agent_events order by id"));
  process.exit(0);
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
