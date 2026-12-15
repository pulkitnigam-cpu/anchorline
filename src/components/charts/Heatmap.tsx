"use client";
import type { SectorTile } from "@/lib/types";
import { spct, sign } from "@/lib/fmt";
const SHORT: Record<string, string> = { "Consumer Discretionary": "Discretionary", "Consumer Staples": "Staples", "Communication Services": "Communication", "Health Care": "Health care" };
export function Heatmap({ tiles, onSelect, selected }: { tiles: SectorTile[]; onSelect?: (etf: string) => void; selected?: string | null }) {
  const mx = Math.max(1.5, ...tiles.map((t) => Math.abs(t.changePct)));
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4 lg:grid-cols-4" role="list">
      {tiles.map((t) => {
        const a = Math.min(1, Math.abs(t.changePct) / mx) * 0.32 + 0.04; const s = sign(t.changePct);
        return (
          <button key={t.etf} role="listitem" onClick={() => onSelect?.(t.etf)} aria-pressed={selected === t.etf}
            className={`group relative flex h-[72px] flex-col justify-between p-2.5 text-left press transition-[filter,transform] hover:brightness-[0.97] ${selected === t.etf ? "outline outline-2 -outline-offset-2 outline-[var(--focus)]" : ""}`}
            style={{ background: `color-mix(in srgb, var(--surface) ${100 - a * 100}%, ${s === "down" ? "var(--down)" : s === "up" ? "var(--up)" : "var(--mute)"})` }}>
            <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[12px]">{SHORT[t.sector] ?? t.sector}</span><span className="num text-[10.5px] text-mute">{t.etf}</span></span>
            <span className={`num text-[15px] font-medium ${s}`}>{s === "up" ? "▲ " : s === "down" ? "▼ " : ""}{spct(t.changePct).replace(/^[+-]/, "")}</span>
          </button>
        );
      })}
    </div>
  );
}
