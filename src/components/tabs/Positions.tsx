"use client";
import { usePoll } from "@/lib/hooks";
import { useDrawer } from "../DrawerContext";
import { Chip, Delta, Empty, ErrorNote, Monogram, Pnl, Skeleton, Spark } from "../ui";
import { money, pct, spct } from "@/lib/fmt";
import type { DashboardData, View } from "@/lib/types";

export function Positions({ view }: { view: View }) {
  const { data: d, error, reload } = usePoll<DashboardData>(`/api/dashboard?view=${view}`, 20000); const { open } = useDrawer();
  if (!d) return error ? <ErrorNote what="positions" onRetry={reload} /> : <Skeleton className="h-64 w-full !rounded-[var(--r-2)]" />;
  const rows = d.positions;
  if (!rows.length) return <Empty title="No open positions" hint="New positions appear here the moment the Executor fills an order." />;
  const total = rows.reduce((s, p) => s + p.pnl, 0);
  const Hold = ({ p }: { p: (typeof rows)[number] }) => { const left = p.maxDays - p.dayOfHold; return <div className="flex items-center gap-2"><span className="flex gap-[3px]">{Array.from({ length: p.maxDays }).map((_, i) => <span key={i} className={`h-[5px] w-3 rounded-full ${i < p.dayOfHold ? "bg-[image:var(--grad)]" : "bg-line"}`} />)}</span><span className="num whitespace-nowrap text-[11.5px] text-mute">{left === 0 ? "exits today" : `${left}d left`}</span></div>; };
  const F = ({ k, children, cls = "" }: { k: string; children: React.ReactNode; cls?: string }) => <div><div className="text-[11.5px] text-mute">{k}</div><div className={`num mt-0.5 text-[13px] ${cls}`}>{children}</div></div>;
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3"><div className="flex items-baseline"><span className="num text-[30px] font-light tracking-tight">{rows.length}</span><span className="ml-2 text-[13px] text-mute">open positions</span></div><div className={`pill ${total >= 0 ? "up" : "down"} !text-[13px]`}><span className="text-mute">Unrealised</span><Pnl usd={total} dp={0} className="text-[14px] font-medium" /></div></div>
      <div className="card"><div className="tbl-wrap scroll-x hidden lg:block"><table className="tbl w-full min-w-[860px] text-[12.5px]">
        <thead><tr>{["Ticker", "Sector", "Qty", "Avg", "Last", "Day", "P&L", "% of book", "Hold", "Stop", "Target", ""].map((h, i) => <th key={i} className={`th px-[5px] py-3 font-medium first:pl-5 last:pr-5 ${i >= 2 && i !== 8 && i !== 11 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((p) => (
            <tr key={p.ticker} tabIndex={0} onClick={() => p.tradeId && open(p.tradeId)} onKeyDown={(e) => e.key === "Enter" && p.tradeId && open(p.tradeId)} className="rowh cursor-pointer" style={{ background: p.pnl >= 0 ? "var(--up-soft)" : "var(--down-soft)" }}>
              <td className="px-[5px] py-3 pl-5"><span className="flex items-center gap-2.5"><Monogram t={p.ticker} /><span className="font-semibold">{p.ticker}</span>{p.side === "SHORT" && <span className="rounded bg-[var(--down-soft)] px-1.5 text-[10.5px] down">SHORT</span>}</span></td>
              <td className="whitespace-nowrap px-[5px] py-3 text-[12px] text-mute">{p.sector.replace("Consumer ", "Cons. ").replace("Communication Services","Comm. Services")}</td><td className="num px-[5px] py-3 text-right">{p.qty}</td><td className="num px-[5px] py-3 text-right">{money(p.avg)}</td><td className="num px-[5px] py-3 text-right">{money(p.last)}</td>
              <td className="px-[5px] py-3 text-right"><Delta v={p.dayChangePct} /></td>
              <td className="whitespace-nowrap px-[5px] py-3 text-right"><Pnl usd={p.pnl} dp={0} /><span className={`num ml-2 text-[12px] ${p.pnl >= 0 ? "up" : "down"}`}>{spct(p.pnlPct)}</span></td>
              <td className="num px-[5px] py-3 text-right">{pct(p.pctOfPortfolio, 1)}</td>
              <td className="px-[5px] py-3"><Hold p={p} /></td>
              <td className="num px-[5px] py-3 text-right down">{p.stop != null ? money(p.stop) : "–"}</td><td className="num px-[5px] py-3 text-right up">{p.target != null ? money(p.target) : "–"}</td>
              <td className="px-[5px] py-3 pr-5"><Spark data={p.spark} /></td>
            </tr>))}</tbody>
      </table></div>
      <ul className="divide-y divide-line lg:hidden">{rows.map((p) => (
        <li key={p.ticker}><div role="button" tabIndex={0} onClick={() => p.tradeId && open(p.tradeId)} onKeyDown={(e) => e.key === "Enter" && p.tradeId && open(p.tradeId)} className="rowh block cursor-pointer px-4 py-4" style={{ background: p.pnl >= 0 ? "var(--up-soft)" : "var(--down-soft)" }}>
          <div className="flex items-center gap-3"><Monogram t={p.ticker} /><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-[15px] font-semibold">{p.ticker}</span>{p.side === "SHORT" && <Chip tone="down">Short</Chip>}</div><div className="truncate text-[12px] text-mute">{p.sector}</div></div>
            <div className="text-right"><div className="text-[15px] font-medium"><Pnl usd={p.pnl} dp={0} /></div><div className={`num text-[12px] ${p.pnl >= 0 ? "up" : "down"}`}>{spct(p.pnlPct)}</div></div></div>
          <div className="mt-3.5 grid grid-cols-4 gap-x-2 gap-y-3"><F k="Last">{money(p.last)}</F><F k="Avg">{money(p.avg)}</F><F k="Day"><Delta v={p.dayChangePct} /></F><F k="Qty">{p.qty}</F>
            <F k="Stop" cls="down">{p.stop != null ? money(p.stop) : "–"}</F><F k="Target" cls="up">{p.target != null ? money(p.target) : "–"}</F><F k="% of book">{pct(p.pctOfPortfolio, 1)}</F></div>
          <div className="mt-3.5 flex items-center justify-between gap-3"><div><div className="mb-1 text-[11.5px] text-mute">Hold</div><Hold p={p} /></div><Spark data={p.spark} w={72} /></div>
        </div></li>))}</ul></div>
    </div>
  );
}
