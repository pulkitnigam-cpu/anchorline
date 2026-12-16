export const TZ = "America/New_York";
export function etDate(d: Date | string | number = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}
export function etHM(d: Date | string | number = new Date()): { h: number; m: number } {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(d));
  return { h: Number(p.find((x) => x.type === "hour")!.value) % 24, m: Number(p.find((x) => x.type === "minute")!.value) };
}
export const istString = (d: Date | string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)) + " IST";
export const minutes = (a: Date | string | number, b: Date | string | number) => (new Date(a).getTime() - new Date(b).getTime()) / 60000;

/** Day-of-hold counting entry day = day 1, using the broker calendar (list of ISO trading dates, ascending). */
export function dayOfHold(entryDay: string, today: string, tradingDays: string[]): number {
  const i = tradingDays.indexOf(entryDay); const j = tradingDays.indexOf(today);
  if (i < 0 || j < 0) return Math.max(1, Math.round((Date.parse(today) - Date.parse(entryDay)) / 86400000) + 1);
  return j - i + 1;
}
/** The trading day on which the position must be flat by close (entry day = day 1). */
export function hardExitDay(entryDay: string, maxDays: number, tradingDays: string[]): string {
  const i = tradingDays.indexOf(entryDay);
  return tradingDays[Math.min(tradingDays.length - 1, (i < 0 ? 0 : i) + maxDays - 1)] ?? entryDay;
}
/** A DATE column as YYYY-MM-DD, whether the driver returned a string or a Date at UTC midnight. */
export function ymd(v: unknown): string {
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return String(v ?? "").slice(0, 10);
}
