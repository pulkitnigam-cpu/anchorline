"use client";
import { useState } from "react";
import Link from "next/link";
import { usePoll } from "@/lib/hooks";
import { CandleChart } from "./charts/CandleChart";
import { Item, Stagger } from "./motion";
import { Bar, Chip, DirChip, ErrorNote, Monogram, Pnl, Seg, Skeleton } from "./ui";
import { ago, dtime, money, pct, spct, titleCase } from "@/lib/fmt";
import type { ChartData, RubricsView, TradeDetail as TD } from "@/lib/types";

const REASON: Record<string, string> = { target: "target hit", stop: "stop hit", time: "time exit", thesis: "thesis broken", no_follow_through: "no follow-through", squeeze: "squeeze exit", manual: "manual exit" };
const ROW = "border-t border-line py-6";
const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-3 text-[12px] font-medium text-mute">{children}</h3>;

function ScoreRow({ label, value, parts, passMark }: { label: string; value: number; parts?: Record<string, number>; passMark?: number }) {
  const [o, setO] = useState(false); const ok = passMark == null || value >= passMark;
  return (
    <div>
      <button className="group flex w-full items-center gap-3 py-1.5 text-left" onClick={() => parts && setO(!o)} aria-expanded={o} disabled={!parts}>
        <span className="w-14 text-[12.5px]">{label}</span><div className="flex-1"><Bar value={value} pass={passMark} color={ok ? "var(--up)" : "var(--down)"} /></div>
        <span className="num w-8 text-right text-[13px] font-medium">{Math.round(value)}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" className={`text-faint transition-transform ${o ? "rotate-90" : ""} ${parts ? "" : "opacity-0"}`} fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 1l4 4-4 4" /></svg>
      </button>
      {o && parts && <div className="fade-in mb-2 ml-14 space-y-1.5 border-l border-line pl-4 pr-6">{Object.entries(parts).map(([k, v]) => <div key={k} className="flex items-center gap-3 text-[12px]"><span className="w-32 text-mute">{titleCase(k)}</span><div className="flex-1"><Bar value={v} color="var(--faint)" /></div><span className="num w-8 text-right">{Math.round(v)}</span></div>)}</div>}
    </div>
  );
}

