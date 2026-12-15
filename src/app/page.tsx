"use client";
import { useEffect, useRef, useState } from "react";
import { m, useInView, useScroll, useTransform, type MotionValue } from "motion/react";
import Link from "next/link";
import Lenis from "lenis";
import { Brand } from "@/components/Brand";
import { HeroScene } from "@/components/home/HeroScene";
import { usePoll } from "@/lib/hooks";
import { Delta } from "@/components/ui";
import { money, pct } from "@/lib/fmt";
import type { DashboardData } from "@/lib/types";

const EASE = [0.22, 1, 0.36, 1] as const;
const reduced = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Line-by-line mask reveal: each line rises out from behind its own clip. */
function MaskLines({ lines, delay = 0.15 }: { lines: string[]; delay?: number }) {
  return <>{lines.map((l, i) => (
    <span key={l} className="block overflow-hidden pb-[0.08em] pt-[0.04em]">
      <m.span className="block" initial={{ y: "108%" }} animate={{ y: "0%" }} transition={{ duration: 1.05, ease: EASE, delay: delay + i * 0.12 }}>{l}</m.span>
    </span>
  ))}</>;
}

/** A statement whose words light up as it scrolls through the viewport (opacity only). */
function ScrubWords({ text, quiet }: { text: string; quiet?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 45%"] });
  const words = [...text.split(" ").map((w) => ({ w, q: false })), ...(quiet ? quiet.split(" ").map((w) => ({ w, q: true })) : [])];
  return (
    <p ref={ref} className="display max-w-[24ch] text-[clamp(30px,4.2vw,58px)] leading-[1.08] text-[var(--ink)]">
      {words.map((x, i) => <Word key={i} p={scrollYProgress} at={i / words.length} quiet={x.q}>{x.w}</Word>)}
    </p>
  );
}
function Word({ p, at, quiet, children }: { p: MotionValue<number>; at: number; quiet: boolean; children: string }) {
  const o = useTransform(p, [at - 0.08, at + 0.04], [0.16, quiet ? 0.5 : 1]);
  return <><m.span style={{ opacity: o }}>{children}</m.span>{" "}</>;
}

/** A number that counts up once when it scrolls into view; the final value is in the DOM for screen readers. */
function CountUp({ to, className }: { to: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null); const inView = useInView(ref, { once: true, margin: "-15% 0px" }); const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return; if (reduced()) { setV(to); return; }
    let raf = 0; const t0 = performance.now(); const d = 1400;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / d); setV(Math.round(to * (1 - Math.pow(1 - k, 4)))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [inView, to]);
  return <span ref={ref} className={className} aria-label={String(to)}><span aria-hidden>{v.toLocaleString("en-US")}</span></span>;
}

/** Fade-and-rise once on entry; visible by default for no-JS and reduced motion. */
function Rise({ children, delay = 0, className, as = "div" }: { children: React.ReactNode; delay?: number; className?: string; as?: "div" | "li" }) {
  const C = as === "li" ? m.li : m.div;
  return <C className={className} initial={{ opacity: 0, y: 26 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-12% 0px" }} transition={{ duration: 0.8, ease: EASE, delay }}>{children}</C>;
}

const STAGES = [
  { n: "01", name: "Ingest", does: "Collects news from SEC filings, official releases, company pages, Alpaca and RSS feeds, and removes duplicates." },
  { n: "02", name: "News Analyst", does: "Reads each item, decides what happened, how big it is, and whether it is good or bad news. Gives it an Event Score." },
  { n: "03", name: "Sector Strategist", does: "Checks whether the sector is actually moving the way the news says, or if the move is already priced in." },
  { n: "04", name: "Stock Selector", does: "Chooses the single best company in the sector and writes the plain-language reason." },
  { n: "05", name: "Risk Officer", does: "Checks every hard limit: position cap, cash buffer, sector cap, daily loss. Can veto any trade." },
  { n: "06", name: "Executor", does: "Places the bracket order on the Alpaca paper account with the entry, stop and target." },
];

/** Sticky card stacking: each stage pins below the previous one and the earlier cards settle back a step. */
function Stack() {
  return (
    <ol className="relative mt-14 grid gap-6">
      {STAGES.map((s, i) => <StackCard key={s.n} s={s} i={i} />)}
    </ol>
  );
}
function StackCard({ s, i }: { s: (typeof STAGES)[number]; i: number }) {
  const ref = useRef<HTMLLIElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.94]); const dim = useTransform(scrollYProgress, [0, 1], [1, 0.55]);
  return (
    <li ref={ref} className="sticky" style={{ top: `calc(96px + ${i * 22}px)` }}>
      <m.div style={{ scale, opacity: dim }} className="well grained origin-top grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-8 gap-y-3 rounded-[var(--r-sheet)] border border-[var(--line)] p-8 sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,1.3fr)] sm:px-10 sm:py-9">
        <span className="figure text-[44px] leading-none text-[var(--brass)]">{s.n}</span>
        <h3 className="display text-[clamp(24px,2.4vw,32px)] leading-[1.05]">{s.name}</h3>
        <p className="col-span-2 max-w-[52ch] text-[16px] leading-[1.6] text-[var(--mute)] sm:col-span-1">{s.does}</p>
      </m.div>
    </li>
  );
}

