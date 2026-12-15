import { q } from "./db";
import type { Config } from "./config";
import { etDate } from "./time";
/** How many completed trades we are behind the nominal pace (drives the entry-threshold step-down, never below the floor). */
export async function paceBehind(cfg: Config): Promise<{ completed: number; target: number; behindBy: number; elapsedDays: number }> {
  const done = await q<{ n: string }>("select count(*) n from trades where status='CLOSED'");
  const first = await q<{ d: string }>("select min(opened_at::date)::text d from trades where opened_at is not null");
  const start = cfg.pilot_start ?? first[0]?.d ?? etDate();
  const elapsed = Math.max(1, Math.round((Date.parse(etDate()) - Date.parse(start)) / 86400000) + 1);
  const horizon = cfg.pilot_end && cfg.pilot_start ? Math.max(1, Math.round((Date.parse(cfg.pilot_end) - Date.parse(cfg.pilot_start)) / 86400000) + 1) : cfg.pace_horizon_days;
  const completed = Number(done[0].n); const expected = cfg.target_completed_trades * Math.min(1, (elapsed - 1) / horizon); // nothing is 'due' on day 1; trades need up to 3 days to complete
  return { completed, target: cfg.target_completed_trades, behindBy: Math.max(0, Math.ceil(expected - completed)), elapsedDays: elapsed };
}
