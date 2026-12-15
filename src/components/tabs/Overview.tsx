"use client";
import { useState } from "react";
import { m } from "motion/react";
import { CountUp, EASE, rise, stagger } from "../motion";
import { usePoll } from "@/lib/hooks";
import { EquityChart } from "../charts/EquityChart";
import { Donut } from "../charts/Donut";
import { Heatmap } from "../charts/Heatmap";
import { CandleChart } from "../charts/CandleChart";
import { Delta, Empty, ErrorNote, Icon, Pnl, Section, Seg, Skeleton } from "../ui";
import { useDrawer } from "../DrawerContext";
import { money, pct, sign } from "@/lib/fmt";
import type { ChartData, DashboardData, TradeRow, View } from "@/lib/types";
import { TradesTable } from "./TradesTable";

const Row = ({ k, children, sub, bar }: { k: string; children: React.ReactNode; sub?: React.ReactNode; bar?: React.ReactNode }) => <m.div variants={rise(6)} className="!flex-wrap"><dt className="text-[13px] text-mute">{k}</dt><dd className="num text-right text-[15px] font-medium tracking-tight">{children}{sub && <div className="mt-0.5 text-[12px] font-normal text-mute">{sub}</div>}</dd>{bar && <div className="basis-full">{bar}</div>}</m.div>;
const Track = ({ v, max, warn }: { v: number; max: number; warn?: boolean }) => <div className="h-[6px] w-full rounded-full bg-wash shadow-[inset_0_0_0_1px_var(--line)]"><div className="h-full overflow-hidden rounded-full"><div className="fill-in h-full rounded-full" style={{ width: `${Math.min(100, (v / max) * 100)}%`, background: warn ? "var(--down)" : "var(--grad)" }} /></div></div>;

