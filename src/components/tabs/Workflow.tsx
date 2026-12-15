"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePoll } from "@/lib/hooks";
import { Chip, Seg, Skeleton } from "../ui";
import { ago, dtime, mmss } from "@/lib/fmt";
import type { AgentEvent, AgentName, AgentStat, SkippedRow, TradeDetail, TradeRow, WorkflowData } from "@/lib/types";

type NodeId = AgentName | "alpaca";
const NW = 118, NH = 58;
const POS: Record<NodeId, { x: number; y: number; name: string }> = {
  ingest: { x: 200, y: 150, name: "Ingest" }, analyst: { x: 355, y: 150, name: "News Analyst" }, sector: { x: 510, y: 150, name: "Sector Strategist" },
  stock: { x: 665, y: 150, name: "Stock Selector" }, risk: { x: 820, y: 150, name: "Risk Officer" }, executor: { x: 975, y: 150, name: "Executor" }, alpaca: { x: 1118, y: 150, name: "Alpaca" },
  manager: { x: 975, y: 290, name: "Position Manager" }, learner: { x: 765, y: 290, name: "Learner" }, reporter: { x: 555, y: 290, name: "Reporter" }, mail: { x: 345, y: 290, name: "Mail Agent" },
};
const R = (id: NodeId) => (id === "alpaca" ? 40 : NW / 2);
const EDGES: { from: NodeId; to: NodeId; d: string }[] = [
  { from: "ingest", to: "analyst", d: "M254,150 H301" }, { from: "analyst", to: "sector", d: "M409,150 H456" }, { from: "sector", to: "stock", d: "M564,150 H611" },
  { from: "stock", to: "risk", d: "M719,150 H766" }, { from: "risk", to: "executor", d: "M874,150 H921" }, { from: "executor", to: "alpaca", d: "M1029,150 H1078" },
  { from: "executor", to: "manager", d: "M1003,179 V261" }, { from: "manager", to: "learner", d: "M921,290 H819" }, { from: "learner", to: "reporter", d: "M711,290 H609" }, { from: "reporter", to: "mail", d: "M501,290 H399" },
];
const SOURCES = ["SEC EDGAR", "Macro releases", "Company IR", "Alpaca news", "News RSS"];
const SRC_Y = [50, 100, 150, 200, 250];
const INFO: Record<AgentName, { does: string; ins: string; outs: string }> = {
  ingest: { does: "Collects news from SEC filings, official releases, company pages, Alpaca and RSS feeds, and removes duplicates.", ins: "Raw feeds", outs: "New news items" },
  analyst: { does: "Reads each item, decides what happened, how big it is, and whether it is good or bad news. Gives it an Event Score.", ins: "News items", outs: "Scored events" },
  sector: { does: "Checks whether the sector is actually moving the way the news says, or if the move is already priced in.", ins: "Scored events", outs: "Sector checks" },
  stock: { does: "Chooses the single best company in the sector and writes the plain-language reason.", ins: "Sector checks", outs: "Stock picks" },
  risk: { does: "Checks every hard limit: position cap, cash buffer, sector cap, daily loss. Can veto any trade.", ins: "Stock picks", outs: "Approved or blocked orders" },
  executor: { does: "Places the bracket order on the Alpaca paper account with the entry, stop and target.", ins: "Approved orders", outs: "Fills" },
  manager: { does: "Watches open positions, moves stops, and closes trades on the day-3 rule.", ins: "Open positions", outs: "Exits" },
  learner: { does: "After a trade closes, adjusts how much each news source is trusted.", ins: "Closed trades", outs: "Source trust" },
  reporter: { does: "Writes the plain-language daily report.", ins: "Trades and results", outs: "Report" },
  mail: { does: "Reads instructions from Karthik's email and sends reports. Only accepts allow-listed senders.", ins: "Inbox", outs: "Replies, config changes" },
};
const GATE_NODE: Record<string, NodeId> = { event: "analyst", sector: "sector", stock: "stock", risk: "risk" };
const BLUE = "#387ed1";
type Vis = "idle" | "running" | "done" | "bad" | "past" | "replay";
/** Straight-line edge ("M x,y H x2" / "M x,y V y2") -> start point and delta, so dots can travel with CSS transforms. */
function seg(path: string) { const m = /M(-?[\d.]+),(-?[\d.]+)\s*([HV])(-?[\d.]+)/.exec(path); if (!m) return { x: 0, y: 0, dx: 0, dy: 0 }; const x = +m[1], y = +m[2], t = +m[4]; return m[3] === "H" ? { x, y, dx: t - x, dy: 0 } : { x, y, dx: 0, dy: t - y }; }
interface Dot { key: string; path: string; label?: string; kind: "go" | "bad" }

