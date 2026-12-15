import { assertPaperOnly, DATA_URL, PAPER_BASE_URL, redact, env } from "./env";
import type { Bar } from "./indicators";

export class AlpacaError extends Error { constructor(public status: number, msg: string) { super(msg); } }

function headers() {
  assertPaperOnly(); // H1: runs before EVERY call
  return { "APCA-API-KEY-ID": env("ALPACA_API_KEY_ID"), "APCA-API-SECRET-KEY": env("ALPACA_API_SECRET_KEY"), "content-type": "application/json" };
}
async function call<T>(base: string, path: string, init: RequestInit & { query?: Record<string, string | number | undefined> } = {}, tries = 3): Promise<T> {
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { ...headers(), ...(init.headers ?? {}) }, signal: AbortSignal.timeout(20000), cache: "no-store" });
      if (r.status === 429 || r.status >= 500) { last = new AlpacaError(r.status, `Alpaca ${r.status}`); await new Promise((s) => setTimeout(s, 500 * (i + 1))); continue; }
      const text = await r.text();
      if (!r.ok) throw new AlpacaError(r.status, redact(`Alpaca ${r.status} ${path}: ${text.slice(0, 300)}`));
      return (text ? JSON.parse(text) : {}) as T;
    } catch (e) { last = e; if (e instanceof AlpacaError && e.status < 500 && e.status !== 429) throw e; await new Promise((s) => setTimeout(s, 400 * (i + 1))); }
  }
  throw last instanceof Error ? new Error(redact(last.message)) : new Error("Alpaca request failed");
}
const trade = <T>(path: string, init?: Parameters<typeof call>[2]) => call<T>(PAPER_BASE_URL, path, init as any);
const mdata = <T>(path: string, query?: Record<string, string | number | undefined>) => call<T>(DATA_URL, path, { query });

export interface Clock { is_open: boolean; next_open: string; next_close: string; timestamp: string }
export interface CalendarDay { date: string; open: string; close: string }
export interface AlpacaAccount { equity: string; last_equity: string; cash: string; long_market_value: string; short_market_value: string; buying_power: string; status: string; trading_blocked: boolean }
export interface AlpacaPosition { symbol: string; qty: string; side: "long" | "short"; avg_entry_price: string; current_price: string; market_value: string; unrealized_pl: string; unrealized_plpc: string; change_today: string }
export interface AlpacaOrder { id: string; client_order_id: string; symbol: string; side: string; type: string; qty: string; filled_qty: string; filled_avg_price: string | null; status: string; order_class: string; submitted_at: string; filled_at: string | null; legs?: AlpacaOrder[]; limit_price?: string; stop_price?: string; parent_order_id?: string | null }
export interface AlpacaAsset { symbol: string; name: string; status: string; tradable: boolean; shortable: boolean; easy_to_borrow: boolean; fractionable: boolean }
export interface Snapshot { latestTrade?: { p: number; t: string }; latestQuote?: { ap: number; bp: number; t: string }; dailyBar?: { o: number; h: number; l: number; c: number; v: number; t: string }; prevDailyBar?: { o: number; h: number; l: number; c: number; v: number; t: string } }

export const alpaca = {
  clock: () => trade<Clock>("/v2/clock"),
  calendar: (start: string, end: string) => trade<CalendarDay[]>("/v2/calendar", { query: { start, end } }),
  account: () => trade<AlpacaAccount>("/v2/account"),
  positions: () => trade<AlpacaPosition[]>("/v2/positions"),
  orders: (status: "open" | "closed" | "all" = "all", limit = 200, after?: string) => trade<AlpacaOrder[]>("/v2/orders", { query: { status, limit, nested: "true", direction: "desc", after } }),
  order: (id: string) => trade<AlpacaOrder>(`/v2/orders/${id}`, { query: { nested: "true" } as any }),
  orderByClientId: (cid: string) => trade<AlpacaOrder>("/v2/orders:by_client_order_id", { query: { client_order_id: cid } }).catch((e) => { if (e instanceof AlpacaError && e.status === 404) return null; throw e; }),
  submitOrder: (body: Record<string, unknown>) => trade<AlpacaOrder>("/v2/orders", { method: "POST", body: JSON.stringify(body) }),
  cancelOrder: (id: string) => trade<unknown>(`/v2/orders/${id}`, { method: "DELETE" }).catch((e) => { if (e instanceof AlpacaError && (e.status === 404 || e.status === 422)) return null; throw e; }),
  replaceOrder: (id: string, body: Record<string, unknown>) => trade<AlpacaOrder>(`/v2/orders/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  closePosition: (symbol: string) => trade<AlpacaOrder>(`/v2/positions/${encodeURIComponent(symbol)}`, { method: "DELETE" }),
  asset: (symbol: string) => trade<AlpacaAsset>(`/v2/assets/${encodeURIComponent(symbol)}`),
  async bars(symbols: string[], timeframe: string, start: string, end?: string, limit = 1000): Promise<Record<string, Bar[]>> {
    const out: Record<string, Bar[]> = {}; let token: string | undefined;
    do {
      const r = await mdata<{ bars: Record<string, any[]> | null; next_page_token?: string | null }>("/v2/stocks/bars", { symbols: symbols.join(","), timeframe, start, end, limit, feed: env("ALPACA_DATA_FEED", "iex"), adjustment: "split", page_token: token });
      for (const [s, arr] of Object.entries(r.bars ?? {})) (out[s] ??= []).push(...arr.map((b) => ({ t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v })));
      token = r.next_page_token ?? undefined;
    } while (token);
    return out;
  },
  async snapshots(symbols: string[]): Promise<Record<string, Snapshot>> {
    if (!symbols.length) return {};
    return mdata<Record<string, Snapshot>>("/v2/stocks/snapshots", { symbols: symbols.join(","), feed: env("ALPACA_DATA_FEED", "iex") });
  },
  async news(limit = 50, symbols?: string[], start?: string): Promise<{ id: number; headline: string; summary: string; url: string; source: string; symbols: string[]; created_at: string }[]> {
    const r = await mdata<{ news: any[] }>("/v1beta1/news", { limit, symbols: symbols?.join(","), start, sort: "desc", include_content: "false" });
    return r.news ?? [];
  },
};
export const mid = (s?: Snapshot) => (s?.latestQuote && s.latestQuote.ap > 0 && s.latestQuote.bp > 0 ? (s.latestQuote.ap + s.latestQuote.bp) / 2 : s?.latestTrade?.p ?? s?.dailyBar?.c ?? NaN);
export const spreadPct = (s?: Snapshot) => (s?.latestQuote && s.latestQuote.ap > 0 && s.latestQuote.bp > 0 ? ((s.latestQuote.ap - s.latestQuote.bp) / ((s.latestQuote.ap + s.latestQuote.bp) / 2)) * 100 : NaN);
