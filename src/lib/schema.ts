// Postgres schema (works on Neon and PGlite). Idempotent.
export const SCHEMA = `
create table if not exists kv (k text primary key, v jsonb not null, updated_at timestamptz default now());
create table if not exists news_items (
  id bigserial primary key, source text not null, source_kind text not null, external_id text,
  headline text not null, url text not null, summary text, tickers text[] default '{}',
  published_at timestamptz not null, fetched_at timestamptz default now(), dedupe_key text not null,
  duplicate_of bigint, analyzed boolean default false,
  unique (dedupe_key)
);
create index if not exists news_pub on news_items (published_at desc);
create table if not exists events (
  id bigserial primary key, news_id bigint references news_items(id), scope text, direction text,
  sectors jsonb, tickers_named text[] default '{}', tickers_inferred text[] default '{}',
  materiality real, novelty real, surprise real, confidence real, horizon_ok boolean,
  source_trust real, event_score real, category text, one_line_reason text, summary text,
  created_at timestamptz default now(), outcome text default 'pending'
);
create table if not exists sector_signals (
  id bigserial primary key, event_id bigint references events(id), sector text, etf text, direction text,
  score real, parts jsonb, note text, created_at timestamptz default now()
);
create table if not exists candidates (
  id bigserial primary key, event_id bigint references events(id), ticker text, side text,
  stock_score real, parts jsonb, eligible boolean, reject_reason text, created_at timestamptz default now()
);
create table if not exists decisions (
  id bigserial primary key, event_id bigint, ticker text, side text, event_score real, sector_score real,
  stock_score real, trade_score real, threshold real, decision text, reason text, plan jsonb, checks jsonb,
  created_at timestamptz default now()
);
create table if not exists skipped_ideas (
  id bigserial primary key, event_id bigint, news_id bigint, ticker text, headline text, url text,
  gate text, reason text, scores jsonb, created_at timestamptz default now()
);
create table if not exists trades (
  id bigserial primary key, ticker text not null, name text, sector text, side text not null,
  status text not null default 'PENDING', news_id bigint not null, event_id bigint not null,
  decision_id bigint, qty int, entry numeric, exit numeric, stop numeric, target numeric,
  opened_at timestamptz, closed_at timestamptz, entry_day date, hard_exit_day date,
  exit_reason text, pnl numeric default 0, pnl_pct numeric default 0, size_pct real,
  scores jsonb, plan jsonb, checks jsonb, why text, trade_score real,
  source text, category text, high_water numeric, breakeven_set boolean default false,
  entry_order_id text, bracket_order_ids jsonb default '[]', client_order_id text unique,
  created_at timestamptz default now()
);
create table if not exists orders (
  id text primary key, client_order_id text, trade_id bigint, symbol text, side text, type text, qty numeric,
  filled_qty numeric, filled_avg_price numeric, status text, order_class text, submitted_at timestamptz,
  filled_at timestamptz, raw jsonb
);
create table if not exists fills (
  id text primary key, order_id text, trade_id bigint, symbol text, side text, qty numeric, price numeric, at timestamptz
);
create table if not exists positions (
  symbol text primary key, side text, qty numeric, avg numeric, last numeric, market_value numeric, trade_id bigint, updated_at timestamptz default now()
);
create table if not exists source_trust (
  source text not null, category text not null default '*', prior real not null, learned real not null,
  closed int default 0, wins int default 0, losses int default 0, primary key (source, category)
);
create table if not exists trust_updates (
  id bigserial primary key, source text, category text, before real, after real, outcome real, trade_id bigint, note text, at timestamptz default now()
);
create table if not exists emails_in (
  id bigserial primary key, message_id text unique, from_addr text, subject text, body text, received_at timestamptz,
  sender_ok boolean, auth_ok boolean, action text, summary text, processed boolean default false
);
create table if not exists emails_out (
  id bigserial primary key, to_addr text, subject text, html text, pdf_attached boolean default false, kind text,
  report_date date, status text, error text, sent_at timestamptz default now()
);
create table if not exists config_history (
  id bigserial primary key, key text, old_value jsonb, new_value jsonb, source text, email_id bigint, note text, at timestamptz default now(), acknowledged boolean default false
);
create table if not exists daily_costs (
  date date primary key, llm_usd numeric default 0, hosting_usd numeric default 0, tokens_in bigint default 0, tokens_out bigint default 0, calls int default 0
);
create table if not exists llm_calls (
  id bigserial primary key, at timestamptz default now(), agent text, provider text, model text, tokens_in int, tokens_out int, cost_usd numeric, ok boolean, error text
);
create table if not exists daily_snapshots (
  date date primary key, equity numeric, cash numeric, long_mv numeric, short_mv numeric, day_pnl numeric, spy_close numeric, raw jsonb
);
create table if not exists equity_points (t timestamptz primary key, equity numeric not null);
create table if not exists agent_logs (
  id bigserial primary key, at timestamptz default now(), agent text, level text, msg text, data jsonb
);
create table if not exists agent_events (
  id bigserial primary key, agent text not null, status text not null, started_at timestamptz default now(),
  ended_at timestamptz, item_id text, summary text, handoff_to text, handoff_label text, payload_ref text
);
create index if not exists ae_agent on agent_events (agent, id desc);
create table if not exists trade_explanations (
  trade_id bigint primary key, why text, summary text, score_json jsonb, timeline jsonb, sector_context jsonb
);
create table if not exists trade_timeline (
  id bigserial primary key, trade_id bigint, step text, agent text, at timestamptz default now(), note text
);
create table if not exists heartbeats (agent text primary key, at timestamptz default now(), note text);
create table if not exists locks (name text primary key, until timestamptz not null);
`;
