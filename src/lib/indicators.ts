export interface Bar { t: string; o: number; h: number; l: number; c: number; v: number }
export const sma = (xs: number[], n: number) => (xs.length >= n ? xs.slice(-n).reduce((a, b) => a + b, 0) / n : NaN);
export function atr(bars: Bar[], n = 14): number {
  if (bars.length < n + 1) return NaN;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) { const b = bars[i], p = bars[i - 1]; trs.push(Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c))); }
  let a = trs.slice(0, n).reduce((x, y) => x + y, 0) / n;
  for (let i = n; i < trs.length; i++) a = (a * (n - 1) + trs[i]) / n;
  return a;
}
export function rsi(closes: number[], n = 14): number {
  if (closes.length < n + 1) return NaN;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = closes[i] - closes[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < closes.length; i++) { const d = closes[i] - closes[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
export const ret = (closes: number[], n: number) => (closes.length > n ? ((closes[closes.length - 1] / closes[closes.length - 1 - n]) - 1) * 100 : NaN);
export const avgVol = (bars: Bar[], n = 20) => (bars.length >= 1 ? bars.slice(-n).reduce((a, b) => a + b.v, 0) / Math.min(n, bars.length) : 0);
