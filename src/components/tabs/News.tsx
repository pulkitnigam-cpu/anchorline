"use client";
import { useState } from "react";
import { usePoll, useNow } from "@/lib/hooks";
import { useDrawer } from "../DrawerContext";
import { Chip, DirChip, Empty, ErrorNote, Seg, Skeleton } from "../ui";
import { ago, titleCase } from "@/lib/fmt";
import type { NewsCard } from "@/lib/types";

export function News() {
  const { data, error, reload } = usePoll<NewsCard[]>("/api/news?limit=80", 60000); const { open } = useDrawer(); const now = useNow(30000);
  const [f, setF] = useState<"all" | "traded" | "skipped" | "pending">("all");
  if (!data) return error ? <ErrorNote what="news" onRetry={reload} /> : <Skeleton className="h-64 w-full !rounded-[var(--r-2)]" />;
  const list = data.filter((n) => f === "all" || (f === "traded" ? n.tradeId != null : f === "pending" ? n.outcome.startsWith("Pending") : n.outcome.startsWith("Skipped")));
  return (
    <div>
      <div className="mb-5 flex items-center justify-between"><Seg value={f} onChange={setF} options={[{ v: "all", label: "All" }, { v: "traded", label: "Traded" }, { v: "skipped", label: "Skipped" }, { v: "pending", label: "Pending" }]} /><span className="text-[12px] text-faint">{list.length} items</span></div>
      {list.length === 0 ? <Empty title="No news in this view" /> : <ul className="card divide-y divide-line">{list.map((n) => (
        <li key={n.id} className="grid gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-[color-mix(in_srgb,var(--wash)_60%,transparent)] md:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <a href={n.url} target="_blank" rel="noreferrer" className="text-[14px] font-medium leading-snug hover:underline underline-offset-4">{n.headline}</a>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-mute"><span>{n.source}</span><Chip>Trust {n.trust.toFixed(2)}</Chip><span>{ago(n.publishedAt, now)}</span>{n.scope && <Chip>{titleCase(n.scope.toLowerCase())}</Chip>}<DirChip d={n.direction} />{n.sectors.length > 0 && <span className="text-faint">{n.sectors.join(", ")}</span>}</div>
          </div>
          <div className="flex items-center gap-5 md:justify-end">
            <div className="text-right"><div className="text-[11px] text-faint">Event score</div><div className="num text-[15px]">{n.eventScore ?? "–"}</div></div>
            <div className="w-[150px] text-[12.5px]">{n.tradeId ? <button onClick={() => open(n.tradeId!)} className="link text-link text-left">→ {n.outcome}</button> : <span className="text-mute">→ {n.outcome}</span>}</div>
          </div>
        </li>))}</ul>}
    </div>
  );
}
