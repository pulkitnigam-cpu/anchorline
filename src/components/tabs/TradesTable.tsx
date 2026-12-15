"use client";
import { useEffect, useState } from "react";
import { m } from "motion/react";
import { EASE } from "../motion";
import { useDrawer } from "../DrawerContext";
import { Chip, Monogram, Pnl } from "../ui";
import { dshort, money, spct } from "@/lib/fmt";
import type { TradeRow } from "@/lib/types";

export type SortKey = "openedAt" | "closedAt" | "ticker" | "sector" | "qty" | "entry" | "exit" | "pnl" | "pnlPct" | "daysHeld" | "tradeScore" | "source";
const REASON: Record<string, string> = { target: "Target", stop: "Stop", time: "Time", thesis: "Thesis", no_follow_through: "No follow-through", squeeze: "Squeeze", manual: "Manual" };

export function TradesTable({ rows, compact = false, sort, dir, onSort }: { rows: TradeRow[]; compact?: boolean; sort?: SortKey; dir?: "asc" | "desc"; onSort?: (k: SortKey) => void }) {
  const { open } = useDrawer(); const [settled, setSettled] = useState(false); useEffect(() => { const t = setTimeout(() => setSettled(true), 60); return () => clearTimeout(t); }, []);
  const Th = ({ k, children, right }: { k?: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={`th whitespace-nowrap px-2 py-3 font-medium first:pl-5 last:pr-5 ${right ? "text-right" : "text-left"}`} aria-sort={k && sort === k ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      {k && onSort ? <button onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-ink">{children}<span className="text-[9px]">{sort === k ? (dir === "asc" ? "▲" : "▼") : ""}</span></button> : children}
    </th>);
  return (
    <div className={compact ? "" : "card"}>
      <div className="tbl-wrap scroll-x hidden md:block">
      <table className="tbl w-full min-w-[640px] text-[13px]">
        <thead><tr>
          <Th k="openedAt">Opened</Th>{!compact && <Th k="closedAt">Closed</Th>}<Th k="ticker">Ticker</Th>{!compact && <Th k="sector">Sector</Th>}<Th k="qty" right>Qty</Th><Th k="entry" right>Entry</Th><Th k="exit" right>Exit</Th>
          <Th k="pnl" right>P&L</Th>{!compact && <Th k="daysHeld" right>Days</Th>}<Th>{compact ? "Result" : "Exit"}</Th>{!compact && <><Th>Trigger</Th><Th k="source">Source</Th><Th k="tradeScore" right>Score</Th></>}
        </tr></thead>
        <tbody>{rows.map((t, i) => (
          <m.tr key={t.id} initial={settled ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: EASE, delay: settled ? 0 : Math.min(i, 12) * 0.03 + 0.08 }} onClick={() => open(t.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && open(t.id)} className="rowh cursor-pointer">
            <td className="num whitespace-nowrap px-2.5 py-3 text-mute first:pl-5">{dshort(t.openedAt)}</td>
            {!compact && <td className="num whitespace-nowrap px-2.5 py-3 text-mute">{dshort(t.closedAt)}</td>}
            <td className="px-2.5 py-3"><span className="flex items-center gap-2.5"><Monogram t={t.ticker} /><span className="font-semibold">{t.ticker}</span>{t.side === "SHORT" && <span className="rounded bg-[var(--down-soft)] px-1.5 text-[10.5px] down">SHORT</span>}</span></td>
            {!compact && <td className="whitespace-nowrap px-2 py-3 text-[12.5px] text-mute">{t.sector}</td>}
            <td className="num px-2.5 py-3 text-right">{t.qty}</td><td className="num px-2.5 py-3 text-right">{money(t.entry)}</td><td className="num px-2.5 py-3 text-right">{t.exit != null ? money(t.exit) : <span className="text-faint">{t.last != null ? money(t.last) : "–"}</span>}</td>
            <td className="whitespace-nowrap px-2.5 py-3 text-right"><Pnl usd={t.pnl} dp={0} /><span className={`num ml-2 text-[12px] ${t.pnl >= 0 ? "up" : "down"}`}>{spct(t.pnlPct)}</span></td>
            {!compact && <td className="num px-2.5 py-3 text-right text-mute">{t.daysHeld}</td>}
            <td className="whitespace-nowrap px-2.5 py-3">{t.status === "OPEN" ? <Chip tone="blue">Open</Chip> : <span className="text-mute">{t.exitReason ? REASON[t.exitReason] : "Closed"}</span>}</td>
            {!compact && <><td className="max-w-[200px] truncate px-2.5 py-3 text-mute" title={t.headline}>{t.headline}</td><td className="whitespace-nowrap px-2.5 py-3 text-mute">{t.source}</td><td className="num px-2.5 py-3 text-right">{t.tradeScore}</td></>}
          </m.tr>))}</tbody>
      </table></div>
      <ul className="divide-y divide-line md:hidden">{rows.map((t, i) => (
        <m.li key={t.id} initial={settled ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, ease: EASE, delay: settled ? 0 : Math.min(i, 8) * 0.04 }}><button onClick={() => open(t.id)} className="rowh flex w-full items-start gap-3 px-4 py-3.5 text-left">
          <Monogram t={t.ticker} className="mt-0.5" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[14px] font-semibold">{t.ticker}</span>{t.side === "SHORT" && <Chip tone="down">Short</Chip>}{t.status === "OPEN" ? <Chip tone="blue">Open</Chip> : <span className="text-[12px] text-mute">{t.exitReason ? REASON[t.exitReason] : "Closed"}</span>}</span>
            <span className="num mt-1 flex flex-wrap gap-x-3 text-[12px] text-mute"><span>{dshort(t.openedAt)}{t.closedAt ? ` to ${dshort(t.closedAt)}` : ""}</span><span>{money(t.entry)} to {t.exit != null ? money(t.exit) : t.last != null ? money(t.last) : "–"}</span><span>{t.qty} sh</span></span>
            {!compact && <><span className="mt-1 line-clamp-2 block text-[12.5px] text-mute">{t.headline}</span><span className="num mt-1 flex flex-wrap gap-x-3 text-[11.5px] text-faint"><span>{t.sector}</span><span>{t.source}</span><span>{t.daysHeld}d</span><span>score {t.tradeScore}</span></span></>}
          </span>
          <span className="shrink-0 text-right"><span className="block text-[14px] font-medium"><Pnl usd={t.pnl} dp={0} /></span><span className={`num mt-0.5 block text-[12px] ${t.pnl >= 0 ? "up" : "down"}`}>{spct(t.pnlPct)}</span></span>
        </button></m.li>))}</ul>
    </div>
  );
}
