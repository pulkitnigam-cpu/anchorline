// Market session info from Alpaca's clock + calendar (never hard-coded hours or dates). All times America/New_York.
import { alpaca } from "./alpaca";
import { kvGet, kvSet } from "./db";
import { etDate } from "./time";

export interface Session {
  now: Date; isOpen: boolean; today: string; isTradingDay: boolean; openAt: Date | null; closeAt: Date | null; nextOpen: Date; nextClose: Date;
  minutesSinceOpen: number | null; minutesToClose: number | null; minutesToNextOpen: number; tradingDays: string[];
}
const toUtc = (date: string, hm: string) => { // calendar gives ET wall-clock times; resolve to UTC using the real ET offset on that date (DST-safe)
  const [y, m, d] = date.split("-").map(Number); const [h, mi] = hm.split(":").map(Number);
  const t = Date.UTC(y, m - 1, d, h, mi);
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(t));
  const g = (k: string) => Number(p.find((x) => x.type === k)!.value);
  const shown = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(t - (shown - t));
};
export async function getSession(): Promise<Session> {
  const [clock, cal] = await Promise.all([alpaca.clock(), tradingCalendar()]);
  const now = new Date(clock.timestamp); const today = etDate(now);
  const day = cal.find((d) => d.date === today);
  const openAt = day ? toUtc(day.date, day.open) : null, closeAt = day ? toUtc(day.date, day.close) : null;
  const mSince = openAt ? (now.getTime() - openAt.getTime()) / 60000 : null, mToClose = closeAt ? (closeAt.getTime() - now.getTime()) / 60000 : null;
  return { now, isOpen: clock.is_open, today, isTradingDay: !!day, openAt, closeAt, nextOpen: new Date(clock.next_open), nextClose: new Date(clock.next_close), minutesSinceOpen: mSince, minutesToClose: mToClose, minutesToNextOpen: (new Date(clock.next_open).getTime() - now.getTime()) / 60000, tradingDays: cal.map((d) => d.date) };
}
export async function tradingCalendar() {
  const ck = "calendar"; const hit = await kvGet<{ at: number; v: { date: string; open: string; close: string }[] }>(ck);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.v;
  const from = new Date(Date.now() - 20 * 86400e3).toISOString().slice(0, 10), to = new Date(Date.now() + 25 * 86400e3).toISOString().slice(0, 10);
  const v = await alpaca.calendar(from, to); await kvSet(ck, { at: Date.now(), v }); return v;
}
