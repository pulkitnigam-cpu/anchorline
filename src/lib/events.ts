import { q } from "./db";
import { redact } from "./env";
import type { AgentName } from "./types";

/** Every agent writes start/finish/fail rows here; the Workflow tab animates from them (polled every 2–3 s). */
export async function startEvent(agent: AgentName, itemId?: string | null, summary?: string): Promise<number> {
  const r = await q<{ id: string }>("insert into agent_events(agent, status, item_id, summary) values($1,'running',$2,$3) returning id", [agent, itemId ?? null, summary ?? null]);
  return Number(r[0].id);
}
export async function endEvent(id: number, status: "done" | "failed" | "blocked", summary?: string, handoff?: { to: AgentName; label: string }) {
  await q("update agent_events set status=$2, ended_at=now(), summary=coalesce($3, summary), handoff_to=$4, handoff_label=$5 where id=$1", [id, status, summary ? redact(summary).slice(0, 400) : null, handoff?.to ?? null, handoff?.label ?? null]);
  const a = await q<{ agent: string }>("select agent from agent_events where id=$1", [id]);
  if (a[0]) await q("insert into heartbeats(agent, at, note) values($1, now(), $2) on conflict (agent) do update set at=now(), note=excluded.note", [a[0].agent, status]);
}
/** Run `fn` as a tracked agent step. Failures turn the node red and never crash the pipeline. */
export async function tracked<T>(agent: AgentName, summaryStart: string, fn: (ev: number) => Promise<{ result: T; summary: string; handoff?: { to: AgentName; label: string }; blocked?: boolean }>, itemId?: string): Promise<T | null> {
  const id = await startEvent(agent, itemId, summaryStart);
  try {
    const r = await fn(id);
    await endEvent(id, r.blocked ? "blocked" : "done", r.summary, r.handoff);
    return r.result;
  } catch (e) {
    const msg = redact(e instanceof Error ? e.message : String(e));
    await endEvent(id, "failed", msg);
    await log(agent, "error", msg);
    return null;
  }
}
export async function log(agent: string, level: "info" | "warn" | "error", msg: string, data?: unknown) {
  await q("insert into agent_logs(agent, level, msg, data) values($1,$2,$3,$4::jsonb)", [agent, level, redact(msg).slice(0, 1000), data ? JSON.stringify(data) : null]).catch(() => {});
}
export async function timeline(tradeId: number, step: string, agent: string, note?: string, at?: Date) {
  await q("insert into trade_timeline(trade_id, step, agent, note, at) values($1,$2,$3,$4,$5)", [tradeId, step, agent, note ?? null, (at ?? new Date()).toISOString()]);
}
