"use client";
import { useEffect, useMemo, useState } from "react";
import { usePoll } from "@/lib/hooks";
import { Empty, ErrorNote, Seg, Skeleton, Chip } from "../ui";
import { TradesTable, type SortKey } from "./TradesTable";
import { dtime, money } from "@/lib/fmt";
import type { OrderRow, SkippedRow, TradeRow, View } from "@/lib/types";

const SECT = ["Technology", "Financials", "Health Care", "Energy", "Consumer Discretionary", "Consumer Staples", "Industrials", "Materials", "Utilities", "Real Estate", "Communication Services"];
const GATE: Record<string, string> = { event: "Event gate", sector: "Sector gate", stock: "Stock gate", risk: "Risk Officer" };
const Sel = ({ v, set, ph, opts }: { v: string; set: (s: string) => void; ph: string; opts: [string, string][] }) => <select value={v} onChange={(e) => set(e.target.value)} aria-label={ph} className="h-8 rounded-md border border-line bg-surface px-2 text-[12.5px] text-ink"><option value="">{ph}</option>{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;

function csv(rows: TradeRow[]) {
  const h = ["id", "opened", "closed", "ticker", "side", "sector", "qty", "entry", "exit", "pnl_usd", "pnl_pct", "days_held", "exit_reason", "headline", "source", "trade_score"];
  const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((t) => [t.id, t.openedAt, t.closedAt, t.ticker, t.side, t.sector, t.qty, t.entry, t.exit, t.pnl, t.pnlPct, t.daysHeld, t.exitReason, t.headline, t.source, t.tradeScore].map(esc).join(","));
  const url = URL.createObjectURL(new Blob([[h.join(","), ...body].join("\n")], { type: "text/csv" }));
  const a = document.createElement("a"); a.href = url; a.download = "anchorline-trades.csv"; a.click(); URL.revokeObjectURL(url);
}

export function History({ view }: { view: View }) {
  const [sub, setSub] = useState<"trades" | "orders" | "skipped">("trades");
  const [f, setF] = useState({ q: "", sector: "", source: "", result: "", status: "", from: "", to: "" }); const [dq, setDq] = useState("");
  const [sort, setSort] = useState<SortKey>("openedAt"); const [dir, setDir] = useState<"asc" | "desc">("desc");
  useEffect(() => { const t = setTimeout(() => setDq(f.q), 200); return () => clearTimeout(t); }, [f.q]);
  const qs = useMemo(() => { const p = new URLSearchParams({ sort, dir, role: view }); Object.entries({ ...f, q: dq }).forEach(([k, v]) => v && p.set(k, v)); return p.toString(); }, [f, dq, sort, dir, view]);
  const { data: rows, error, reload } = usePoll<TradeRow[]>(sub === "trades" ? `/api/trades?${qs}` : null, 30000);
  const { data: orders } = usePoll<OrderRow[]>(sub === "orders" ? "/api/orders" : null, 30000);
  const { data: skipped } = usePoll<SkippedRow[]>(sub === "skipped" ? "/api/skipped" : null, 30000);
  const { data: all } = usePoll<TradeRow[]>(`/api/trades?role=${view}`); const sources = useMemo(() => [...new Set((all ?? []).map((t) => t.source))], [all]);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const onSort = (k: SortKey) => { if (k === sort) setDir(dir === "asc" ? "desc" : "asc"); else { setSort(k); setDir("desc"); } };
  const subs = view === "karthik" ? [{ v: "trades" as const, label: "Trades" }, { v: "orders" as const, label: "Orders & fills" }, { v: "skipped" as const, label: "Skipped ideas" }] : [{ v: "trades" as const, label: "Trades" }, { v: "skipped" as const, label: "Skipped ideas" }];
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><Seg value={sub} onChange={setSub} options={subs} />
        {sub === "trades" && <button onClick={() => rows && csv(rows)} className="h-8 rounded-md border border-line px-3 text-[12.5px] hover:bg-wash" disabled={!rows?.length}>Export CSV</button>}</div>
      {sub === "trades" && <>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <input value={f.q} onChange={(e) => set("q")(e.target.value)} placeholder="Search ticker, headline" aria-label="Search" className="h-8 w-[200px] rounded-md border border-line bg-surface px-2.5 text-[12.5px] outline-none placeholder:text-faint focus:border-[var(--focus)]" />
          <Sel v={f.sector} set={set("sector")} ph="All sectors" opts={SECT.map((s) => [s, s])} /><Sel v={f.source} set={set("source")} ph="All sources" opts={sources.map((s) => [s, s])} />
          <Sel v={f.result} set={set("result")} ph="Win or loss" opts={[["win", "Wins"], ["loss", "Losses"]]} /><Sel v={f.status} set={set("status")} ph="Open or closed" opts={[["open", "Open"], ["closed", "Closed"]]} />
          <input type="date" value={f.from} onChange={(e) => set("from")(e.target.value)} aria-label="From date" className="num h-8 rounded-md border border-line bg-surface px-2 text-[12.5px]" /><span className="text-faint">–</span>
          <input type="date" value={f.to} onChange={(e) => set("to")(e.target.value)} aria-label="To date" className="num h-8 rounded-md border border-line bg-surface px-2 text-[12.5px]" />
          {Object.entries(f).some(([, v]) => v) && <button className="text-[12px] text-mute hover:text-ink" onClick={() => setF({ q: "", sector: "", source: "", result: "", status: "", from: "", to: "" })}>Clear</button>}
        </div>
        {!rows ? (error ? <ErrorNote what="trades" onRetry={reload} /> : <Skeleton className="h-64 w-full" />) : rows.length === 0 ? (Object.values(f).some((v) => v) ? <Empty title="No trades match these filters" hint="Clear a filter to see more." /> : <Empty title="No trades yet" hint="Every trade the pilot makes is listed here with its reason and news link." />) : <TradesTable rows={rows} sort={sort} dir={dir} onSort={onSort} />}
        {rows && rows.length > 0 && <p className="mt-4 text-[12px] text-faint">{rows.length} trade{rows.length === 1 ? "" : "s"}. Click a row to see why it was made.</p>}
      </>}
      {sub === "orders" && (!orders ? <Skeleton className="h-64 w-full" /> : <div className="scroll-x -mx-3"><table className="w-full min-w-[760px] text-[13px]"><thead><tr className="border-b border-line">{["Submitted", "Symbol", "Side", "Type", "Qty", "Filled", "Avg price", "Status", "Order ID"].map((h, i) => <th key={h} className={`th px-3 py-2.5 font-medium ${i >= 4 && i <= 6 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{orders.map((o) => <tr key={o.id} className="rowh border-b border-line/70"><td className="num whitespace-nowrap px-3 py-2 text-mute">{dtime(o.submittedAt)}</td><td className="px-3 py-2 font-medium">{o.symbol}</td><td className={`px-3 py-2 ${o.side === "buy" ? "up" : "down"}`}>{o.side}</td><td className="px-3 py-2 text-mute">{o.type}</td><td className="num px-3 py-2 text-right">{o.qty}</td><td className="num px-3 py-2 text-right">{o.filledQty}</td><td className="num px-3 py-2 text-right">{o.avgPrice != null ? money(o.avgPrice) : "–"}</td><td className="px-3 py-2"><Chip tone={o.status === "filled" ? "up" : "neutral"}>{o.status}</Chip></td><td className="px-3 py-2 font-mono text-[11px] text-faint">{o.id}</td></tr>)}</tbody></table></div>)}
      {sub === "skipped" && (!skipped ? <Skeleton className="h-64 w-full" /> : skipped.length === 0 ? <Empty title="Nothing skipped yet" hint="Ideas that are analysed but not traded appear here with the reason." /> :
        <div><p className="mb-4 max-w-[60ch] text-[13px] text-mute">News we analysed and chose not to trade. Fewer, better trades is the aim.</p><ul className="divide-y divide-line border-y border-line">{skipped.map((s) => <li key={s.id} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[1fr_200px_44px] sm:items-baseline"><a href={s.url} target="_blank" rel="noreferrer" className="link text-[13px]">{s.headline}</a><span className="text-[12.5px] text-mute"><span className="text-ink">{GATE[s.gate] ?? s.gate}:</span> {s.reason}</span><span className="num text-right text-[12px] text-faint">{s.eventScore ?? "–"}</span></li>)}</ul></div>)}
    </div>
  );
}
