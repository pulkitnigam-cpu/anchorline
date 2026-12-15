"use client";
import { useId, type ReactNode } from "react";
import { LayoutGroup, m } from "motion/react";
import { ChangeFlash, CountUp, rise } from "./motion";
import { money, pct, sign, smoney, spct } from "@/lib/fmt";

export function Delta({ v, kind = "pct", dp, className = "", plain = false }: { v: number; kind?: "pct" | "usd"; dp?: number; className?: string; plain?: boolean }) {
  const s = sign(v); const arrow = s === "up" ? "▲" : s === "down" ? "▼" : "";
  const txt = kind === "pct" ? Math.abs(v).toFixed(dp ?? 2) + "%" : "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dp ?? 0, maximumFractionDigits: dp ?? 0 });
  return <span className={`num whitespace-nowrap ${plain ? "" : s} ${className}`}>{arrow && <span className="mr-[3px] text-[0.7em] align-[0.08em]">{arrow}</span>}{txt}</span>;
}
export function DeltaPill({ v, kind = "pct", dp }: { v: number; kind?: "pct" | "usd"; dp?: number }) {
  const s = sign(v); return <span className={`pill ${s} relative isolate`}><ChangeFlash value={v} /><Delta v={v} kind={kind} dp={dp} /></span>;
}
const ICONS: Record<string, string> = {
  overview: "M2.5 2.5h4.5v5.5H2.5zM9 2.5h4.5v3H9zM9 7.5h4.5v6H9zM2.5 10h4.5v3.5H2.5z",
  positions: "M2 5.5 8 2.5l6 3-6 3zM2 8.5l6 3 6-3M2 11.5l6 3 6-3",
  history: "M8 2.5a5.5 5.5 0 1 0 5.2 3.7M8 5v3.2l2.2 1.3M13.8 2.8v3h-3",
  news: "M3 3h8.5v10H4.5A1.5 1.5 0 0 1 3 11.5zM11.5 6H13v5.5a1.5 1.5 0 0 1-1.5 1.5M5.5 5.5h4M5.5 8h4M5.5 10.5h2.5",
  learning: "M8 2.5 14 5.5 8 8.5 2 5.5zM4.5 7.2v3.1c0 1 1.6 2 3.5 2s3.5-1 3.5-2V7.2M14 5.5v3.5",
  system: "M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6M9 3v3M6 10v3",
  workflow: "M3 3.5h3.5v3H3zM9.5 9.5H13v3H9.5zM6.5 5h1.5a1.5 1.5 0 0 1 1.5 1.5V9.5",
  rubrics: "M3.5 2.5h9v11h-9zM6 6h4M6 8.5h4M6 11h2",
  costs: "M8 2.5v11M10.5 5H7a1.8 1.8 0 0 0 0 3.6h2a1.8 1.8 0 0 1 0 3.6H5.5",
  health: "M1.5 8h3l1.5-4 3 8 1.5-4h4",
  chevron: "M4 6l4 4 4-4", search: "M7 12.2A5.2 5.2 0 1 0 7 1.8a5.2 5.2 0 0 0 0 10.4zM11 11l3 3", check: "M3 8.5l3.2 3.2L13 4.8", info: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.2V11M8 5v.2",
  inbox: "M2.5 9.5 4 3.5h8l1.5 6M2.5 9.5v3h11v-3M2.5 9.5h3.2l.8 1.6h3l.8-1.6h3.2", alert: "M8 2.2 14.5 13.5h-13zM8 6.5v3.2M8 11.6v.1",
};
export function Icon({ n, size = 16, className = "" }: { n: keyof typeof ICONS | string; size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden><path d={ICONS[n] ?? ""} /></svg>;
}
export function Monogram({ t, className = "" }: { t: string; className?: string }) {
  let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return <span aria-hidden className={`mono mono-${h % 4} ${className}`}>{t.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase()}</span>;
}
export function Pnl({ usd, pctV, dp = 0, className = "", count }: { usd: number; pctV?: number; dp?: number; className?: string; count?: string }) {
  const s = sign(usd); const body = (v: number) => smoney(v, dp).replace(/^[+-]/, "");
  return <span className={`num whitespace-nowrap ${s} ${className}`}>{s === "up" ? "▲ " : s === "down" ? "▼ " : ""}{count ? <CountUp id={count} value={usd} format={body} /> : body(usd)}{pctV != null && <span className="ml-1.5 opacity-80">{spct(pctV).replace(/^[+-]/, "")}</span>}</span>;
}
export function Chip({ children, tone = "neutral", className = "" }: { children: ReactNode; tone?: "neutral" | "up" | "down" | "blue"; className?: string }) {
  const t = tone === "up" ? "text-[var(--up-text)] bg-[var(--up-soft)]" : tone === "down" ? "text-[var(--down-text)] bg-[var(--down-soft)]" : tone === "blue" ? "text-[var(--chip-blue)] bg-[rgba(56,126,209,.1)]" : "text-mute bg-wash";
  return <span className={`inline-flex items-center rounded-full px-2 py-[2px] text-[11.5px] font-medium leading-4 whitespace-nowrap ${t} ${className}`}>{children}</span>;
}
export function DirChip({ d }: { d: string | null | undefined }) {
  if (d === "POSITIVE") return <Chip tone="up">Bullish</Chip>; if (d === "NEGATIVE") return <Chip tone="down">Bearish</Chip>; return <Chip>Neutral</Chip>;
}
export function Spark({ data, w = 64, h = 20, color }: { data: number[]; w?: number; h?: number; color?: string }) {
  if (!data || data.length < 2) return null; const mn = Math.min(...data), mx = Math.max(...data), rg = mx - mn || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - 2 - ((v - mn) / rg) * (h - 4)}`).join(" ");
  const c = color ?? (data[data.length - 1] >= data[0] ? "var(--up)" : "var(--down)");
  return <svg width={w} height={h} className="overflow-visible" aria-hidden><polyline points={pts} fill="none" stroke={c} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" /></svg>;
}
export function Stat({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) {
  return <m.div variants={rise(8)}><div className="text-[12px] text-mute">{label}</div><div className="num mt-1.5 text-[24px] font-medium leading-none tracking-tight">{children}</div>{sub && <div className="mt-1.5 text-[12px] text-mute">{sub}</div>}</m.div>;
}
export function Skeleton({ className = "" }: { className?: string }) { return <div className={`skel ${className}`} />; }
export function Empty({ title, hint, icon = "inbox" }: { title: string; hint?: string; icon?: string }) {
  return <div className="flex flex-col items-center gap-3 rounded-[var(--r-2)] border border-dashed border-line bg-[color-mix(in_srgb,var(--wash)_55%,transparent)] px-6 py-14 text-center"><span className="grid h-10 w-10 place-items-center rounded-xl bg-surface text-mute shadow-[var(--hi),var(--elev-1)] ring-1 ring-line"><Icon n={icon} size={18} /></span><div className="text-[14px] font-medium">{title}</div>{hint && <div className="max-w-sm text-[13px] text-mute">{hint}</div>}</div>;
}
export function ErrorNote({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-col items-center gap-3 rounded-[var(--r-2)] border border-line bg-surface px-6 py-12 text-center text-[13px] text-mute shadow-[var(--hi),var(--elev-1)]"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--down-soft)] text-[var(--down-text)]"><Icon n="alert" size={18} /></span><span>Could not load {what}. It will retry automatically.</span>{onRetry && <button type="button" onClick={onRetry} className="btn">Try now</button>}</div>;
}
export function Section({ title, right, children, className = "", flush = false, bare = false }: { title?: string; right?: ReactNode; children: ReactNode; className?: string; flush?: boolean; bare?: boolean }) {
  const head = (title || right) && <header className={`flex min-h-[44px] items-center justify-between gap-4 ${bare ? "mb-3" : "border-b border-line px-5 py-2.5"}`}><h2 className="text-[13.5px] font-semibold tracking-[-0.005em]">{title}</h2>{right && <div className="text-[12px] text-mute">{right}</div>}</header>;
  return <m.section className={`${bare ? "" : "card card-hover flex flex-col"} ${className}`} variants={rise(6, 0.3)} initial="hidden" animate="show">{head}<div className={bare ? "" : flush ? "" : "flex-1 p-5"}>{children}</div></m.section>;
}
export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[] }) {
  const gid = useId();
  return <LayoutGroup id={gid}><div role="tablist" className="seg inline-flex rounded-[var(--r-ctl)] p-[3px] text-[12px]">{options.map((o) => <button key={o.v} role="tab" aria-selected={value === o.v} onClick={() => onChange(o.v)} className={`relative rounded-[var(--r-seg)] px-2.5 py-1 transition-colors ${value === o.v ? "font-medium" : "text-mute hover:text-ink"}`}>{value === o.v && <m.span layoutId="seg-pill" transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-0 rounded-[var(--r-seg)] bg-surface seg-thumb" />}<span className="relative">{o.label}</span></button>)}</div></LayoutGroup>;
}
export function Bar({ value, max = 100, pass, color = "var(--grad)" }: { value: number; max?: number; pass?: number; color?: string }) {
  return <div className="relative h-[6px] w-full rounded-full bg-wash shadow-[inset_0_0_0_1px_var(--line)]"><div className="h-full overflow-hidden rounded-full"><div className="fill-in h-full rounded-full" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} /></div>{pass != null && <div className="absolute -top-[3px] h-[11px] w-px bg-mute/70" style={{ left: `${(pass / max) * 100}%` }} title={`pass mark ${pass}`} />}</div>;
}
export { money, pct };
