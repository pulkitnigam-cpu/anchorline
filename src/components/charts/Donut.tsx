"use client";
import { useState } from "react";
import { pct } from "@/lib/fmt";

const RAMP = [0, 1, 2, 3, 4, 5, 6].map((i) => `var(--ramp-${i})`);
export function Donut({ items, size = 168 }: { items: { sector: string; pct: number }[]; size?: number }) {
  const [hi, setHi] = useState<string | null>(null); const total = items.reduce((s, i) => s + i.pct, 0) || 1; const R = size / 2 - 8, r = R - 14; const cx = size / 2;
  const sorted = [...items].sort((a, b) => (a.sector === "Cash" ? 1 : b.sector === "Cash" ? -1 : b.pct - a.pct));
  let a0 = -Math.PI / 2; const arcs = sorted.map((it, i) => {
    const a1 = a0 + (it.pct / total) * Math.PI * 2 - (sorted.length > 1 ? 0.025 : 0); const big = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a: number, rr: number) => `${cx + rr * Math.cos(a)},${cx + rr * Math.sin(a)}`;
    const d = `M${p(a0, R)} A${R},${R} 0 ${big} 1 ${p(a1, R)} L${p(a1, r)} A${r},${r} 0 ${big} 0 ${p(a0, r)} Z`; a0 += (it.pct / total) * Math.PI * 2;
    return { d, it, c: it.sector === "Cash" ? "var(--line)" : RAMP[Math.min(i, RAMP.length - 1)] };
  });
  const cur = sorted.find((s) => s.sector === hi);
  return (
    <div className="flex w-full flex-wrap items-center gap-x-6 gap-y-4">
      <svg width={size} height={size} role="img" aria-label="Allocation by sector">
        {arcs.map((a) => <path key={a.it.sector} d={a.d} fill={a.c} opacity={hi && hi !== a.it.sector ? 0.35 : 1} onMouseEnter={() => setHi(a.it.sector)} onMouseLeave={() => setHi(null)} style={{ transition: "opacity .15s" }} />)}
        <text x={cx} y={cx - 2} textAnchor="middle" fontSize={20} fontWeight={500} fill="var(--ink)" className="num">{cur ? pct(cur.pct, 1) : pct(items.length ? 100 - (items.find((i) => i.sector === "Cash")?.pct ?? 0) : 0, 0)}</text>
        <text x={cx} y={cx + 16} textAnchor="middle" fontSize={11} fill="var(--mute)">{cur ? cur.sector : "invested"}</text>
      </svg>
      <ul className="min-w-[200px] flex-1 space-y-2.5 text-[12.5px]">{arcs.map((a) => <li key={a.it.sector} onMouseEnter={() => setHi(a.it.sector)} onMouseLeave={() => setHi(null)} className="flex items-center gap-2"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.c, border: a.it.sector === "Cash" ? "1px solid var(--faint)" : undefined }} /><span className="truncate text-mute">{a.it.sector}</span><span className="num ml-auto">{pct(a.it.pct, 1)}</span></li>)}</ul>
    </div>
  );
}
