"use client";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, m } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Brand } from "./Brand";
import { DrawerProvider, useDrawer } from "./DrawerContext";
import { TickerBar } from "./TickerBar";
import { NewsRail } from "./NewsRail";
import { Palette } from "./Palette";
import { TradeDrawer } from "./TradeDrawer";
import { usePoll, useNow, useTheme } from "@/lib/hooks";
import { countdown } from "@/lib/fmt";
import { ROLES, roleFromPath, tabsFor } from "@/lib/nav";
import type { DashboardData } from "@/lib/types";

function TopBar({ onPalette }: { onPalette: () => void }) {
  const path = usePathname(); const role = roleFromPath(path); const { data } = usePoll<DashboardData>("/api/dashboard?view=karthik", 30000); const now = useNow(1000); const [theme, setTheme] = useTheme();
  const mk = data?.market; const sys = data?.system; const ok = sys?.status === "RUNNING";
  return (
    <div className="flex h-[56px] items-center gap-2.5 px-4 sm:gap-4 sm:px-6">
      <Brand />
      <nav aria-label="View" className="ml-3 hidden items-center gap-0.5 rounded-md bg-wash p-[2px] text-[12.5px] sm:flex">
        <LayoutGroup id="roles">{ROLES.map((r) => <Link key={r.id} href={r.href} className={`relative rounded px-3 py-1 transition-colors ${role === r.id ? "font-medium" : "text-mute hover:text-ink"}`}>{role === r.id && <m.span layoutId="role-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} className="absolute inset-0 rounded bg-surface shadow-[0_0_0_1px_var(--line)]" />}<span className="relative">{r.label}</span></Link>)}</LayoutGroup>
      </nav>
      <select aria-label="View" value={role} onChange={(e) => { location.href = ROLES.find((r) => r.id === e.target.value)!.href; }} className="ml-auto h-7 shrink-0 rounded-md border border-line bg-surface px-1 text-[12px] sm:hidden">{ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
      <div className="flex shrink-0 items-center gap-2 text-[12px] sm:ml-auto sm:gap-3">
        {data?.demo && <span className="whitespace-nowrap rounded border border-line px-1.5 py-[1px] text-[10.5px] font-medium tracking-wide text-mute" title="Fixtures, not real trades">DEMO DATA</span>}
        {mk && <span className="hidden items-center gap-2 sm:flex"><span className={`h-[7px] w-[7px] rounded-full ${mk.isOpen ? "bg-up" : "bg-faint"}`} /><span className="font-medium">{mk.isOpen ? "Open" : "Closed"}</span><span className="num text-mute">{(() => { const t = mk.isOpen ? mk.nextClose : mk.nextOpen; return Number.isFinite(new Date(t).getTime()) && t ? (mk.isOpen ? "closes in " : "opens in ") + countdown(t, now) : ""; })()}</span></span>}
        {sys && <span className="hidden items-center gap-1.5 text-mute sm:flex" title={`Last heartbeat ${sys.lastHeartbeat ?? "never"}`}><span className={`h-[7px] w-[7px] rounded-full ${ok ? "bg-up breathe" : "bg-down"}`} /><span className="hidden md:inline">System {sys.status.toLowerCase()}</span></span>}
        <button onClick={onPalette} className="hidden h-7 items-center gap-2 rounded-md border border-line px-2 text-mute transition-colors hover:text-ink md:flex" aria-label="Open command palette"><span>Search</span><kbd className="num rounded bg-wash px-1 text-[10px]">⌘K</kbd></button>
        <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle dark mode" className="grid h-7 w-7 place-items-center rounded-md text-mute hover:bg-wash hover:text-ink">
          {theme === "dark" ? <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/></svg> : <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M13.5 9.6A5.7 5.7 0 0 1 6.4 2.5a5.7 5.7 0 1 0 7.1 7.1Z"/></svg>}
        </button>
      </div>
    </div>
  );
}

function useTabs() {
  const path = usePathname(); const sp = useSearchParams(); const role = roleFromPath(path); const tabs = tabsFor(role);
  const standalone = path === "/workflow" || path === "/rubrics" || path.startsWith("/trade") || path === "/health";
  const base = role === "family" ? "/family/1" : "/" + role; const cur = sp.get("tab") ?? "overview";
  const href = (id: string) => (id === "overview" ? base : `${base}?tab=${id}`);
  return { tabs, cur, href, standalone };
}
function TabsTop() {
  const { tabs, cur, href, standalone } = useTabs(); if (standalone) return null;
  return (
      <nav aria-label="Sections" className="hidden-sb scroll-x hidden h-10 items-end gap-6 border-b border-line px-4 sm:flex sm:px-6">
        <LayoutGroup id="tabs">{tabs.map((t) => <Link key={t.id} href={href(t.id)} scroll={false} aria-current={cur === t.id ? "page" : undefined} className={`relative -mb-px whitespace-nowrap pb-2.5 text-[13px] transition-colors ${cur === t.id ? "font-medium" : "text-mute hover:text-ink"}`}>{t.label}{cur === t.id && <m.span layoutId="tab-underline" transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-x-0 bottom-0 h-[2px] bg-ink" />}</Link>)}</LayoutGroup>
      </nav>
  );
}
function TabsBottom() {
  const { tabs, cur, href, standalone } = useTabs(); if (standalone) return null;
  return (
      <nav aria-label="Sections" className="hidden-sb scroll-x fixed inset-x-0 bottom-8 z-30 flex border-t border-line bg-surface/95 px-1 backdrop-blur sm:hidden">
        {tabs.map((t) => <Link key={t.id} href={href(t.id)} scroll={false} className={`flex h-12 shrink-0 items-center px-3 text-[12px] ${cur === t.id ? "font-semibold text-ink shadow-[inset_0_2px_0_var(--ink)]" : "text-mute"}`}>{t.label.replace(" & Signals", "").replace(" & Health", "")}</Link>)}
      </nav>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const [pal, setPal] = useState(false); const { id } = useDrawer();
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);
  return (
    <div className="min-h-screen pb-24 sm:pb-12">
      <header className="sticky top-0 z-20 bg-paper/90 backdrop-blur"><TopBar onPalette={() => setPal(true)} /><Suspense fallback={<div className="h-10" />}><TabsTop /></Suspense></header>
      <Suspense fallback={null}><TabsBottom /></Suspense>
      <div className="mx-auto flex max-w-[1320px] gap-10 px-4 sm:px-6">
        <main className="min-w-0 flex-1 py-8">{children}
          <footer className="mt-20 border-t border-line pt-5 text-[12px] text-faint">© Anchorline Capital — pilot portfolio · paper trading only</footer>
        </main>
        <NewsRail />
      </div>
      <TickerBar />
      <Palette open={pal} setOpen={setPal} />
      <AnimatePresence>{id != null && <TradeDrawer key="drawer" id={id} />}</AnimatePresence>
    </div>
  );
}
export function Shell({ children }: { children: ReactNode }) { return <DrawerProvider><Inner>{children}</Inner></DrawerProvider>; }
