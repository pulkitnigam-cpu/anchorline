"use client";
import { useId, useMemo, useState } from "react";
import { useSize } from "@/lib/hooks";
import { dshort, money, smoney } from "@/lib/fmt";
import type { DashboardData, TradeRow } from "@/lib/types";

export function EquityChart({ data, trades = [], onTrade, height = 260, mode = "equity" }: { data: DashboardData; trades?: TradeRow[]; onTrade?: (id: number) => void; height?: number; mode?: "equity" | "pnl" }) {
  const [ref, { w }] = useSize<HTMLDivElement>(); const id = useId().replace(/:/g, ""); const [hover, setHover] = useState<number | null>(null); const [drawn, setDrawn] = useState(false); const dc = drawn ? "" : "draw";
  const start = data.account.startEquity; const pts = data.equityCurve; const H = height; const pad = { l: 8, r: 68, t: 12, b: 22 };
  const g = useMemo(() => {
    if (!w || pts.length < 2) return null;
    const vals = pts.map((p) => p.equity); const mn = Math.min(start, ...vals), mx = Math.max(start, ...vals); const span = (mx - mn) || 1; const lo = mn - span * 0.15, hi = mx + span * 0.15;
    const x = (i: number) => pad.l + (i / (pts.length - 1)) * (w - pad.l - pad.r); const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.equity).toFixed(1)}`).join(" ");
    return { x, y, line, area: `${line} L${x(pts.length - 1)},${y(start)} L${x(0)},${y(start)} Z`, lo, hi };
  }, [w, pts, start, H]);
  const bars = useMemo(() => {
    if (!w) return null; const d = data.dailyPnl; const m = Math.max(...d.map((v) => Math.abs(v.pnl)), 1); const zero = pad.t + (H - pad.t - pad.b) / 2; const bw = ((w - pad.l - pad.r) / d.length) * 0.6;
    return { d, m, zero, bw, x: (i: number) => pad.l + ((i + 0.5) / d.length) * (w - pad.l - pad.r) };
  }, [w, data.dailyPnl, H]);
  const markers = useMemo(() => {
    if (!g) return [];
    return trades.filter((t) => t.closedAt).map((t) => {
      const ts = new Date(t.closedAt!).getTime(); let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.abs(new Date(p.t).getTime() - ts); if (d < bd) { bd = d; bi = i; } });
      return { t, cx: g.x(bi), cy: g.y(pts[bi].equity) };
    });
  }, [g, trades, pts]);
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); const px = e.clientX - r.left; const n = mode === "pnl" ? data.dailyPnl.length : pts.length; const i = mode === "pnl" ? Math.floor(((px - pad.l) / (w - pad.l - pad.r)) * n) : Math.round(((px - pad.l) / (w - pad.l - pad.r)) * (n - 1)); setHover(Math.max(0, Math.min(n - 1, i))); };
  return (
    <div ref={ref} style={{ height: H }} className="relative w-full select-none">
      {w > 0 && mode === "equity" && !g && <div className="grid h-full place-items-center text-[13px] text-mute">The equity curve appears after the first full trading day.</div>}
      {w > 0 && mode === "equity" && g && (
        <svg width={w} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Equity curve">
          <defs>
            <clipPath id={`a${id}`}><rect x={0} y={0} width={w} height={g.y(start)} /></clipPath>
            <clipPath id={`b${id}`}><rect x={0} y={g.y(start)} width={w} height={H} /></clipPath>
            <linearGradient id={`ga${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--up)" stopOpacity=".30" /><stop offset="1" stopColor="var(--up)" stopOpacity="0" /></linearGradient>
            <linearGradient id={`gb${id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="var(--down)" stopOpacity=".26" /><stop offset="1" stopColor="var(--down)" stopOpacity="0" /></linearGradient>
          </defs>
          {[0, 1, 2, 3].map((k) => { const v = g.lo + ((g.hi - g.lo) * k) / 3; return <g key={k}><line x1={pad.l} x2={w - pad.r} y1={g.y(v)} y2={g.y(v)} stroke="var(--line)" strokeWidth={1} strokeOpacity={0.7} strokeDasharray="1 5" strokeLinecap="round" /><text x={w - pad.r + 8} y={g.y(v) + 3.5} fontSize={10.5} fill="var(--faint)" className="num">{money(v, 0)}</text></g>; })}
          <line x1={pad.l} x2={w - pad.r} y1={g.y(start)} y2={g.y(start)} stroke="var(--faint)" strokeDasharray="3 4" />
          <path className={dc ? "area-in" : undefined} d={g.area} fill={`url(#ga${id})`} clipPath={`url(#a${id})`} /><path className={dc ? "area-in" : undefined} d={g.area} fill={`url(#gb${id})`} clipPath={`url(#b${id})`} />
          <path className={dc ? "line-draw" : undefined} onAnimationEnd={() => setDrawn(true)} pathLength={1} d={g.line} fill="none" stroke="var(--up)" strokeWidth={2.2} clipPath={`url(#a${id})`} strokeLinejoin="round" strokeLinecap="round" /><path className={dc ? "line-draw" : undefined} pathLength={1} d={g.line} fill="none" stroke="var(--down)" strokeWidth={2.2} clipPath={`url(#b${id})`} strokeLinejoin="round" strokeLinecap="round" />
          {pts.map((p, i) => { const st = Math.ceil(pts.length / (w < 500 ? 4 : 6)); return ((i % st === 0 && (pts.length - 1 - i >= st / 2 || i === 0)) || i === pts.length - 1) && <text key={i} x={g.x(i)} y={H - 4} fontSize={10.5} fill="var(--faint)" textAnchor={i === 0 ? "start" : i === pts.length - 1 ? "end" : "middle"}>{dshort(p.t)}</text>; })}
          <g className={dc ? "dots-in" : undefined}>{markers.map((m) => <circle key={m.t.id} cx={m.cx} cy={m.cy} r={3} fill="var(--surface)" stroke={m.t.pnl >= 0 ? "var(--up)" : "var(--down)"} strokeWidth={1.5} className="cursor-pointer" onClick={() => onTrade?.(m.t.id)}><title>{m.t.ticker} {smoney(m.t.pnl)}</title></circle>)}</g>
          <circle cx={g.x(pts.length - 1)} cy={g.y(pts[pts.length - 1].equity)} r={8} fill={pts[pts.length - 1].equity >= start ? "var(--up)" : "var(--down)"} opacity={0.16} /><circle cx={g.x(pts.length - 1)} cy={g.y(pts[pts.length - 1].equity)} r={4} fill={pts[pts.length - 1].equity >= start ? "var(--up)" : "var(--down)"} stroke="var(--surface)" strokeWidth={1.5} />
          {hover != null && <g pointerEvents="none"><g className="tip" style={{ transform: `translate(${g.x(hover)}px, 0px)` }}><line x1={0} x2={0} y1={pad.t} y2={H - pad.b} stroke="var(--faint)" strokeDasharray="3 3" /></g><g className="tip" style={{ transform: `translate(${g.x(hover)}px, ${g.y(pts[hover].equity)}px)` }}><circle r={7} fill="var(--ink)" opacity={0.1} /><circle r={4} fill="var(--surface)" stroke="var(--ink)" strokeWidth={2} /></g></g>}
        </svg>
      )}
      {w > 0 && mode === "pnl" && bars && (
        <svg width={w} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Daily P&L">
          <line x1={pad.l} x2={w - pad.r} y1={bars.zero} y2={bars.zero} stroke="var(--line)" />
          {bars.d.map((b, i) => { const h = (Math.abs(b.pnl) / bars.m) * ((H - pad.t - pad.b) / 2 - 4); return <rect key={b.d} x={bars.x(i) - bars.bw / 2} y={b.pnl >= 0 ? bars.zero - h : bars.zero} width={bars.bw} height={Math.max(1, h)} rx={3} fill={b.pnl >= 0 ? "var(--up)" : "var(--down)"} opacity={hover == null || hover === i ? 1 : 0.4} />; })}
          {bars.d.map((b, i) => i % 2 === 0 && <text key={b.d} x={bars.x(i)} y={H - 4} fontSize={10.5} fill="var(--faint)" textAnchor="middle">{dshort(b.d + "T12:00:00Z")}</text>)}
        </svg>
      )}
      {hover != null && w > 0 && (mode === "equity" ? g : bars) && (() => {
        const x = mode === "equity" ? g!.x(hover) : bars!.x(hover); const lab = mode === "equity" ? { a: dshort(pts[hover].t), b: money(pts[hover].equity, 0) } : { a: dshort(bars!.d[hover].d + "T12:00:00Z"), b: smoney(bars!.d[hover].pnl) };
        return <div className="tip pointer-events-none absolute left-0 top-1 rounded-[var(--r-ctl)] border border-line bg-surface px-2.5 py-1.5 text-[11.5px] shadow-[var(--hi),var(--elev-pop)]" style={{ transform: `translateX(${Math.min(w - 120, Math.max(0, x - 54))}px)` }}><div className="text-mute">{lab.a}</div><div className="num text-[13px] font-semibold">{lab.b}</div></div>;
      })()}
    </div>
  );
}
