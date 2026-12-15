"use client";
import { useEffect, useRef } from "react";
import { m } from "motion/react";
import { EASE, Reveal } from "@/components/motion";
import Link from "next/link";
import Lenis from "lenis";
import { Brand } from "@/components/Brand";
import { HeroScene } from "@/components/home/HeroScene";
import { usePoll } from "@/lib/hooks";
import { Delta } from "@/components/ui";
import { money, pct } from "@/lib/fmt";
import type { DashboardData } from "@/lib/types";

function RoleCard({ href, name, line, stats, foot }: { href: string; name: string; line: string; stats: React.ReactNode; foot: React.ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null); const raf = useRef(0);
  const move = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return; const el = ref.current; if (!el) return; const r = el.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => { el.style.setProperty("--ry", `${((px - 0.5) * 7).toFixed(2)}deg`); el.style.setProperty("--rx", `${((0.5 - py) * 5).toFixed(2)}deg`); el.style.setProperty("--ty", "-4px"); el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`); el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`); });
  };
  const leave = () => { cancelAnimationFrame(raf.current); const el = ref.current; if (!el) return; ["--rx", "--ry", "--ty"].forEach((k) => el.style.removeProperty(k)); };
  return (
    <Link ref={ref} href={href} onPointerMove={move} onPointerLeave={leave} className="tilt group relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[rgba(10,22,38,.72)] p-7 backdrop-blur-md hover:border-[rgba(0,179,134,.55)] hover:bg-[rgba(12,28,48,.85)]">
      <span aria-hidden className="glow pointer-events-none absolute inset-0" />
      <div className="relative"><div className="flex items-center justify-between"><h3 className="text-[22px] font-semibold tracking-tight">{name}</h3>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-white/40 transition-all duration-300 group-hover:translate-x-1 group-hover:text-[#2cf0bd]"><path d="M3 9h12M10 4l5 5-5 5" /></svg></div>
        <p className="mt-2 max-w-[28ch] text-[14px] leading-relaxed text-white/60">{line}</p></div>
      <div className="relative"><div className="num text-[34px] font-light leading-none tracking-tight">{stats}</div><div className="mt-2 text-[12.5px] text-white/50">{foot}</div></div>
    </Link>
  );
}

