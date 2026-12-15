"use client";
import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";
import { LazyMotion, MotionConfig, m, type Variants } from "motion/react";
import { useMedia } from "@/lib/hooks";

/** Lazy feature bundle + reduced-motion handling ("user" drops transforms/layout, keeps opacity). */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user"><LazyMotion features={() => import("@/lib/motion-features").then((r) => r.default)} strict>{children}</LazyMotion></MotionConfig>;
}

export const EASE = [0.2, 0.8, 0.2, 1] as const;
export const stagger = (gap = 0.05, delay = 0): Variants => ({ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } });
export const rise = (y = 8, dur = 0.32): Variants => ({ hidden: { opacity: 0, y }, show: { opacity: 1, y: 0, transition: { duration: dur, ease: EASE } } });

/** Parent that staggers its <Item> children on mount. */
export function Stagger({ children, className, gap = 0.05, delay = 0, as = "div" }: { children: ReactNode; className?: string; gap?: number; delay?: number; as?: "div" | "ul" | "ol" }) {
  const C = m[as] as typeof m.div;
  return <C className={className} variants={stagger(gap, delay)} initial="hidden" animate="show">{children}</C>;
}
export function Item({ children, className, y = 8, as = "div" }: { children: ReactNode; className?: string; y?: number; as?: "div" | "li" | "section" | "article" }) {
  const C = m[as] as typeof m.div;
  return <C className={className} variants={rise(y)}>{children}</C>;
}
/** Reveal once when scrolled into view (home sections). */
export function Reveal({ children, className, delay = 0, y = 14, dur = 0.55, as = "div" }: { children: ReactNode; className?: string; delay?: number; y?: number; dur?: number; as?: "div" | "section" | "h2" | "p" | "ol" | "li" }) {
  const C = m[as] as typeof m.div;
  return <C className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -8% 0px" }} transition={{ duration: dur, ease: EASE, delay }}>{children}</C>;
}

/* ---- count-up -------------------------------------------------------- */
const seen = new Set<string>();
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
/**
 * Animates 0 -> value on first mount of `id` (per page load) and prev -> value on change.
 * Value changes flash a soft up/down wash (opacity only). No motion when reduced.
 */
export function CountUp({ id, value, format, className = "", dur = 600 }: { id: string; value: number; format: (v: number) => string; className?: string; dur?: number }) {
  const reduce = useMedia("(prefers-reduced-motion: reduce)");
  const [shown, setShown] = useState(() => (seen.has(id) ? value : 0)); const cur = useRef(shown); const target = useRef<number | null>(null); const [flash, setFlash] = useState<{ k: number; dir: "up" | "down" } | null>(null); const raf = useRef(0);
  useEffect(() => {
    if (target.current != null && target.current !== value) setFlash({ k: Date.now(), dir: value > target.current ? "up" : "down" });
    target.current = value; seen.add(id);
    if (reduce || cur.current === value) { cur.current = value; setShown(value); return; }
    const t0 = performance.now(); const from = cur.current; cancelAnimationFrame(raf.current);
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / dur); cur.current = from + (value - from) * ease(p); setShown(cur.current); if (p < 1) raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf.current);
  }, [value, id, reduce, dur]);
  return <span className={`num relative inline-block ${className}`}>{flash && <span key={flash.k} aria-hidden className={`flash-wash ${flash.dir === "up" ? "bg-up" : "bg-down"}`} />}{format(shown)}</span>;
}

/** Soft wash that plays when `value` changes after mount (opacity only). Place inside a `relative isolate` parent. */
export function ChangeFlash({ value, dir, className = "" }: { value: number; dir?: "up" | "down"; className?: string }) {
  const prev = useRef(value); const [f, setF] = useState<{ k: number; d: "up" | "down" } | null>(null);
  useEffect(() => { if (prev.current !== value) { setF({ k: Date.now(), d: dir ?? (value > prev.current ? "up" : "down") }); prev.current = value; } }, [value, dir]);
  return f ? <span key={f.k} aria-hidden className={`flash-wash ${f.d === "up" ? "bg-up" : "bg-down"} ${className}`} style={{ inset: 0, borderRadius: "inherit" }} /> : null;
}
