"use client";
import type { SectorTile } from "@/lib/types";
import { spct, sign } from "@/lib/fmt";
const SHORT: Record<string, string> = { "Consumer Discretionary": "Discretionary", "Consumer Staples": "Staples", "Communication Services": "Communication", "Health Care": "Health care" };
export function Heatmap({ tiles, onSelect, selected }: { tiles: SectorTile[]; onSelect?: (etf: string) => void; selected?: string | null }) {
  const mx = Math.max(1.5, ...tiles.map((t) => Math.abs(t.changePct)));
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4" role="list">
      {tiles.map((t) => {
        const a = Math.min(1, Math.abs(t.changePct) / mx) * 0.30 + 0.05; const s = sign(t.changePct);
        return (
          <button key={t.etf} role="listitem" onClick={() => onSelect?.(t.etf)} aria-pressed={selected === t.etf}
            className={`group relative flex h-[76px] flex-col justify-between overflow-hidden rounded-[12px] border p-3 text-left press transition-[box-shadow,border-color,transform] hover:-translate-y-px hover:shadow-[var(--elev-2)] ${selected === t.etf ? "border-[var(--teal)] shadow-[0_0_0_2px_var(--teal-soft),var(--elev-1)]" : "border-line"}`}
            style={{ background: `linear-gradient(160deg, color-mix(in srgb, var(--surface) ${100 - a * 100}%, ${s === "down" ? "var(--down)" : s === "up" ? "var(--up)" : "var(--mute)"}), var(--surface) 115%)` }}>
            <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[12.5px] font-medium">{SHORT[t.sector] ?? t.sector}</span><span className="num text-[11px] text-mute">{t.etf}</span></span>
            <span className={`num text-[16px] font-semibold ${s}`}>{s === "up" ? "▲ " : s === "down" ? "▼ " : ""}{spct(t.changePct).replace(/^[+-]/, "")}</span>
          </button>
        );
      })}
    </div>
  );
}
