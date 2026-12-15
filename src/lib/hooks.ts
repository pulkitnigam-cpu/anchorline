"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const cache = new Map<string, unknown>();
export function usePoll<T>(url: string | null, intervalMs = 0, opts: { pauseHidden?: boolean } = {}) {
  const [data, setData] = useState<T | undefined>(url ? (cache.get(url) as T | undefined) : undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!data);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!url) return;
    try { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(String(r.status)); const j = (await r.json()) as T; cache.set(url, j); if (alive.current) { setData(j); setError(null); } }
    catch (e) { if (alive.current) setError(e instanceof Error ? e.message : "failed"); }
    finally { if (alive.current) setLoading(false); }
  }, [url]);
  useEffect(() => {
    alive.current = true; setData(url ? (cache.get(url) as T | undefined) : undefined); setLoading(!(url && cache.has(url))); load();
    if (!intervalMs) return () => { alive.current = false; };
    const id = setInterval(() => { if (opts.pauseHidden === false || !document.hidden) load(); }, intervalMs);
    return () => { alive.current = false; clearInterval(id); };
  }, [url, intervalMs, load, opts.pauseHidden]);
  return { data, error, loading, reload: load };
}
export function useNow(ms = 1000) { const [n, setN] = useState(() => Date.now()); useEffect(() => { const i = setInterval(() => setN(Date.now()), ms); return () => clearInterval(i); }, [ms]); return n; }
export function useMedia(q: string) { const [m, setM] = useState(false); useEffect(() => { const mq = window.matchMedia(q); setM(mq.matches); const f = () => setM(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]); return m; }
export function useTheme() {
  const [t, setT] = useState<"light" | "dark">("light");
  useEffect(() => { setT((document.documentElement.dataset.theme as "light" | "dark") || "light"); const o = new MutationObserver(() => setT((document.documentElement.dataset.theme as "light" | "dark") || "light")); o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); return () => o.disconnect(); }, []);
  const set = (v: "light" | "dark") => { document.documentElement.dataset.theme = v; try { localStorage.setItem("al-theme", v); } catch {} };
  return [t, set] as const;
}
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [s, setS] = useState({ w: 0, h: 0 });
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setS({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, s] as const;
}
