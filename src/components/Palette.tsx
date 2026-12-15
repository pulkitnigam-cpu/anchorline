"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePoll, useTheme } from "@/lib/hooks";
import type { TradeRow } from "@/lib/types";
import { KARTHIK_TABS, SYSTEM_ITEMS, TRADING_IDS } from "@/lib/nav";
import { useDrawer } from "./DrawerContext";

export function Palette({ open, setOpen }: { open: boolean; setOpen: (b: boolean) => void }) {
  const [q, setQ] = useState(""); const [sel, setSel] = useState(0); const router = useRouter(); const { open: openTrade } = useDrawer(); const [theme, setTheme] = useTheme(); const input = useRef<HTMLInputElement>(null);
  const { data: trades } = usePoll<TradeRow[]>(open ? "/api/trades" : null);
  useEffect(() => { if (open) { setQ(""); setSel(0); setTimeout(() => input.current?.focus(), 10); } }, [open]);
  const items = useMemo(() => {
    const all: { label: string; hint: string; run: () => void }[] = [
      ...KARTHIK_TABS.filter((t) => (TRADING_IDS as readonly string[]).includes(t.id)).map((t) => ({ label: t.label, hint: "Go to tab", run: () => router.push(t.id === "overview" ? "/karthik" : `/karthik?tab=${t.id}`) })),
      ...SYSTEM_ITEMS.map((t) => ({ label: t.label, hint: "System", run: () => router.push(t.href) })),
      { label: "Toggle dark mode", hint: "Theme", run: () => setTheme(theme === "dark" ? "light" : "dark") },
      { label: "Anand summary", hint: "View", run: () => router.push("/anand") }, { label: "Family view", hint: "View", run: () => router.push("/family/1") },
      ...(trades ?? []).map((t) => ({ label: `${t.ticker} ${t.side === "SHORT" ? "short" : ""}`.trim(), hint: t.headline, run: () => openTrade(t.id) })),
    ];
    const s = q.trim().toLowerCase(); return (s ? all.filter((i) => (i.label + " " + i.hint).toLowerCase().includes(s)) : all).slice(0, 12);
  }, [q, trades, router, openTrade, theme, setTheme]);
  if (!open) return null;
  const go = (i: number) => { items[i]?.run(); setOpen(false); };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[rgba(8,16,28,.4)] px-4 pt-[14vh] backdrop-blur-[3px]" onMouseDown={() => setOpen(false)}>
      <div role="dialog" aria-label="Command palette" className="pop-in menu w-full max-w-[540px] overflow-hidden !rounded-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} placeholder="Jump to a tab or ticker" aria-label="Jump to a tab or ticker" className="w-full border-b border-line bg-transparent px-4 py-3.5 text-[14px] outline-none placeholder:text-faint focus-visible:border-[var(--brass)] focus-visible:shadow-[inset_0_-1px_0_var(--brass)]"
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); } else if (e.key === "Enter") go(sel); else if (e.key === "Escape") setOpen(false); }} />
        <ul className="max-h-[320px] overflow-auto p-1.5">{items.map((it, i) => <li key={i}><button onMouseEnter={() => setSel(i)} onClick={() => go(i)} className={`flex w-full items-baseline justify-between gap-4 rounded-[var(--r-ctl)] px-3 py-2.5 text-left text-[13px] ${i === sel ? "bg-[var(--teal-soft)]" : ""}`}><span>{it.label}</span><span className="truncate text-[11px] text-faint">{it.hint}</span></button></li>)}{items.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-mute">Nothing matches</li>}</ul>
      </div>
    </div>
  );
}
