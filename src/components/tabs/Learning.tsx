"use client";
import { usePoll } from "@/lib/hooks";
import { Delta, ErrorNote, Section, Skeleton, Spark } from "../ui";
import { ago, titleCase } from "@/lib/fmt";
import type { LearningData } from "@/lib/types";

export function Learning() {
  const { data, error, reload } = usePoll<LearningData>("/api/learning", 60000);
  if (!data) return error ? <ErrorNote what="learning" onRetry={reload} /> : <Skeleton className="h-64 w-full" />;
  return (
    <div className="space-y-12">
      <Section title="Source trust" right="Starting value, then learned from closed trades">
        <div className="scroll-x -mx-3"><table className="w-full min-w-[640px] text-[13px]"><thead><tr className="border-b border-line">{["Source", "Category", "Start", "Now", "Change", "Wins", "Losses", "Trend"].map((h, i) => <th key={h} className={`th px-3 py-2.5 font-medium ${i >= 2 && i <= 6 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>{data.sources.map((s) => <tr key={s.source} className="border-b border-line/70 last:border-0"><td className="px-3 py-2.5 font-medium">{s.source}</td><td className="px-3 py-2.5 text-mute">{titleCase(s.category ?? "")}</td><td className="num px-3 py-2.5 text-right text-mute">{s.prior.toFixed(2)}</td><td className="num px-3 py-2.5 text-right">{s.learned.toFixed(2)}</td><td className="px-3 py-2.5 text-right"><Delta v={(s.learned - s.prior) * 100} dp={0} /></td><td className="num px-3 py-2.5 text-right up">{s.wins}</td><td className="num px-3 py-2.5 text-right down">{s.losses}</td><td className="px-3 py-2.5"><Spark data={s.history} w={90} /></td></tr>)}</tbody></table></div>
      </Section>
      <Section title="Learning log">{data.log.length === 0 ? <p className="text-[13px] text-mute">Nothing learned yet. The first entry appears after a trade closes.</p> : <ul className="divide-y divide-line border-y border-line">{data.log.map((l, i) => <li key={i} className="flex justify-between gap-6 py-3 text-[13px]"><span>{l.line}</span><span className="shrink-0 text-faint">{ago(l.at)}</span></li>)}</ul>}</Section>
    </div>
  );
}