export default function Home() {
  const { data: k } = usePoll<DashboardData>("/api/dashboard?view=karthik", 30000); const { data: f } = usePoll<DashboardData>("/api/dashboard?view=family", 30000); const { data: a } = usePoll<DashboardData>("/api/dashboard?view=anand", 30000);
  useEffect(() => { document.title = "Anchorline Capital"; if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const l = new Lenis({ lerp: 0.12 }); let id = requestAnimationFrame(function raf(t) { l.raf(t); id = requestAnimationFrame(raf); }); return () => { cancelAnimationFrame(id); l.destroy(); }; }, []);
  const steps = ["Ingest", "Analyst", "Sector", "Stock", "Risk", "Executor", "Alpaca"];
  return (
    <div data-theme="dark" className="relative min-h-screen bg-[#0a1626] text-[#e8edf5]">
      <HeroScene />
      <header className="fixed inset-x-0 top-0 z-20 flex h-[68px] items-center justify-between px-6 sm:px-10"><Brand dark href="/" />
        <nav className="flex items-center gap-1 text-[13px] text-white/70">{[["Workflow", "/workflow"], ["Rubrics", "/rubrics"], ["Dashboard", "/karthik"]].map(([l, h]) => <Link key={h} href={h} className={`${h === "/karthik" ? "" : "hidden sm:block"} rounded-md px-3 py-1.5 transition-colors hover:bg-white/10 hover:text-white`}>{l}</Link>)}</nav></header>

      <main className="relative z-10">
        <section className="flex min-h-[100svh] items-center px-6 sm:px-10">
          <div className="max-w-[640px] pt-16">
            <m.h1 initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 0.1 }} className="text-[clamp(40px,6.4vw,84px)] font-semibold leading-[0.98] tracking-[-0.035em]">Every trade,<br />explained.</m.h1>
            <m.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.35 }} className="mt-6 max-w-[44ch] text-[17px] leading-[1.6] text-white/65">An AI pilot that reads the news and paper-trades a family office portfolio, with the reason behind every position one click away.</m.p>
            <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE, delay: 0.55 }} className="mt-9 flex flex-wrap gap-3"><Link href="/karthik" className="press inline-flex h-11 items-center rounded-full bg-[#00b386] px-6 text-[14px] font-medium text-[#04241b] transition-colors hover:bg-[#19cc9d]">Open the dashboard</Link><Link href="/workflow" className="press inline-flex h-11 items-center rounded-full border border-white/20 px-6 text-[14px] transition-colors hover:border-white/50 hover:bg-white/5">Watch the pipeline</Link></m.div>
          </div>
        </section>

        <section className="flex min-h-[70svh] items-center px-6 sm:px-10"><Reveal as="p" y={20} dur={0.7} className="max-w-[26ch] text-[clamp(26px,3.6vw,46px)] font-medium leading-[1.15] tracking-[-0.025em] text-white/90">It reads the news, picks one stock at a time, and trades under strict limits. Nothing here is real money.</Reveal></section>

        <section className="px-6 py-24 sm:px-10"><div className="mx-auto max-w-[1180px]">
          <Reveal as="h2" className="mb-8 text-[13px] font-medium text-white/50">Choose a view</Reveal>
          <div className="grid gap-4 md:grid-cols-3">
            <Reveal className="grid" delay={0}><RoleCard href="/karthik" name="Karthik" line="The full desk. Every trade, score, cost and agent." stats={k ? money(k.account.equity, 0) : "–"} foot={k ? <><Delta v={k.account.dayPnlPct} /> today · {k.positions.length} open positions</> : "Loading"} /></Reveal>
            <Reveal className="grid" delay={0.09}><RoleCard href="/family/1" name="Family" line="One family's pro-rata share, in plain language." stats={f ? money(f.account.equity, 0) : "–"} foot={f ? <><Delta v={f.account.totalPnlPct} /> since start · 1/14 share</> : "Loading"} /></Reveal>
            <Reveal className="grid" delay={0.18}><RoleCard href="/anand" name="Anand" line="A one-page summary of how the pilot is doing." stats={a ? <>{a.account.totalPnlPct >= 0 ? "+" : "-"}{pct(Math.abs(a.account.totalPnlPct), 1)}</> : "–"} foot={a ? <>{a.account.completed} of {a.account.target} trades · {a.account.winRate != null ? pct(a.account.winRate, 0) : "–"} won</> : "Loading"} /></Reveal>
          </div></div></section>

        <section className="px-6 pb-32 sm:px-10"><div className="mx-auto max-w-[1180px] border-t border-white/10 pt-14">
          <Reveal className="grid items-end gap-10 lg:grid-cols-[1fr_auto]"><div><h2 className="text-[clamp(22px,2.6vw,32px)] font-medium tracking-tight">Ten agents, seven gates, one paper account.</h2><p className="mt-3 max-w-[50ch] text-[15px] leading-relaxed text-white/55">Each idea has to clear every gate. When one is stopped, the reason is kept and shown.</p></div><Link href="/workflow" className="link text-[14px]" style={{ color: "#2cf0bd" }}>See the live pipeline</Link></Reveal>
          <ol className="mt-10 flex items-center overflow-x-auto pb-2">{steps.map((s, i) => <Reveal as="li" key={s} delay={i * 0.07} y={10} dur={0.45} className="flex shrink-0 items-center"><span className="flex items-center gap-2 rounded-full border border-white/12 px-3.5 py-1.5 text-[12.5px] text-white/75">{i === 5 && <span className="h-[6px] w-[6px] rounded-full bg-[#00b386] breathe" />}{s}</span>{i < steps.length - 1 && <span className="h-px w-8 bg-white/15 sm:w-12" />}</Reveal>)}</ol>
        </div></section>

        <footer className="relative border-t border-white/10 px-6 py-6 text-[12px] text-white/40 sm:px-10">© Anchorline Capital — pilot portfolio · paper trading only</footer>
      </main>
    </div>
  );
}