/** Border spotlight that follows the pointer on a role card (mouse only; static on touch and reduced motion). */
function RoleCard({ href, name, line, figure, foot }: { href: string; name: string; line: string; figure: React.ReactNode; foot: React.ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const move = (e: React.PointerEvent) => { if (e.pointerType !== "mouse" || reduced() || !ref.current) return; const r = ref.current.getBoundingClientRect(); ref.current.style.setProperty("--mx", `${e.clientX - r.left}px`); ref.current.style.setProperty("--my", `${e.clientY - r.top}px`); };
  return (
    <Link ref={ref} href={href} onPointerMove={move} className="role-card well group relative flex min-h-[300px] flex-col justify-between rounded-[var(--r-sheet)] p-8">
      <div className="flex items-start justify-between gap-4">
        <div><h3 className="display text-[30px] leading-none">{name}</h3><p className="mt-3 max-w-[28ch] text-[15px] leading-[1.55] text-[var(--mute)]">{line}</p></div>
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--line)] text-[var(--mute)] transition-[transform,color,border-color] duration-300 group-hover:translate-x-1 group-hover:border-[var(--brass)] group-hover:text-[var(--brass)]"><svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 9h12M10 4l5 5-5 5" /></svg></span>
      </div>
      <div><div className="figure text-[44px] leading-none">{figure}</div><div className="mt-3 text-[13.5px] text-[var(--mute)]">{foot}</div></div>
    </Link>
  );
}

