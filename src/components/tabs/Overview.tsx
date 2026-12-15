"use client";
import { useState } from "react";
import { m } from "motion/react";
import { CountUp, stagger } from "../motion";
import { usePoll } from "@/lib/hooks";
import { EquityChart } from "../charts/EquityChart";
import { Donut } from "../charts/Donut";
import { Heatmap } from "../charts/Heatmap";
import { CandleChart } from "../charts/CandleChart";
import { Delta, ErrorNote, Pnl, Section, Seg, Skeleton, Stat } from "../ui";
import { useDrawer } from "../DrawerContext";
import { money, pct, spct } from "@/lib/fmt";
import type { ChartData, DashboardData, TradeRow, View } from "@/lib/types";
import { TradesTable } from "./TradesTable";

export function Overview({ view }: { view: View }) {
  const { data: d, error, reload } = usePoll<DashboardData>(`/api/dashboard?view=${view}`, 30000); const { open } = useDrawer();
  const [mode, setMode] = useState<"equity" | "pnl">("equity"); const [etf, setEtf] = useState<string | null>(null);
  const { data: trades } = usePoll<TradeRow[]>(view === "anand" ? null : `/api/trades?role=${view}&status=closed`, 60000);
  const { data: chart } = usePoll<ChartData>(etf ? `/api/chart?symbol=${etf}&tf=1M` : null);
  if (!d) return error ? <ErrorNote what="the dashboard" onRetry={reload} /> : <div className="space-y-6"><Skeleton className="h-16 w-72" /><Skeleton className="h-64 w-full" /></div>;
  const a = d.account; const cap = 10;
  return (
    <div className="space-y-12">
      {view === "family" && <p className="text-[13px] text-mute">Family 1 holds a 1/14 pro-rata share of the portfolio (7.14%). The other 13 families use this same template.</p>}
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
        <div>
          <div className="text-[12px] text-mute">{view === "anand" ? "Portfolio value" : "Portfolio value"}</div>
          <div className="mt-1.5 text-[clamp(40px,6vw,60px)] font-light leading-none tracking-[-0.03em]"><CountUp id={`equity-${view}`} value={a.equity} format={(v) => money(v, 2)} dur={600} /></div>
        </div>
        <div className="flex gap-10">
          <div><div className="text-[12px] text-mute">Today</div><div className="mt-1.5 text-[17px]"><Pnl usd={a.dayPnl} dp={0} count={`day-${view}`} /> <span className="ml-1 text-[13px]"><Delta v={a.dayPnlPct} /></span></div></div>
          <div><div className="text-[12px] text-mute">{view === "anand" ? "Total return" : "Since start"}</div><div className="mt-1.5 text-[17px]"><Pnl usd={a.totalPnl} dp={0} count={`total-${view}`} /> <span className="ml-1 text-[13px]"><Delta v={a.totalPnlPct} /></span></div></div>
        </div>
      </div>
      {d.quietBanner && view !== "anand" && <p className="border-l-2 border-line pl-4 text-[13px] text-mute">{d.quietBanner}</p>}

      <Section title={mode === "equity" ? "Equity" : "Daily P&L"} right={<Seg value={mode} onChange={setMode} options={[{ v: "equity", label: "Equity" }, { v: "pnl", label: "Daily P&L" }]} />}>
        <EquityChart data={d} trades={trades} onTrade={open} mode={mode} height={view === "anand" ? 300 : 260} />
        {mode === "equity" && <p className="mt-1 text-[11.5px] text-faint">Green above the {money(a.startEquity, 0)} starting value, red below. Circles are closed trades.</p>}
      </Section>

      <m.div variants={stagger(0.06, 0.05)} initial="hidden" animate="show" className="grid grid-cols-2 gap-x-8 gap-y-8 border-y border-line py-7 lg:grid-cols-4">
        <Stat label="Win rate" sub={`${Math.round(((a.winRate ?? 0) / 100) * a.completed)} of ${a.completed} closed`}>{a.winRate == null ? "–" : pct(a.winRate, 0)}</Stat>
        <Stat label="Completed trades" sub={<div className="mt-1 h-[3px] w-full max-w-[120px] rounded bg-wash"><div className="h-full rounded bg-ink" style={{ width: `${(a.completed / a.target) * 100}%` }} /></div>}><CountUp id={`done-${view}`} value={a.completed} format={(v) => String(Math.round(v))} /><span className="text-mute"> / {a.target}</span></Stat>
        {view !== "anand" ? <>
          <Stat label="Cash" sub={`${pct(a.grossExposurePct, 0)} invested`}>{pct(a.cashPct, 1)}</Stat>
          <Stat label="Largest position" sub={<div className="relative mt-1 h-[3px] w-full max-w-[120px] rounded bg-wash"><div className="h-full rounded" style={{ width: `${(a.largestPositionPct / cap) * 100}%`, background: a.largestPositionPct > cap * 0.9 ? "var(--down)" : "var(--ink)" }} /></div>}>{pct(a.largestPositionPct, 1)}<span className="text-mute"> / {cap}% cap</span></Stat></>
          : <>
            <Stat label="Best trade" sub={d.bestTrade?.ticker}>{d.bestTrade ? <Pnl usd={d.bestTrade.pnl} /> : "–"}</Stat>
            <Stat label="Worst trade" sub={d.worstTrade?.ticker}>{d.worstTrade ? <Pnl usd={d.worstTrade.pnl} /> : "–"}</Stat></>}
      </m.div>

      {view === "anand" && <p className="max-w-[62ch] text-[15px] leading-[1.7]">{d.statusParagraph}</p>}

      <div className="grid gap-12 lg:grid-cols-2">
        {view !== "anand" && <Section title="Allocation"><Donut items={d.allocation} /></Section>}
        <Section title="Sectors today" right="tap a tile for its chart" className={view === "anand" ? "lg:col-span-2" : ""}>
          <Heatmap tiles={d.sectors} onSelect={(e) => setEtf(etf === e ? null : e)} selected={etf} />
          {etf && <div className="fade-in mt-4"><div className="mb-1 text-[12px] text-mute">{etf} · 1 month</div><CandleChart data={chart} height={220} /></div>}
        </Section>
      </div>

      {view !== "anand" && <Section title="Recent trades" right={<a className="link" href={view === "family" ? "/family/1?tab=history" : "/karthik?tab=history"}>All history</a>}>
        <TradesTable rows={d.recentTrades.slice(0, 6)} compact />
      </Section>}
    </div>
  );
}
