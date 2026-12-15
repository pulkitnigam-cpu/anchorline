// Orchestrator: one idempotent "tick" (called every ~5 min by GitHub Actions / cron-job.org / Vercel Cron). Agents are independent: one failing never blocks the others.
import { lock, unlock, q } from "./db";
import { assertPaperOnly, redact } from "./env";
import { log } from "./events";
import { runIngest } from "./agents/ingest";
import { runAnalyst } from "./agents/analyst";
import { runDecide } from "./agents/decide";
import { runExecute } from "./agents/execute";
import { runManage } from "./agents/manage";
import { runReport } from "./agents/report";
import { runMail } from "./agents/mail";
import { getSession } from "./session";
import { getConfig } from "./config";
import { etDate } from "./time";

export type Step = "ingest" | "analyze" | "decide" | "execute" | "manage" | "report" | "mail" | "all";
async function safe<T>(name: string, fn: () => Promise<T>): Promise<{ name: string; ok: boolean; out?: unknown; err?: string }> {
  try { return { name, ok: true, out: await fn() }; } catch (e) { const err = redact((e as Error).message); await log(name, "error", err); return { name, ok: false, err }; }
}
export async function tick(step: Step = "all") {
  assertPaperOnly(); // H1 on every run
  if (!(await lock(`tick:${step}`, 240))) return { skipped: "another tick is running" };
  const res: Awaited<ReturnType<typeof safe>>[] = [];
  try {
    const cfg = await getConfig(); const today = etDate();
    if ((cfg.pilot_end && today > cfg.pilot_end) || (cfg.pilot_start && today < cfg.pilot_start)) { await q("insert into heartbeats(agent, at, note) values('orchestrator', now(), 'outside pilot window') on conflict (agent) do update set at=now(), note=excluded.note"); return { skipped: "outside pilot window (config)" }; }
    const run = (s: Step) => step === "all" || step === s;
    if (run("mail")) res.push(await safe("mail", runMail));
    if (run("ingest")) res.push(await safe("ingest", runIngest));
    if (run("analyze")) res.push(await safe("analyst", () => runAnalyst()));
    if (run("decide")) res.push(await safe("decide", runDecide));
    if (run("report")) res.push(await safe("report", () => runReport()));
    // Executor/Manager need the broker clock; a clock failure degrades gracefully
    if (run("execute")) res.push(await safe("execute", runExecute));
    if (run("manage")) res.push(await safe("manage", runManage));
    await q("insert into heartbeats(agent, at, note) values('orchestrator', now(), $1) on conflict (agent) do update set at=now(), note=excluded.note", [res.every((r) => r.ok) ? "ok" : "partial"]);
    void getSession;
  } finally { await unlock(`tick:${step}`); }
  return { ran: res.map((r) => ({ name: r.name, ok: r.ok, err: r.err })) };
}