export function Overview({ view }: { view: View }) {
  const { data: d, error, reload } = usePoll<DashboardData>(`/api/dashboard?view=${view}`, 30000); const { open } = useDrawer();
  const [mode, setMode] = useState<"equity" | "pnl">("equity"); const [etf, setEtf] = useState<string | null>(null);
  const { data: trades } = usePoll<TradeRow[]>(view === "anand" ? null : `/api/trades?role=${view}&status=closed`, 60000);
  const { data: chart } = usePoll<ChartData>(etf ? `/api/chart?symbol=${etf}&tf=1M` : null);
  if (!d) return error ? <ErrorNote what="the dashboard" onRetry={reload} /> : <div className="space-y-6"><Skeleton className="h-[420px] w-full !rounded-[var(--r-2)]" /><div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-64 w-full !rounded-[var(--r-2)]" /><Skeleton className="h-64 w-full !rounded-[var(--r-2)]" /></div></div>;
  const a = d.account; const cap = 10; const anand = view === "anand";
  return (
    <div className="space-y-6">
      {view === "family" && <p className="flex items-start gap-2.5 rounded-[var(--r-2)] border border-line bg-[var(--navy-soft)] px-4 py-3 text-[13px] text-mute"><Icon n="info" size={16} className="mt-px text-[var(--teal)]" />Family 1 holds a 1/14 pro-rata share of the portfolio (7.14%). The other 13 families use this same template.</p>}

      <m.section initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }} className="card card-hero grid lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="min-w-0 p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
            <div>
              <div className="text-[13px] text-mute">Portfolio value</div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="text-[clamp(38px,5.6vw,58px)] font-light leading-none tracking-[-0.035em]"><CountUp id={`equity-${view}`} value={a.equity} format={(v) => money(v, 2)} dur={600} /></div>
                <div className="flex items-center gap-2 text-[13px]"><span className="text-mute">Today</span><span className={`pill ${sign(a.dayPnl)}`}><Pnl usd={a.dayPnl} dp={0} count={`day-${view}`} /><span className="opacity-80"><Delta v={a.dayPnlPct} /></span></span></div>
              </div>
            </div>
          </div>
          <div className="mt-7 flex items-center justify-between gap-4"><h2 className="text-[13.5px] font-semibold">{mode === "equity" ? "Equity" : "Daily P&L"}</h2><Seg value={mode} onChange={setMode} options={[{ v: "equity", label: "Equity" }, { v: "pnl", label: "Daily P&L" }]} /></div>
          <div className="mt-3 -mx-1"><EquityChart data={d} trades={trades} onTrade={open} mode={mode} height={anand ? 320 : 300} /></div>
          {mode === "equity" && d.equityCurve.length > 1 && <p className="mt-2 text-[12px] text-faint">Green above the {money(a.startEquity, 0)} starting value, red below. Circles are closed trades.</p>}
        </div>
        <m.dl variants={stagger(0.05, 0.1)} initial="hidden" animate="show" className="dl dl-fill border-t border-line bg-[color-mix(in_srgb,var(--wash)_45%,transparent)] px-5 py-2 sm:px-7 lg:border-l lg:border-t-0">
          <Row k={anand ? "Total return" : "Since start"}><Pnl usd={a.totalPnl} dp={0} count={`total-${view}`} /> <span className="ml-1 text-[13px]"><Delta v={a.totalPnlPct} /></span></Row>
          <Row k="Completed trades" bar={<Track v={a.completed} max={a.target} />}><CountUp id={`done-${view}`} value={a.completed} format={(v) => String(Math.round(v))} /><span className="text-mute"> / {a.target}</span></Row>
          <Row k="Win rate" sub={`${Math.round(((a.winRate ?? 0) / 100) * a.completed)} of ${a.completed} closed`}>{a.winRate == null ? "–" : pct(a.winRate, 0)}</Row>
          {!anand ? <>
            <Row k="Cash" sub={`${pct(a.grossExposurePct, 0)} invested`}>{pct(a.cashPct, 1)}</Row>
            <Row k="Largest position" bar={<Track v={a.largestPositionPct} max={cap} warn={a.largestPositionPct > cap * 0.9} />}>{pct(a.largestPositionPct, 1)}<span className="text-mute"> / {cap}% cap</span></Row></>
          : <>
            <Row k="Best trade" sub={d.bestTrade?.ticker}>{d.bestTrade ? <Pnl usd={d.bestTrade.pnl} /> : "–"}</Row>
            <Row k="Worst trade" sub={d.worstTrade?.ticker}>{d.worstTrade ? <Pnl usd={d.worstTrade.pnl} /> : "–"}</Row></>}
        </m.dl>
      </m.section>

      {d.quietBanner && !anand && <p className="rounded-[var(--r-2)] border border-line border-l-[3px] border-l-[var(--teal)] bg-surface px-4 py-3 text-[13px] text-mute shadow-[var(--hi),var(--elev-1)]">{d.quietBanner}</p>}
      {anand && <p className="card max-w-none border-l-[3px] !border-l-[var(--teal)] px-6 py-5 text-[15px] leading-[1.7]">{d.statusParagraph}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        {!anand && <Section title="Allocation"><div className="flex h-full items-center"><Donut items={d.allocation} size={204} /></div></Section>}
        <Section title="Sectors today" right="tap a tile for its chart" className={anand ? "lg:col-span-2" : ""}>
          <Heatmap tiles={d.sectors} onSelect={(e) => setEtf(etf === e ? null : e)} selected={etf} />
          {etf && <div className="fade-in mt-5 border-t border-line pt-4"><div className="mb-2 text-[12px] text-mute">{etf} · 1 month</div><CandleChart data={chart} height={220} /></div>}
        </Section>
      </div>

      {!anand && <Section flush title="Recent trades" right={<a className="link" href={view === "family" ? "/family/1?tab=history" : "/karthik?tab=history"}>All history</a>}>
        {d.recentTrades.length ? <TradesTable rows={d.recentTrades.slice(0, 6)} compact /> : <div className="p-5"><Empty title="No trades yet" hint="Every trade the pilot makes is listed here with its reason and news link." /></div>}
      </Section>}
    </div>
  );
}
