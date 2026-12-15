// Shared types = the contract between the backend agents/API routes and the dashboard.
export type Side = "LONG" | "SHORT";
export type Direction = "POSITIVE" | "NEGATIVE" | "NEUTRAL";
export type Scope = "MACRO" | "SECTOR" | "COMPANY";
export type TradeStatus = "OPEN" | "CLOSED";
export type ExitReason = "target" | "stop" | "time" | "thesis" | "no_follow_through" | "squeeze" | "manual" | null;
export type AgentName =
  | "ingest" | "analyst" | "sector" | "stock" | "risk" | "executor"
  | "manager" | "learner" | "reporter" | "mail";
export type AgentStatus = "idle" | "running" | "done" | "failed" | "blocked";

export interface Scores {
  event: number; sector: number; stock: number; trade: number;
  eventParts: Record<string, number>; sectorParts: Record<string, number>; stockParts: Record<string, number>;
}
export interface NewsRef {
  id: number; headline: string; source: string; sourceKind: string; url: string;
  publishedAt: string; trust: number; summary: string; scope?: Scope; direction?: Direction;
  corroboration?: { source: string; url: string }[];
}
export interface PricePlan {
  entry: number; stop: number; target: number; qty: number; sizePct: number; sizeUsd: number;
  r: number; rewardRisk: number; lastExitDay: string; riskUsd: number;
}
export interface RiskCheck { id: string; label: string; passed: boolean; detail: string }
export interface TimelineStep { step: string; agent: AgentName | "news"; at: string; note?: string }
export interface TradeRow {
  id: number; ticker: string; name?: string; sector: string; side: Side; status: TradeStatus;
  openedAt: string; closedAt: string | null; qty: number; entry: number; exit: number | null; last?: number | null;
  pnl: number; pnlPct: number; daysHeld: number; dayOfHold: number; exitReason: ExitReason;
  headline: string; source: string; newsUrl: string; tradeScore: number; stop: number | null; target: number | null;
  sizePct: number;
}
export interface TradeDetail extends TradeRow {
  why: string; news: NewsRef; scores: Scores; plan: PricePlan; checks: RiskCheck[]; timeline: TimelineStep[];
  sectorContext: { etf: string; etfReturnPct: number; spyReturnPct: number; note: string };
  learning?: { source: string; before: number; after: number; note: string } | null;
  alpacaOrderIds: string[]; fills: { t: string; side: string; qty: number; price: number }[];
}
export interface Position {
  ticker: string; sector: string; side: Side; qty: number; avg: number; last: number; dayChangePct: number;
  pnl: number; pnlPct: number; pctOfPortfolio: number; dayOfHold: number; maxDays: number;
  stop: number | null; target: number | null; tradeId: number | null; spark: number[];
}
export interface SectorTile { sector: string; etf: string; price: number; changePct: number; spark: number[] }
export interface Account {
  equity: number; cash: number; startEquity: number; dayPnl: number; dayPnlPct: number;
  totalPnl: number; totalPnlPct: number; cashPct: number; grossExposurePct: number;
  largestPositionPct: number; shortBookPct: number; winRate: number | null; completed: number; target: number;
}
export interface DashboardData {
  asOf: string; demo?: boolean;
  market: { isOpen: boolean; nextOpen: string; nextClose: string; label: string };
  system: { status: "RUNNING" | "DEGRADED" | "STALE"; lastHeartbeat: string | null; llm: string };
  account: Account;
  equityCurve: { t: string; equity: number }[];
  dailyPnl: { d: string; pnl: number }[];
  allocation: { sector: string; pct: number }[];
  sectors: SectorTile[];
  indices: { sym: string; price: number; changePct: number }[];
  positions: Position[];
  recentTrades: TradeRow[];
  bestTrade: TradeRow | null; worstTrade: TradeRow | null;
  quietBanner: string | null;
  statusParagraph: string;
  funnel: { news: number; events: number; sectorChecks: number; stockPicks: number; trades: number };
}
export interface NewsCard {
  id: number; headline: string; source: string; trust: number; publishedAt: string; url: string;
  scope: Scope | null; direction: Direction | null; eventScore: number | null; sectors: string[];
  outcome: string; // "Traded AAPL" | "Skipped: priced in" | "Pending analysis"
  tradeId: number | null; tickers: string[];
}
export interface TickerItem { kind: "news" | "quote"; text: string; sym?: string; changePct?: number; url?: string; at?: string; direction?: Direction | null }
export interface AgentEvent {
  id: number; agent: AgentName; status: AgentStatus; startedAt: string; endedAt: string | null;
  itemId: string | null; summary: string | null; handoff?: { to: AgentName; label: string } | null;
}
export interface AgentStat { agent: AgentName; status: AgentStatus; processedToday: number; lastRun: string | null; nextRunInSec: number | null; lastSummary: string | null }
export interface CostEstimate {
  model: string; pilotDays: number; targetTrades: number; priceIn: number; priceOut: number;
  units: { label: string; usd: number; basis: "measured" | "assumed" }[];
  scenarios: { label: string; headlinesPerDay: number; llmUsd: number; hostingUsd: number; totalUsd: number; perTradeUsd: number; perDayUsd: number }[];
  notes: string[];
}
export interface CostsData {
  estimate?: CostEstimate;
  days: { date: string; llmUsd: number; hostingUsd: number; totalUsd: number; tokensIn: number; tokensOut: number; calls: number }[];
  cumulativeUsd: number; costPerTrade: number | null; apiErrors: number;
  heartbeats: { agent: AgentName; at: string | null }[];
  configHistory: { at: string; key: string; from: unknown; to: unknown; source: string }[];
  emails: { dir: "in" | "out"; at: string; party: string; subject: string; status: string }[];
  db: { sizeMb: number | null; limitMb: number };
}
export interface TrustRow { source: string; category: string | null; prior: number; learned: number; closed: number; wins: number; losses: number; history: number[] }
export interface LearningData { sources: TrustRow[]; log: { at: string; line: string }[] }

