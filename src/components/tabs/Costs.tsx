"use client";
import { useState } from "react";
import { usePoll } from "@/lib/hooks";
import { ErrorNote, Section, Skeleton, Stat } from "../ui";
import { ago, dshort, dtime, money, num, titleCase } from "@/lib/fmt";
import type { CostsData } from "@/lib/types";
import { CostEstimate } from "../CostEstimate";

export function Costs() {
  const { data, error, reload } = usePoll<CostsData>("/api/costs", 60000); const [hi, setHi] = useState<number | null>(null);
  if (!data) return error ? <ErrorNote what="costs" onRetry={reload} /> : <Skeleton className="h-64 w-full !rounded-[var(--r-2)]" />;
  const mx = Math.max(...data.days.map((d) => d.totalUsd), 0.01); const today = data.days[data.days.length - 1];
  return (
    <div className="space-y-6">
      <div className="card grid grid-cols-2 gap-x-8 gap-y-7 p-6 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Running cost to date">{money(data.cumulativeUsd)}</Stat><Stat label="Today">{money(today?.totalUsd ?? 0)}</Stat>
        <Stat label="Cost per trade">{data.costPerTrade != null ? money(data.costPerTrade) : "–"}</Stat><Stat label="API errors">{data.apiErrors}</Stat>
        <Stat label="Database" sub={`of ${data.db.limitMb} MB`}>{data.db.sizeMb != null ? `${data.db.sizeMb.toFixed(0)} MB` : "–"}</Stat>
      </div>
      {data.estimate && <CostEstimate e={data.estimate} />}
      <Section title="Daily cost" right={hi != null ? `${dshort(data.days[hi].date + "T12:00:00Z")} · ${money(data.days[hi].totalUsd)} · ${num(data.days[hi].calls)} calls` : "LLM tokens plus hosting"}>
        <div className="flex h-28 items-end justify-start gap-2 border-b border-line">{data.days.map((d, i) => <button key={d.date} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(i)} aria-label={`${d.date} ${money(d.totalUsd)}`} className="max-w-[96px] flex-1 rounded-t-[6px] bg-[image:var(--grad)] transition-opacity" style={{ height: `${(d.totalUsd / mx) * 100}%`, opacity: hi == null || hi === i ? 1 : 0.3 }} />)}</div>
        <div className="mt-1.5 flex justify-between text-[11px] text-faint"><span>{dshort(data.days[0].date + "T12:00:00Z")}</span><span>{dshort(today.date + "T12:00:00Z")}</span></div>
      </Section>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="Agent heartbeats"><ul className="divide-y divide-line">{data.heartbeats.map((h) => { const fresh = h.at && Date.now() - new Date(h.at).getTime() < 15 * 60000; return <li key={h.agent} className="flex items-center justify-between py-2.5 text-[13px]"><span className="flex items-center gap-2"><span className={`h-[6px] w-[6px] rounded-full ${fresh ? "bg-up" : "bg-faint"}`} />{titleCase(h.agent)}</span><span className="text-mute">{ago(h.at)}</span></li>; })}</ul></Section>
        <Section title="Config changes"><ul className="divide-y divide-line">{data.configHistory.map((c, i) => <li key={i} className="py-2.5 text-[13px]"><span className="font-mono text-[12px]">{c.key}</span><span className="num ml-2 text-mute">{String(c.from)} → {String(c.to)}</span><div className="text-[12px] text-faint">{c.source} · {ago(c.at)}</div></li>)}{data.configHistory.length === 0 && <li className="py-3 text-[13px] text-mute">No changes yet.</li>}</ul></Section>
      </div>
      <Section title="Email log"><div className="scroll-x"><table className="w-full min-w-[520px] text-[13px]"><tbody>{data.emails.map((e, i) => <tr key={i} className="border-b border-line/70 last:border-0"><td className="w-12 py-2.5 text-mute">{e.dir === "in" ? "In" : "Out"}</td><td className="num whitespace-nowrap py-2.5 pr-4 text-mute">{dtime(e.at)}</td><td className="py-2.5 pr-4">{e.subject}</td><td className="py-2.5 pr-4 text-mute">{e.party}</td><td className="py-2.5 text-right text-mute">{e.status}</td></tr>)}</tbody></table></div></Section>
    </div>
  );
}