export function TradeDetail({ id, page = false }: { id: number; page?: boolean }) {
  const { data: t, error, reload, loading } = usePoll<TD>(`/api/trades/${id}`, 60000);
  const { data: rub } = usePoll<RubricsView>("/api/rubrics");
  const [tf, setTf] = useState<ChartData["tf"]>("1M");
  const { data: chart } = usePoll<ChartData>(t ? `/api/chart?symbol=${t.ticker}&tf=${tf}&tradeId=${t.id}` : null, 60000);
  if (loading && !t) return <div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div>;
  if (!t) return error ? <ErrorNote what="this trade" onRetry={reload} /> : <div className="py-16 text-center text-[13px] text-mute">Trade not found.</div>;
  const g = ((rub?.rubrics as { gates?: Record<string, number> } | undefined)?.gates) ?? {};
  const status = t.status === "OPEN" ? `Open, day ${t.dayOfHold} of 3` : `Closed, ${t.exitReason ? REASON[t.exitReason] : "exited"}`;
  const buy = t.side === "LONG" ? "BUY" : "SHORT"; const sell = t.side === "LONG" ? "SELL" : "COVER";
  return (
    <Stagger as="div" className="text-[13px]" gap={0.06} delay={0.12}>
      <Item as="div" className="pb-6">
        <div className="flex items-start justify-between gap-6">
          <div className="flex gap-3.5"><Monogram t={t.ticker} className="!h-11 !w-11 !rounded-xl !text-[13px]" /><div>
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-[26px] font-semibold leading-none tracking-[-0.02em]">{t.ticker}</h2><Chip tone={t.side === "LONG" ? "up" : "down"}>{t.side === "LONG" ? "Long" : "Short"}</Chip><Chip tone={t.status === "OPEN" ? "blue" : "neutral"}>{status}</Chip></div>
            <p className="mt-1.5 text-mute">{t.name} · {t.sector}</p>
            <p className="num mt-3 text-mute">{buy} {t.qty} @ {money(t.entry)} → {t.exit != null ? `${sell} @ ${money(t.exit)}` : `last ${money(t.last)}`} · {t.daysHeld} day{t.daysHeld === 1 ? "" : "s"}</p>
          </div></div>
          <div className="text-right"><Pnl usd={t.pnl} dp={2} className="text-[26px] font-medium leading-none" /><div className={`pill mt-2 ${t.pnl >= 0 ? "up" : "down"} num !text-[12.5px]`}>{spct(t.pnlPct)}</div></div>
        </div>
      </Item>

      <Item as="section" className={ROW}><H>{t.status === "OPEN" ? "Why we bought" : "Why we traded"}{t.side === "SHORT" ? " (short)" : ""}</H><p className="max-w-[60ch] text-[14px] leading-[1.65]">{t.why}</p></Item>

      <Item as="section" className={ROW}>
        <H>The news behind it</H>
        <a href={t.news.url} target="_blank" rel="noreferrer" className="link text-[14px] font-medium leading-snug">{t.news.headline}</a>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-mute"><span>{t.news.source}</span><Chip>Trust {t.news.trust.toFixed(2)}</Chip><span>{dtime(t.news.publishedAt)}</span>{t.news.scope && <Chip>{titleCase(t.news.scope.toLowerCase())}</Chip>}<DirChip d={t.news.direction} /></div>
        <p className="mt-3 max-w-[60ch] leading-relaxed text-mute">{t.news.summary}</p>
        {t.news.corroboration?.map((c) => <a key={c.url} href={c.url} target="_blank" rel="noreferrer" className="link mt-2 block text-[12px]">Also reported by {c.source}</a>)}
      </Item>

      <Item as="section" className={ROW}>
        <H>Score card</H>
        <ScoreRow label="Event" value={t.scores.event} parts={t.scores.eventParts} passMark={g.event_min} />
        <ScoreRow label="Sector" value={t.scores.sector} parts={t.scores.sectorParts} passMark={g.sector_min} />
        <ScoreRow label="Stock" value={t.scores.stock} parts={t.scores.stockParts} passMark={g.stock_min} />
        <ScoreRow label="Trade" value={t.scores.trade} passMark={g.trade_entry_default} />
        <p className="mt-3 text-[12px] text-faint">The tick on each bar is the pass mark. <Link href="/rubrics" className="link">Check this trade against the rubric</Link></p>
      </Item>

      <Item as="section" className={ROW}>
        <H>Sector context</H>
        <div className="space-y-2">{[[t.sectorContext.etf, t.sectorContext.etfReturnPct], ["SPY", t.sectorContext.spyReturnPct]].map(([k, v]) => <div key={k as string} className="flex items-center gap-3"><span className="w-12 text-[12.5px]">{k}</span><div className="flex-1"><Bar value={Math.abs(v as number)} max={3} color={(v as number) >= 0 ? "var(--up)" : "var(--down)"} /></div><span className={`num w-14 text-right ${(v as number) >= 0 ? "up" : "down"}`}>{spct(v as number)}</span></div>)}</div>
        <p className="mt-3 text-mute">{t.sectorContext.note}</p>
      </Item>

      <Item as="section" className={ROW}>
        <div className="mb-3 flex items-center justify-between"><H>{t.ticker} price</H><Seg value={tf} onChange={setTf} options={[{ v: "1D", label: "1D" }, { v: "5D", label: "5D" }, { v: "1M", label: "1M" }]} /></div>
        <CandleChart data={chart} height={page ? 360 : 280} />
        <p className="mt-2 text-[12px] text-faint">Dashed lines: entry, stop, target.</p>
      </Item>

      <Item as="section" className={ROW}>
        <H>Plan and risk checks</H>
        <dl className="num grid grid-cols-2 gap-px overflow-hidden rounded-[var(--r-tile)] bg-line shadow-[0_0_0_1px_var(--line)] sm:grid-cols-4">
          {[["Size", `${t.plan.qty} sh · ${money(t.plan.sizeUsd, 0)}`], ["Of portfolio", pct(t.plan.sizePct, 1)], ["Entry", money(t.plan.entry)], ["Stop", money(t.plan.stop)], ["Target", money(t.plan.target)], ["Reward : risk", t.plan.rewardRisk.toFixed(1)], ["Risk if stopped", money(t.plan.riskUsd, 0)], ["Last exit day", t.plan.lastExitDay]].map(([k, v]) => <div key={k} className="bg-surface px-3.5 py-3"><dt className="text-[11.5px] text-mute">{k}</dt><dd className="mt-1 text-[13.5px] font-medium">{v}</dd></div>)}
        </dl>
        <ul className="mt-5 space-y-2">{t.checks.map((c) => <li key={c.id} className="flex items-start gap-2.5"><svg width="14" height="14" viewBox="0 0 14 14" className={`mt-[2px] shrink-0 ${c.passed ? "text-up" : "text-down"}`} fill="none" stroke="currentColor" strokeWidth="1.6"><path d={c.passed ? "M2.5 7.5l3 3 6-6.5" : "M3 3l8 8M11 3l-8 8"} /></svg><span><span>{c.label}</span><span className="ml-2 text-mute">{c.detail}</span></span></li>)}</ul>
      </Item>

      <Item as="section" className={ROW}>
        <H>Timeline</H>
        <ol className="relative ml-1.5 border-l border-line">{t.timeline.map((s, i) => <li key={i} className="relative pb-4 pl-5 last:pb-0"><span className="absolute -left-[4px] top-[6px] h-[7px] w-[7px] rounded-full bg-faint" /><div className="flex flex-wrap items-baseline gap-x-3"><span className="font-medium">{s.step}</span><span className="num text-[12px] text-mute">{dtime(s.at)}</span><span className="text-[12px] text-faint">{s.agent === "news" ? "source" : s.agent}</span></div>{s.note && <div className="text-[12px] text-mute">{s.note}</div>}</li>)}</ol>
      </Item>

      <Item as="section" className={ROW}>
        <H>Outcome and learning</H>
        {t.status === "OPEN" ? <p className="text-mute">Still open. The outcome and any change to source trust appear here once it closes.</p> : (
          <div className="space-y-2"><p>{t.exitReason ? titleCase(REASON[t.exitReason]) : "Exited"}. Final result <Pnl usd={t.pnl} dp={2} /> ({spct(t.pnlPct)}).</p>{t.learning && <p className="text-mute">{t.learning.note}</p>}</div>)}
        <p className="mt-4 text-[12px] text-faint">Alpaca paper orders: <span className="font-mono">{t.alpacaOrderIds.join(", ")}</span></p>
      </Item>
    </Stagger>
  );
}