// ---- additional API shapes ----
export type View = "karthik" | "family" | "anand";
export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface ChartData {
  symbol: string; tf: "1D" | "5D" | "1M"; candles: Candle[];
  markers: { time: number; side: "BUY" | "SELL" | "SHORT" | "COVER"; price: number; tradeId: number | null }[];
  lines: { kind: "entry" | "stop" | "target"; price: number }[];
}
export interface OrderRow { id: string; symbol: string; side: string; type: string; qty: number; filledQty: number; avgPrice: number | null; status: string; orderClass: string | null; submittedAt: string; filledAt: string | null; tradeId: number | null }
export interface SkippedRow { id: number; at: string; ticker: string | null; headline: string; url: string; gate: string; reason: string; eventScore: number | null }
export interface WorkflowData {
  agents: AgentStat[]; recent: AgentEvent[]; lastEventId: number;
  funnel: DashboardData["funnel"]; schedule: { label: string; at: string | null }[];
}
export interface RubricsView { rubrics: Record<string, unknown>; learnedTrust: { source: string; prior: number; learned: number }[]; markdown: string; pdfAvailable: boolean }
export interface TradeFilters { from?: string; to?: string; sector?: string; ticker?: string; result?: "win" | "loss"; source?: string; status?: "open" | "closed"; q?: string; sort?: string; dir?: "asc" | "desc"; role?: View }

// Every API route calls these (src/lib/data.ts picks demo vs real implementation).
export interface DataApi {
  getDashboard(view: View): Promise<DashboardData>;
  getTrades(f: TradeFilters): Promise<TradeRow[]>;
  getTrade(id: number): Promise<TradeDetail | null>;
  getNews(limit: number): Promise<NewsCard[]>;
  getTicker(): Promise<TickerItem[]>;
  getAgentEvents(sinceId: number): Promise<{ events: AgentEvent[]; stats: AgentStat[]; lastId: number }>;
  getWorkflow(): Promise<WorkflowData>;
  getChart(symbol: string, tf: ChartData["tf"], tradeId?: number): Promise<ChartData>;
  getOrders(): Promise<OrderRow[]>;
  getSkipped(): Promise<SkippedRow[]>;
  getCosts(): Promise<CostsData>;
  getLearning(): Promise<LearningData>;
  getRubrics(): Promise<RubricsView>;
  getHealth(): Promise<{ ok: boolean; checks: Record<string, string>; at: string }>;
}
