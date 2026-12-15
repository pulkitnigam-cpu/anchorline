"use client";
import { useEffect, useRef, useState } from "react";
import { m } from "motion/react";
import { EASE } from "./motion";
import { usePoll, useNow } from "@/lib/hooks";
import { ago } from "@/lib/fmt";
import type { NewsCard } from "@/lib/types";
import { useDrawer } from "./DrawerContext";

export function NewsRail() {
  const { data } = usePoll<NewsCard[]>("/api/news?limit=7", 60000); const { open } = useDrawer(); const now = useNow(30000);
  const [collapsed, setCollapsed] = useState(false); const known = useRef<Set<string> | null>(null); const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!data) return; const ids = data.map((n) => String(n.id));
    if (known.current == null) { known.current = new Set(ids); return; }
    const added = ids.filter((i) => !known.current!.has(i)); ids.forEach((i) => known.current!.add(i));
    if (added.length) { setFresh(new Set(added)); const t = setTimeout(() => setFresh(new Set()), 4500); return () => clearTimeout(t); }
  }, [data]);
  useEffect(() => { setCollapsed(localStorage.getItem("al-rail") === "1"); }, []);
  const toggle = () => { setCollapsed((c) => { localStorage.setItem("al-rail", c ? "0" : "1"); return !c; }); };
  return (
    <aside className={`hidden shrink-0 xl:block ${collapsed ? "w-10" : "w-[264px]"} `} aria-label="Latest news">
      <div className="sticky top-[112px] pt-9">
        <div className="mb-3 flex items-center justify-between">
          {!collapsed && <h2 className="text-[13px] font-semibold">Latest news</h2>}
          <button onClick={toggle} aria-label={collapsed ? "Show latest news" : "Hide latest news"} className="ml-auto grid h-6 w-6 place-items-center rounded text-mute hover:bg-wash hover:text-ink"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4"><path d={collapsed ? "M9 3 5 7l4 4" : "M5 3l4 4-4 4"} /></svg></button>
        </div>
        {!collapsed && data && data.length === 0 && <p className="card px-3.5 py-4 text-[12px] text-faint">Waiting for headlines</p>}
        {!collapsed && (data?.length ?? 0) > 0 && <ul className="card divide-y divide-line overflow-hidden">
          {(data ?? []).map((n, idx) => {
            const dot = n.direction === "POSITIVE" ? "var(--up)" : n.direction === "NEGATIVE" ? "var(--down)" : "var(--faint)";
            const inner = <><div className="flex gap-2"><span className="mt-[5px] h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: dot }} /><span className="line-clamp-2 text-[12px] leading-[1.45]">{n.headline}</span></div><div className="mt-1 pl-[14px] text-[11px] text-faint">{n.source} · {ago(n.publishedAt, now)}</div></>;
            const isNew = fresh.has(String(n.id)); const firstLoad = known.current == null || !isNew;
            return <m.li key={n.id} layout="position" className={isNew ? "news-new" : undefined} initial={isNew ? { opacity: 0, y: -10 } : { opacity: 0 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE, delay: firstLoad ? idx * 0.04 : 0 }}>{n.tradeId ? <button onClick={() => open(n.tradeId!)} className="rowh block w-full px-3.5 py-3 text-left">{inner}</button> : <a href={n.url} target="_blank" rel="noreferrer" className="rowh block px-3.5 py-3">{inner}</a>}</m.li>;
          })}
        </ul>}
      </div>
    </aside>
  );
}