export default function Home() {
  const { data: k } = usePoll<DashboardData>("/api/dashboard?view=karthik", 30000); const { data: f } = usePoll<DashboardData>("/api/dashboard?view=family", 30000); const { data: a } = usePoll<DashboardData>("/api/dashboard?view=anand", 30000);
  useEffect(() => { document.title = "Anchorline Capital"; if (reduced()) return; const l = new Lenis({ lerp: 0.1 }); let id = requestAnimationFrame(function raf(t) { l.raf(t); id = requestAnimationFrame(raf); }); return () => { cancelAnimationFrame(id); l.destroy(); }; }, []);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const f = () => setScrolled(scrollY > innerHeight * 0.6); f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, []);
  const fn = k?.funnel; const top = Math.max(1, fn?.news ?? 1);
  const rows = fn ? [["Events scored", fn.events], ["Sector checks", fn.sectorChecks], ["Stock picks", fn.stockPicks], ["Trades placed", fn.trades]] as const : [];
  return (
    <div data-theme="dark" className="home relative min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <HeroScene />
      <header data-scrolled={scrolled} className="home-header fixed inset-x-0 top-0 z-30 flex h-[72px] items-center justify-between px-6 sm:px-10">
        <Brand dark href="/" />
        <nav className="flex items-center gap-1 text-[14px]" aria-label="Main">
          <Link href="/workflow" className="nav-link hidden sm:block">Workflow</Link>
          <Link href="/rubrics" className="nav-link hidden sm:block">Rubrics</Link>
          <Link href="/karthik" className="cta cta--primary ml-2 h-10 px-5">Dashboard</Link>
        </nav>
      </header>

      <main className="relative z-10">
        {/* 1. Hero: headline, one sentence, two actions. The anchor is the signature, live on the right. */}
        <section className="pointer-events-none flex min-h-[100svh] items-center px-6 sm:px-10">
          <div className="pointer-events-auto w-full max-w-[1280px] pt-10 sm:mx-auto">
            <h1 className="display max-w-[11ch] text-[clamp(48px,7.6vw,112px)] leading-[0.98] [overflow-wrap:break-word]"><MaskLines lines={["Every trade,", "explained."]} /></h1>
            <m.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 0.55 }} className="mt-7 max-w-[40ch] text-[18px] leading-[1.6] text-[var(--mute)]">An AI pilot that reads the news and paper-trades a family office portfolio, with the reason behind every position one click away.</m.p>
            <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.75 }} className="mt-10 flex flex-wrap gap-3">
              <Link href="/karthik" className="cta cta--primary h-12 px-7 text-[15px]">Open the dashboard</Link>
              <Link href="/workflow" className="cta cta--ghost h-12 px-7 text-[15px]">Watch the pipeline</Link>
            </m.div>
          </div>
        </section>

        {/* 2. Statement, lit word by word on scroll. */}
        <section className="seam relative bg-[var(--paper)] px-6 pb-28 pt-36 sm:px-10">
          <div className="mx-auto max-w-[1280px]"><ScrubWords text="It reads the news, picks one stock at a time, and trades under strict limits." quiet="Nothing here is real money." /></div>
        </section>

        {/* 3. Today's funnel: one figure as the section, with what it narrowed down to. Live data. */}
        <section className="bg-[var(--paper)] px-6 py-24 sm:px-10">
          <div className="mx-auto grid max-w-[1280px] items-end gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Rise>
              <div className="figure text-[clamp(110px,16vw,220px)] leading-[0.82] text-[var(--brass)]">{fn ? <CountUp to={fn.news} /> : "–"}</div>
              <p className="mt-5 text-[16px] text-[var(--mute)]">headlines read today</p>
            </Rise>
            <Rise delay={0.1}>
              <h2 className="display text-[clamp(28px,3vw,40px)] leading-[1.08]">Ten agents, seven gates, one paper account.</h2>
              <p className="mt-4 max-w-[46ch] text-[16px] leading-[1.6] text-[var(--mute)]">Each idea has to clear every gate. When one is stopped, the reason is kept and shown.</p>
              <dl className="mt-9 border-t border-[var(--line)]">
                {rows.map(([label, n], i) => (
                  <div key={label} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center border-b border-[var(--line)] py-4">
                    <m.span aria-hidden className="absolute inset-y-[6px] left-0 origin-left rounded-[4px] bg-[var(--teal-soft)]" style={{ width: `${Math.max(2, (n / top) * 100)}%` }} initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.1, ease: EASE, delay: 0.2 + i * 0.1 }} />
                    <dt className="relative pl-3 text-[15px]">{label}</dt><dd className="figure relative pr-3 text-[24px]"><CountUp to={n} /></dd>
                  </div>
                ))}
              </dl>
              <Link href="/workflow" className="text-link mt-7 inline-block text-[15px]">See the live pipeline</Link>
            </Rise>
          </div>
        </section>

        {/* 4. The pipeline as a stack of cards that pin and settle as you scroll. */}
        <section className="bg-[var(--paper)] px-6 pb-40 pt-16 sm:px-10">
          <div className="mx-auto max-w-[1080px]">
            <Rise><h2 className="display text-[clamp(32px,3.6vw,52px)] leading-[1.04]">How an idea becomes a trade.</h2></Rise>
            <Stack />
          </div>
        </section>

        {/* 5. Choose a view: the three dashboards, each with its live figure. */}
        <section className="bg-[var(--paper)] px-6 pb-28 sm:px-10">
          <div className="mx-auto max-w-[1280px]">
            <Rise><h2 className="display text-[clamp(28px,3vw,40px)]">Choose a view</h2></Rise>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              <Rise className="grid"><RoleCard href="/karthik" name="Karthik" line="The full desk. Every trade, score, cost and agent." figure={k ? money(k.account.equity, 0) : "–"} foot={k ? <><Delta v={k.account.dayPnlPct} /> today, {k.positions.length} open positions</> : "Loading"} /></Rise>
              <Rise className="grid" delay={0.08}><RoleCard href="/family/1" name="Family" line="One family's pro-rata share, in plain language." figure={f ? money(f.account.equity, 0) : "–"} foot={f ? <><Delta v={f.account.totalPnlPct} /> since start, a 1/14 share</> : "Loading"} /></Rise>
              <Rise className="grid" delay={0.16}><RoleCard href="/anand" name="Anand" line="A one-page summary of how the pilot is doing." figure={a ? <>{a.account.totalPnlPct >= 0 ? "+" : "−"}{pct(Math.abs(a.account.totalPnlPct), 1)}</> : "–"} foot={a ? <>{a.account.completed} of {a.account.target} trades{a.account.winRate != null ? `, ${pct(a.account.winRate, 0)} won` : ""}</> : "Loading"} /></Rise>
            </div>
          </div>
        </section>

        <footer className="border-t border-[var(--line)] bg-[var(--paper)] px-6 py-8 text-[13px] text-[var(--mute)] sm:px-10">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4"><Brand dark size={26} href={null} /><span>© Anchorline Capital — pilot portfolio · paper trading only</span></div>
        </footer>
      </main>
    </div>
  );
}