export function Workflow() {
  const { data: wf } = usePoll<WorkflowData>("/api/workflow");
  const [events, setEvents] = useState<AgentEvent[]>([]); const [stats, setStats] = useState<AgentStat[]>([]); const statsAt = useRef(Date.now());
  const [dots, setDots] = useState<Dot[]>([]); const [now, setNow] = useState(() => Date.now()); const [sel, setSel] = useState<AgentName | null>(null); const [live, setLive] = useState(true);
  const lastId = useRef(0); const first = useRef(true); const seen = useRef(new Set<number>());
  const [mode, setMode] = useState<"live" | "replay" | "blocked">("live");
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, []);

  const spawn = useCallback((from: NodeId, to: NodeId, label?: string, kind: Dot["kind"] = "go") => {
    const e = EDGES.find((x) => x.from === from && x.to === to); if (!e) return; const key = `${Date.now()}-${Math.random()}`;
    setDots((d) => [...d, { key, path: e.d, label, kind }]); setTimeout(() => setDots((d) => d.filter((x) => x.key !== key)), 1700);
  }, []);
  const ingestBatch = useCallback((evs: AgentEvent[], isFirst: boolean) => {
    const fresh = evs.filter((e) => !seen.current.has(e.id)); fresh.forEach((e) => seen.current.add(e.id));
    if (fresh.length) setEvents((p) => [...p, ...fresh].slice(-300));
    if (!isFirst) fresh.forEach((e, i) => setTimeout(() => {
      if (e.status === "done" && e.handoff) spawn(e.agent, e.handoff.to, e.handoff.label);
      else if (e.status === "done" && e.agent === "executor") spawn("executor", "alpaca", "order");
      else if (e.status === "done" && e.agent === "manager") spawn("executor", "manager", "positions");
    }, i * 250));
  }, [spawn]);
  useEffect(() => {
    let stop = false; let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) { try { const r = await fetch(`/api/agent-events?since=${lastId.current}`, { cache: "no-store" }); const j = (await r.json()) as { events: AgentEvent[]; stats: AgentStat[]; lastId: number }; lastId.current = Math.max(lastId.current, j.lastId); statsAt.current = Date.now(); setStats(j.stats); ingestBatch(j.events, first.current); first.current = false; setLive(true); } catch { setLive(false); } }
      t = setTimeout(tick, 2500);
    };
    tick(); return () => { stop = true; clearTimeout(t); };
  }, [ingestBatch]);

  // replay & blocked modes
  const { data: trades } = usePoll<TradeRow[]>(mode === "replay" ? "/api/trades?sort=openedAt&dir=desc" : null);
  const { data: skipped } = usePoll<SkippedRow[]>(mode === "blocked" ? "/api/skipped" : null);
  const [tradeId, setTradeId] = useState<number | null>(null); const [detail, setDetail] = useState<TradeDetail | null>(null); const [step, setStep] = useState(-1); const [playing, setPlaying] = useState(false);
  const [skipId, setSkipId] = useState<number | null>(null);
  useEffect(() => { if (!tradeId) { setDetail(null); return; } fetch(`/api/trades/${tradeId}`).then((r) => r.json()).then((d: TradeDetail) => { setDetail(d); setStep(-1); setPlaying(true); }); }, [tradeId]);
  const steps = useMemo(() => (detail?.timeline ?? []).map((s) => ({ ...s, node: (s.agent === "news" ? "ingest" : s.agent) as NodeId })), [detail]);
  useEffect(() => { if (!playing || !steps.length) return; if (step >= steps.length - 1) { setPlaying(false); return; } const t = setTimeout(() => setStep((s) => s + 1), 1300); return () => clearTimeout(t); }, [playing, step, steps.length]);
  useEffect(() => { if (mode !== "replay" || step < 1) return; const a = steps[step - 1]?.node, b = steps[step]?.node; if (a && b && a !== b) spawn(a, b, steps[step].step); }, [step, mode, steps, spawn]);
  const blockedRow = skipped?.find((s) => s.id === skipId) ?? null;

  const latest = useMemo(() => { const m = new Map<AgentName, AgentEvent>(); events.forEach((e) => m.set(e.agent, e)); return m; }, [events]);
  const vis = (id: AgentName): Vis => {
    if (mode === "replay" && detail) { const idx = steps.findIndex((s) => s.node === id); if (step < 0 || idx < 0) return "idle"; const cur = steps[step]?.node; return cur === id ? "replay" : steps.slice(0, step).some((s) => s.node === id) ? "past" : "idle"; }
    if (mode === "blocked" && blockedRow) { const g = GATE_NODE[blockedRow.gate]; const order: NodeId[] = ["ingest", "analyst", "sector", "stock", "risk"]; const gi = order.indexOf(g); const ii = order.indexOf(id); return id === g ? "bad" : ii >= 0 && ii < gi ? "past" : "idle"; }
    const e = latest.get(id); if (!e) return "idle"; const since = now - new Date(e.endedAt ?? e.startedAt).getTime();
    if (e.status === "running") return since < 60000 ? "running" : "idle"; if (e.status === "done") return since < 3200 ? "done" : "idle"; if (e.status === "failed" || e.status === "blocked") return since < 14000 ? "bad" : "idle"; return "idle";
  };
  const stat = (id: AgentName) => stats.find((s) => s.agent === id);
  const next = (id: AgentName) => { const s = stat(id); return s?.nextRunInSec == null ? null : s.nextRunInSec - (now - statsAt.current) / 1000; };
  const caption = mode === "replay" && detail ? (step < 0 ? "Ready to replay" : `${steps[step].step} · ${dtime(steps[step].at)}${steps[step].note ? " · " + steps[step].note : ""}`) : mode === "blocked" && blockedRow ? `${blockedRow.headline} was stopped at ${blockedRow.gate === "risk" ? "the Risk Officer" : "the " + blockedRow.gate + " gate"}: ${blockedRow.reason}` : null;
  const selEvents = sel ? events.filter((e) => e.agent === sel && e.summary).slice(-20).reverse() : [];

  if (!wf && !events.length) return <Skeleton className="h-96 w-full" />;
  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-[28px] font-semibold tracking-tight">Workflow</h1><p className="mt-1.5 max-w-[60ch] text-[13px] text-mute">Ten agents hand work to each other. This diagram moves only when a real event arrives.</p></div>
        <div className="flex items-center gap-4"><span className="flex items-center gap-1.5 text-[12px] text-mute"><span className={`h-[6px] w-[6px] rounded-full ${live ? "bg-up breathe" : "bg-down"}`} />{live ? "Live, updating every 2.5 s" : "Reconnecting"}</span>
          <Seg value={mode} onChange={(m) => { setMode(m); setStep(-1); setPlaying(false); }} options={[{ v: "live", label: "Live" }, { v: "replay", label: "Replay a trade" }, { v: "blocked", label: "Why was this blocked?" }]} /></div>
      </header>

      {mode !== "live" && <div className="fade-in flex flex-wrap items-center gap-3 text-[13px]">
        {mode === "replay" && <><select aria-label="Trade to replay" value={tradeId ?? ""} onChange={(e) => setTradeId(e.target.value ? Number(e.target.value) : null)} className="h-8 rounded-md border border-line bg-surface px-2 text-[12.5px]"><option value="">Choose a trade</option>{(trades ?? []).map((t) => <option key={t.id} value={t.id}>{t.ticker} {t.side === "SHORT" ? "short " : ""}· {t.headline.slice(0, 52)}</option>)}</select>
          {detail && <><button className="h-8 rounded-md border border-line px-3 text-[12.5px] hover:bg-wash" onClick={() => { if (step >= steps.length - 1) setStep(-1); setPlaying(!playing); }}>{playing ? "Pause" : step >= steps.length - 1 ? "Replay" : "Play"}</button><button className="h-8 rounded-md border border-line px-3 text-[12.5px] hover:bg-wash" onClick={() => { setPlaying(false); setStep((s) => Math.min(steps.length - 1, s + 1)); }}>Next step</button></>}</>}
        {mode === "blocked" && <select aria-label="Skipped idea" value={skipId ?? ""} onChange={(e) => setSkipId(e.target.value ? Number(e.target.value) : null)} className="h-8 max-w-full rounded-md border border-line bg-surface px-2 text-[12.5px]"><option value="">Choose a skipped idea</option>{(skipped ?? []).map((s) => <option key={s.id} value={s.id}>{s.headline.slice(0, 70)}</option>)}</select>}
        {caption && <span className="text-mute">{caption}</span>}
      </div>}

      <div className="space-y-10">
        <div className="scroll-x rounded-xl border border-line bg-surface">
          <svg viewBox="0 0 1180 350" className="block min-w-[760px] w-full" role="img" aria-label="Agent pipeline">
            <defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5" /></filter>
              <marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" fill="var(--faint)" /></marker></defs>
            {SOURCES.map((s, i) => <g key={s}><text x={20} y={SRC_Y[i] + 4} fontSize={12} fill="var(--mute)">{s}</text><path d={`M104,${SRC_Y[i]} C128,${SRC_Y[i]} 122,150 146,150`} stroke="var(--line)" fill="none" strokeWidth={1.2} /></g>)}
            {EDGES.map((e) => <path key={e.d} d={e.d} stroke="var(--faint)" strokeOpacity={0.7} strokeWidth={1.3} fill="none" markerEnd="url(#arr)" />)}
            {(Object.keys(POS) as NodeId[]).map((id) => {
              const p = POS[id]; if (id === "alpaca") return <g key={id}><rect x={p.x - 40} y={p.y - 27} width={80} height={54} rx={10} fill="var(--navy)" /><text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill="#fff">Alpaca</text><text x={p.x} y={p.y + 62} textAnchor="middle" fontSize={10} fill="var(--faint)">paper account</text></g>;
              const v = vis(id); const s = stat(id); const sec = next(id); const cur = sel === id;
              const stroke = v === "running" || v === "replay" ? BLUE : v === "done" || v === "past" ? "var(--up)" : v === "bad" ? "var(--down)" : "var(--line)";
              const bl = v === "running" || v === "replay" ? BLUE : v === "done" ? "#00b386" : v === "bad" ? "#e5484d" : null;
              return (
                <g key={id} className="wf-node cursor-pointer" onClick={() => setSel(cur ? null : id)} tabIndex={0} role="button" aria-label={`${p.name}: ${v}`} onKeyDown={(e) => e.key === "Enter" && setSel(cur ? null : id)}>
                  {bl && <rect key={bl} className="glow-in" x={p.x - NW / 2} y={p.y - NH / 2} width={NW} height={NH} rx={10} fill={bl} opacity={0.35} filter="url(#glow)" />}
                  {v === "running" && <rect className="pulse-ring" x={p.x - NW / 2} y={p.y - NH / 2} width={NW} height={NH} rx={10} fill="none" stroke={BLUE} strokeWidth={1.5} />}
                  <rect className="box" x={p.x - NW / 2} y={p.y - NH / 2} width={NW} height={NH} rx={10} fill="var(--surface)" stroke={cur ? "var(--ink)" : stroke} strokeWidth={cur ? 2 : v === "idle" ? 1.2 : 1.8} />
                  <text x={p.x} y={p.y - 4} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="var(--ink)">{p.name}</text>
                  <text x={p.x} y={p.y + 14} textAnchor="middle" fontSize={11} fill="var(--mute)" className="num">{v === "running" || v === "replay" ? "working" : s ? `${s.processedToday} today` : ""}</text>
                  <text x={p.x} y={p.y + 45} textAnchor="middle" fontSize={11} fill={v === "bad" ? "var(--down)" : "var(--faint)"} className="num">{mode !== "live" ? "" : v === "running" ? "running" : v === "bad" ? (latest.get(id)?.status ?? "blocked") : sec != null ? (sec >= 3600 ? `next in ${Math.round(sec / 3600)}h` : `next in ${mmss(sec)}`) : s?.lastRun ? `last ${ago(s.lastRun, now)}` : "idle"}</text>
                </g>);
            })}
            {dots.map((d) => { const { x, y, dx, dy } = seg(d.path); const c = d.kind === "bad" ? "var(--down)" : BLUE;
              return <g key={d.key} className="travel" style={{ ["--dx" as string]: `${dx}px`, ["--dy" as string]: `${dy}px` }} pointerEvents="none"><circle cx={x} cy={y} r={9} fill={c} opacity={0.22} /><circle cx={x} cy={y} r={4.5} fill={c} />{d.label && <text x={x} y={y - 10} fontSize={9.5} fill="var(--mute)" textAnchor="middle">{d.label}</text>}</g>; })}
          </svg>
        </div>

        <div className="grid gap-12 md:grid-cols-[320px_1fr]"><aside className="min-h-[200px]">
          {sel ? (
            <div className="fade-in"><div className="flex items-center justify-between"><h2 className="text-[15px] font-semibold">{POS[sel].name}</h2><button className="text-[12px] text-mute hover:text-ink" onClick={() => setSel(null)}>Close</button></div>
              <p className="mt-2 text-[13px] leading-relaxed text-mute">{INFO[sel].does}</p>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-[12.5px]"><div><dt className="text-faint">Takes in</dt><dd className="mt-0.5">{INFO[sel].ins}</dd></div><div><dt className="text-faint">Hands over</dt><dd className="mt-0.5">{INFO[sel].outs}</dd></div></dl>
              {stat(sel)?.lastSummary && <div className="mt-5"><div className="text-[12px] text-faint">Latest decision</div><p className="mt-1 text-[13px]">{stat(sel)!.lastSummary}</p></div>}
              <div className="mt-5"><div className="mb-1 text-[12px] text-faint">Last {selEvents.length} events</div><ul className="max-h-[260px] divide-y divide-line overflow-auto border-y border-line">{selEvents.map((e) => <li key={e.id} className="py-2 text-[12px]"><div className="flex justify-between text-faint"><Chip tone={e.status === "done" ? "up" : e.status === "blocked" || e.status === "failed" ? "down" : "blue"}>{e.status}</Chip><span className="num">{ago(e.endedAt ?? e.startedAt, now)}</span></div><div className="mt-1 text-mute">{e.summary}</div></li>)}{selEvents.length === 0 && <li className="py-3 text-mute">No events yet.</li>}</ul></div>
            </div>
          ) : (
            <div><h2 className="text-[13px] font-medium">Today's funnel</h2>
              {wf && <ul className="mt-4 space-y-3">{([["News items", wf.funnel.news], ["Events", wf.funnel.events], ["Sector checks", wf.funnel.sectorChecks], ["Stock picks", wf.funnel.stockPicks], ["Trades", wf.funnel.trades]] as [string, number][]).map(([k, v]) => <li key={k}><div className="flex justify-between text-[12.5px]"><span className="text-mute">{k}</span><span className="num font-medium">{v}</span></div><div className="mt-1 h-[3px] rounded bg-wash"><div className="h-full rounded bg-ink" style={{ width: `${Math.max(3, (v / wf.funnel.news) * 100)}%` }} /></div></li>)}</ul>}
              <p className="mt-6 text-[12px] text-faint">Click any agent for what it does and its recent events.</p></div>
          )}
        </aside>
      {wf && <section className="grid content-start gap-10 lg:grid-cols-2">
        <div><h2 className="text-[13px] font-medium">How it works</h2><p className="mt-3 max-w-[56ch] text-[13px] leading-[1.7] text-mute">News comes in on the left. Each agent either passes an idea on or stops it, and every stop has a recorded reason. Only ideas that clear the event, sector, stock and risk gates reach the Executor, which places a paper order with a stop and target already attached.</p></div>
        <div><h2 className="text-[13px] font-medium">Schedule</h2><ul className="mt-3 divide-y divide-line border-y border-line">{wf.schedule.map((s) => <li key={s.label} className="flex justify-between gap-4 py-2 text-[13px]"><span className="text-mute">{s.label}</span><span className="num">{s.at ? dtime(s.at) : "continuous"}</span></li>)}</ul></div>
      </section>}
      </div>
      </div>
    </div>
  );
}
