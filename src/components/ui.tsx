"use client";
import { useId, type ReactNode } from "react";
import { LayoutGroup, m } from "motion/react";
import { CountUp, rise } from "./motion";
import { money, pct, sign, smoney, spct } from "@/lib/fmt";

export function Delta({ v, kind = "pct", dp, className = "", plain = false }: { v: number; kind?: "pct" | "usd"; dp?: number; className?: string; plain?: boolean }) {
  const s = sign(v); const arrow = s === "up" ? "▲" : s === "down" ? "▼" : "";
  const txt = kind === "pct" ? Math.abs(v).toFixed(dp ?? 2) + "%" : "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dp ?? 0, maximumFractionDigits: dp ?? 0 });
  return <span className={`num whitespace-nowrap ${plain ? "" : s} ${className}`}>{arrow && <span className="mr-[3px] text-[0.7em] align-[0.08em]">{arrow}</span>}{txt}</span>;
}
export function Pnl({ usd, pctV, dp = 0, className = "", count }: { usd: number; pctV?: number; dp?: number; className?: string; count?: string }) {
  const s = sign(usd); const body = (v: number) => smoney(v, dp).replace(/^[+-]/, "");
  return <span className={`num whitespace-nowrap ${s} ${className}`}>{s === "up" ? "▲ " : s === "down" ? "▼ " : ""}{count ? <CountUp id={count} value={usd} format={body} /> : body(usd)}{pctV != null && <span className="ml-1.5 opacity-80">{spct(pctV).replace(/^[+-]/, "")}</span>}</span>;
}
export function Chip({ children, tone = "neutral", className = "" }: { children: ReactNode; tone?: "neutral" | "up" | "down" | "blue"; className?: string }) {
  const t = tone === "up" ? "text-[var(--up-text)] bg-[var(--up-soft)]" : tone === "down" ? "text-[var(--down-text)] bg-[var(--down-soft)]" : tone === "blue" ? "text-link bg-[rgba(56,126,209,.1)]" : "text-mute bg-wash";
  return <span className={`inline-flex items-center rounded-full px-2 py-[2px] text-[11px] font-medium leading-4 whitespace-nowrap ${t} ${className}`}>{children}</span>;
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
  return <m.div variants={rise(8)}><div className="text-[12px] text-mute">{label}</div><div className="num mt-1 text-[22px] font-medium leading-none tracking-tight">{children}</div>{sub && <div className="mt-1.5 text-[12px] text-mute">{sub}</div>}</m.div>;
}
export function Skeleton({ className = "" }: { className?: string }) { return <div className={`skel ${className}`} />; }
export function Empty({ title, hint }: { title: string; hint?: string }) {
  return <div className="flex flex-col items-center gap-3 py-16 text-center">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/logo-mark.svg" width={28} height={28} alt="" className="opacity-40" /><div className="text-[14px] font-medium">{title}</div>{hint && <div className="max-w-sm text-[13px] text-mute">{hint}</div>}</div>;
}
export function ErrorNote({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center text-[13px] text-mute"><span>Could not load {what}. It will retry automatically.</span>{onRetry && <button type="button" onClick={onRetry} className="rounded-md border border-line px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-wash">Try now</button>}</div>;
}
export function Section({ title, right, children, className = "" }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return <m.section className={`${className}`} variants={rise(6, 0.3)} initial="hidden" animate="show">{(title || right) && <header className="mb-3 flex items-baseline justify-between"><h2 className="text-[13px] font-medium">{title}</h2>{right && <div className="text-[12px] text-mute">{right}</div>}</header>}{children}</m.section>;
}
export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { v: T; label: string }[] }) {
  const gid = useId();
  return <LayoutGroup id={gid}><div role="tablist" className="inline-flex rounded-md bg-wash p-[2px] text-[12px]">{options.map((o) => <button key={o.v} role="tab" aria-selected={value === o.v} onClick={() => onChange(o.v)} className={`relative rounded px-2.5 py-1 transition-colors ${value === o.v ? "font-medium" : "text-mute hover:text-ink"}`}>{value === o.v && <m.span layoutId="seg-pill" transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-0 rounded bg-surface shadow-[0_0_0_1px_var(--line)]" />}<span className="relative">{o.label}</span></button>)}</div></LayoutGroup>;
}
export function Bar({ value, max = 100, pass, color = "var(--ink)" }: { value: number; max?: number; pass?: number; color?: string }) {
  return <div className="relative h-[5px] w-full rounded-full bg-wash"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }} />{pass != null && <div className="absolute -top-[3px] h-[11px] w-px bg-mute/70" style={{ left: `${(pass / max) * 100}%` }} title={`pass mark ${pass}`} />}</div>;
}
export { money, pct };
