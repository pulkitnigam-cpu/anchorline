"use client";
import { usePoll } from "@/lib/hooks";
import { useDrawer } from "../DrawerContext";
import { Delta, Empty, ErrorNote, Pnl, Skeleton, Spark } from "../ui";
import { money, pct, spct } from "@/lib/fmt";
import type { DashboardData, View } from "@/lib/types";

export function Positions({ view }: { view: View }) {
  const { data: d, error } = usePoll<DashboardData>(`/api/dashboard?view=${view}`, 20000); const { open } = useDrawer();
  if (!d) return error ? <ErrorNote what="positions" /> : <Skeleton className="h-64 w-full" />;
  const rows = d.positions;
  if (!rows.length) return <Empty title="No open positions" hint="New positions appear here the moment the Executor fills an order." />;
  const total = rows.reduce((s, p) => s + p.pnl, 0);
  return (
    <div>
      <div className="mb-6 flex items-baseline gap-8"><div><span className="num text-[28px] font-light tracking-tight">{rows.length}</span><span className="ml-2 text-[13px] text-mute">open positions</span></div><div className="text-[13px] text-mute">Unrealised <Pnl usd={total} dp={0} className="ml-1 text-[15px]" /></div></div>
      <div className="scroll-x -mx-3"><table className="w-full min-w-[900px] border-collapse text-[13px]">
        <thead><tr className="border-b border-line">{["Ticker", "Sector", "Qty", "Avg", "Last", "Day", "P&L", "% of book", "Hold", "Stop", "Target", ""].map((h, i) => <th key={i} className={`th px-2.5 py-2.5 font-medium ${i >= 2 && i !== 8 && i !== 11 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((p) => { const left = p.maxDays - p.dayOfHold;
          return (
            <tr key={p.ticker} tabIndex={0} onClick={() => p.tradeId && open(p.tradeId)} onKeyDown={(e) => e.key === "Enter" && p.tradeId && open(p.tradeId)} className="rowh cursor-pointer border-b border-line/70 last:border-0" style={{ background: p.pnl >= 0 ? "var(--up-soft)" : "var(--down-soft)" }}>
              <td className="px-2.5 py-3"><span className="font-medium">{p.ticker}</span>{p.side === "SHORT" && <span className="ml-1.5 text-[10.5px] text-down">SHORT</span>}</td>
              <td className="whitespace-nowrap px-2.5 py-3 text-[12px] text-mute">{p.sector.replace("Consumer ", "Cons. ").replace("Communication Services","Comm. Services")}</td><td className="num px-2.5 py-3 text-right">{p.qty}</td><td className="num px-2.5 py-3 text-right">{money(p.avg)}</td><td className="num px-2.5 py-3 text-right">{money(p.last)}</td>
              <td className="px-2.5 py-3 text-right"><Delta v={p.dayChangePct} /></td>
              <td className="whitespace-nowrap px-2.5 py-3 text-right"><Pnl usd={p.pnl} dp={0} /><span className={`num ml-2 text-[12px] ${p.pnl >= 0 ? "up" : "down"}`}>{spct(p.pnlPct)}</span></td>
              <td className="num px-2.5 py-3 text-right">{pct(p.pctOfPortfolio, 1)}</td>
              <td className="px-2.5 py-3"><div className="flex items-center gap-2"><span className="flex gap-[3px]">{Array.from({ length: p.maxDays }).map((_, i) => <span key={i} className={`h-[5px] w-4 rounded-full ${i < p.dayOfHold ? "bg-ink" : "bg-line"}`} />)}</span><span className="num whitespace-nowrap text-[11.5px] text-mute">{left === 0 ? "exits today" : `${left}d left`}</span></div></td>
              <td className="num px-2.5 py-3 text-right text-down">{p.stop != null ? money(p.stop) : "–"}</td><td className="num px-2.5 py-3 text-right text-up">{p.target != null ? money(p.target) : "–"}</td>
              <td className="px-2.5 py-3"><Spark data={p.spark} /></td>
            </tr>); })}</tbody>
      </table></div>
    </div>
  );
}
