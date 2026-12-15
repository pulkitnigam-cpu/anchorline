"use client";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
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
import { ROLES, SYSTEM_ITEMS, TRADING_IDS, roleFromPath, systemActive, tabsFor } from "@/lib/nav";
import { Icon } from "./ui";
import { EASE } from "./motion";
import type { DashboardData } from "@/lib/types";

function TopBar({ onPalette }: { onPalette: () => void }) {
  const path = usePathname(); const role = roleFromPath(path); const { data } = usePoll<DashboardData>("/api/dashboard?view=karthik", 30000); const now = useNow(1000); const [theme, setTheme] = useTheme();
  const mk = data?.market; const sys = data?.system; const ok = sys?.status === "RUNNING";
  const clock = mk ? (() => { const t = mk.isOpen ? mk.nextClose : mk.nextOpen; return Number.isFinite(new Date(t).getTime()) && t ? (mk.isOpen ? "closes in " : "opens in ") + countdown(t, now) : ""; })() : "";
  return (
    <div className="flex h-[56px] items-center gap-2 px-3 sm:gap-4 sm:px-6">
      <Brand />
      <nav aria-label="View" className="seg ml-3 hidden items-center gap-0.5 rounded-[var(--r-ctl)] p-[3px] text-[12.5px] sm:flex">
        <LayoutGroup id="roles">{ROLES.map((r) => <Link key={r.id} href={r.href} aria-current={role === r.id ? "page" : undefined} className={`relative rounded-[var(--r-seg)] px-3 py-1 transition-colors ${role === r.id ? "font-medium" : "text-mute hover:text-ink"}`}>{role === r.id && <m.span layoutId="role-pill" transition={{ type: "spring", stiffness: 500, damping: 38 }} className="absolute inset-0 rounded-[var(--r-seg)] bg-surface seg-thumb" />}<span className="relative">{r.label}</span></Link>)}</LayoutGroup>
      </nav>
      <select aria-label="View" value={role} onChange={(e) => { location.href = ROLES.find((r) => r.id === e.target.value)!.href; }} className="field ml-auto h-8 shrink-0 px-1 text-[12px] sm:hidden">{ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
      <div className="flex shrink-0 items-center gap-1.5 text-[12px] sm:ml-auto sm:gap-2.5">
        {data?.demo && <span className="whitespace-nowrap rounded-full border border-line bg-surface px-1.5 py-[2px] text-[10.5px] sm:px-2 font-medium text-mute shadow-[var(--hi)]" title="Fixtures, not real trades">DEMO DATA</span>}
        {(mk || sys) && <span className="pillbtn hidden h-7 items-center gap-3 px-3 sm:flex">
          {mk && <span className="flex items-center gap-2"><span className={`h-[7px] w-[7px] rounded-full ${mk.isOpen ? "bg-up" : "bg-faint"}`} /><span className="font-medium">{mk.isOpen ? "Open" : "Closed"}</span><span className="num hidden text-mute lg:inline">{clock}</span></span>}
          {mk && sys && <span className="h-3 w-px bg-line" />}
          {sys && <span className="flex items-center gap-1.5 text-mute" title={`Last heartbeat ${sys.lastHeartbeat ?? "never"}`}><span className={`h-[7px] w-[7px] rounded-full ${ok ? "bg-up breathe" : "bg-down"}`} /><span className="hidden md:inline">System {sys.status.toLowerCase()}</span></span>}
        </span>}
        <button onClick={onPalette} className="pillbtn hidden h-7 items-center gap-2 px-3 text-mute hover:text-ink lg:flex" aria-label="Open command palette"><Icon n="search" size={13} /><span>Search</span><kbd className="num rounded bg-wash px-1 text-[10px]">⌘K</kbd></button>
        <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle dark mode" className="grid h-8 w-8 place-items-center rounded-[var(--r-ctl)] text-mute hover:bg-wash hover:text-ink">
          {theme === "dark" ? <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/></svg> : <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M13.5 9.6A5.7 5.7 0 0 1 6.4 2.5a5.7 5.7 0 1 0 7.1 7.1Z"/></svg>}
        </button>
      </div>
    </div>
  );
}

const TAB_ICON: Record<string, string> = { overview: "overview", positions: "positions", history: "history", news: "news", learning: "learning", workflow: "workflow" };
function useTabs() {
  const path = usePathname(); const sp = useSearchParams(); const role = roleFromPath(path); const all = tabsFor(role);
  const hidden = path.startsWith("/trade"); const sysOn = role === "karthik" ? systemActive(path, sp.get("tab")) : null;
  const standalone = path === "/workflow" || path === "/rubrics" || path === "/health";
  const tabs = role === "karthik" ? all.filter((t) => (TRADING_IDS as readonly string[]).includes(t.id)) : all;
  const base = role === "family" ? "/family/1" : "/" + role; const cur = sysOn || standalone ? null : sp.get("tab") ?? "overview";
  const href = (id: string) => (id === "overview" ? base : `${base}?tab=${id}`);
  return { tabs, cur, href, hidden, sysOn, hasSystem: role === "karthik" };
}
function SystemMenu({ active }: { active: string | null }) {
  const [open, setOpen] = useState(false); const btn = useRef<HTMLButtonElement>(null); const pop = useRef<HTMLDivElement>(null); const cur = SYSTEM_ITEMS.find((i) => i.id === active);
  useEffect(() => {
    if (!open) return; pop.current?.querySelector<HTMLElement>('[aria-current="page"],a')?.focus();
    const down = (e: PointerEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); setOpen(false); btn.current?.focus(); return; }
      const els = Array.from(pop.current?.querySelectorAll<HTMLElement>("a") ?? []); const i = els.indexOf(document.activeElement as HTMLElement);
      if (e.key === "ArrowDown") { e.preventDefault(); els[(i + 1) % els.length]?.focus(); } else if (e.key === "ArrowUp") { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); } else if (e.key === "Home") { e.preventDefault(); els[0]?.focus(); } else if (e.key === "End") { e.preventDefault(); els[els.length - 1]?.focus(); } else if (e.key === "Tab") setOpen(false);
    };
    document.addEventListener("pointerdown", down); document.addEventListener("keydown", key); return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="relative self-center pb-[1px]">
      <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls="system-menu" onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        className={`pillbtn flex h-8 items-center gap-2 pl-3 pr-2.5 text-[12.5px] ${cur ? "!border-[color-mix(in_srgb,var(--teal)_45%,var(--line))] !bg-[var(--teal-soft)] font-medium" : "text-mute hover:text-ink"}`}>
        <Icon n="system" size={14} /><span>System</span>{cur && <span className="rounded-full bg-surface px-2 py-[1px] text-[11.5px] text-ink shadow-[0_0_0_1px_var(--line)]">{cur.label}</span>}<Icon n="chevron" size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>{open && <m.div key="menu" ref={pop} id="system-menu" role="menu" aria-label="System" className="menu absolute right-0 top-[calc(100%+8px)] z-40 w-[232px] p-1.5" style={{ transformOrigin: "top right" }}
        initial={{ opacity: 0, scale: 0.96, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.14, ease: EASE } }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.09, ease: EASE } }}>
        {SYSTEM_ITEMS.map((i) => <Link key={i.id} role="menuitem" href={i.href} scroll={false} aria-current={active === i.id ? "page" : undefined} onClick={() => setOpen(false)} className="menu-item"><Icon n={i.icon} size={15} className={active === i.id ? "text-[var(--teal)]" : "text-mute"} /><span className={active === i.id ? "font-medium" : ""}>{i.label}</span></Link>)}
      </m.div>}</AnimatePresence>
    </div>
  );
}
function TabsTop() {
  const { tabs, cur, href, hidden, sysOn, hasSystem } = useTabs(); if (hidden) return null;
  return (
    <nav aria-label="Sections" className="hidden h-11 items-end justify-between gap-6 border-b border-line px-4 sm:flex sm:px-6">
      <div className="hidden-sb scroll-x flex min-w-0 items-end gap-6"><LayoutGroup id="tabs">{tabs.map((t) => <Link key={t.id} href={href(t.id)} scroll={false} aria-current={cur === t.id ? "page" : undefined} className="tab-link">{TAB_ICON[t.id] && <Icon n={TAB_ICON[t.id]} size={15} />}{t.label}{cur === t.id && <m.span layoutId="tab-underline" transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[image:var(--grad)]" />}</Link>)}</LayoutGroup></div>
      {hasSystem && <SystemMenu active={sysOn} />}
    </nav>
  );
}
function TabsBottom() {
  const { tabs, cur, href, hidden, sysOn, hasSystem } = useTabs(); const [sheet, setSheet] = useState(false); const first = useRef<HTMLAnchorElement>(null); const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!sheet) return; first.current?.focus(); const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setSheet(false); opener.current?.focus(); } }; document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key);
  }, [sheet]);
  if (hidden) return null; const n = tabs.length + (hasSystem ? 1 : 0); const short = (l: string) => l.replace(" & Signals", "").replace(" & Health", "");
  const cell = "relative flex h-[52px] min-w-0 flex-col items-center justify-center gap-[3px] text-[11px]";
  return (
    <>
      <nav aria-label="Sections" className="fixed inset-x-0 bottom-8 z-30 grid border-t border-line bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] backdrop-blur-xl sm:hidden" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        <LayoutGroup id="tabs-m">{tabs.map((t) => <Link key={t.id} href={href(t.id)} scroll={false} aria-current={cur === t.id ? "page" : undefined} className={`${cell} ${cur === t.id ? "font-semibold text-ink" : "text-mute"}`}>{cur === t.id && <m.span layoutId="tab-top" transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-x-3 top-0 h-[2px] rounded-b bg-[image:var(--grad)]" />}{TAB_ICON[t.id] && <Icon n={TAB_ICON[t.id]} size={18} className={cur === t.id ? "text-[var(--teal)]" : ""} />}<span className="truncate">{short(t.label)}</span></Link>)}</LayoutGroup>
        {hasSystem && <button ref={opener} type="button" aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(true)} className={`${cell} ${sysOn ? "font-semibold text-ink" : "text-mute"}`}>{sysOn && <span className="absolute inset-x-3 top-0 h-[2px] rounded-b bg-[image:var(--grad)]" />}<Icon n="system" size={18} className={sysOn ? "text-[var(--teal)]" : ""} /><span>System</span></button>}
      </nav>
      <AnimatePresence>{sheet && <div key="sheet" className="fixed inset-0 z-50 sm:hidden" role="dialog" aria-modal="true" aria-label="System">
        <m.div className="absolute inset-0 bg-[rgba(8,16,28,.4)]" onClick={() => { setSheet(false); opener.current?.focus(); }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
        <m.div className="menu absolute inset-x-2 bottom-2 rounded-[var(--r-sheet)] p-2 pb-3" initial={{ y: "105%" }} animate={{ y: 0, transition: { type: "spring", stiffness: 420, damping: 38, mass: 0.9 } }} exit={{ y: "105%", transition: { duration: 0.18, ease: EASE } }}><div className="mx-auto mb-2 mt-1 h-1 w-9 rounded-full bg-line" /><div className="px-3 pb-1 pt-1 text-[12px] text-mute">System</div>
          {SYSTEM_ITEMS.map((i, k) => <Link key={i.id} ref={k === 0 ? first : undefined} href={i.href} scroll={false} aria-current={sysOn === i.id ? "page" : undefined} onClick={() => setSheet(false)} className="menu-item !py-3 text-[14px]"><Icon n={i.icon} size={18} className={sysOn === i.id ? "text-[var(--teal)]" : "text-mute"} /><span className={sysOn === i.id ? "font-medium" : ""}>{i.label}</span></Link>)}
        </m.div>
      </div>}</AnimatePresence>
    </>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const [pal, setPal] = useState(false); const { id } = useDrawer(); const [sc, setSc] = useState(false);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((p) => !p); } }; window.addEventListener("keydown", f); return () => window.removeEventListener("keydown", f); }, []);
  useEffect(() => { const f = () => setSc(window.scrollY > 4); f(); window.addEventListener("scroll", f, { passive: true }); return () => window.removeEventListener("scroll", f); }, []);
  return (
    <div className="app-bg min-h-screen pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(4rem+env(safe-area-inset-bottom))]">
      <header className="hdr sticky top-0 z-20" data-scrolled={sc}><TopBar onPalette={() => setPal(true)} /><Suspense fallback={<div className="h-11" />}><TabsTop /></Suspense></header>
      <Suspense fallback={null}><TabsBottom /></Suspense>
      <div className="mx-auto flex max-w-[1320px] gap-8 px-4 sm:px-6">
        <main className="min-w-0 flex-1 py-7 sm:py-9">{children}
          <footer className="mt-20 flex items-center gap-2.5 border-t border-line pt-5 text-[12px] text-faint"><span aria-hidden className="h-[6px] w-[6px] rounded-full bg-[image:var(--grad)]" />© Anchorline Capital — pilot portfolio · paper trading only</footer>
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
