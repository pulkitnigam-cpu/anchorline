# PART 2 — SCORING RUBRICS (authoritative; mirrors `config/rubrics.yaml`)

How the system decides which news to act on, which sector to look at, which stock to buy or short, how much, at what price, and when to exit. Every component score, weight and final number is **saved with the trade** and shown in the dashboard's trade drawer. **Scale for every score: 0 = no reason to act, 50 = neutral, 100 = as strong as it gets.**

## 2.1 The decision funnel
| Gate | Question | Score | Pass mark |
|---|---|---|---|
| 0 Source check | Is the source trusted enough? | Source trust 0–1 | ≥ 1 source with trust ≥ 0.60 |
| 1 Event | Is the news important, new, surprising, credible? | Event Score 0–100 | ≥ 60 |
| 2 Sector | Is the sector really moving the way the news says, and not already priced in? | Sector Score 0–100 | ≥ 55 (for company-only news: tie-breaker, not a gate; sector score < 40 caps size at the lowest tier) |
| 3 Stock | Which company is hit first and hardest; is its chart healthy? | Stock Score 0–100 | ≥ 60 |
| 4 Trade | Do all three justify putting money in? | Trade Score 0–100 | long ≥ 65 (never < 55); short ≥ 70 (never < 60) |
| 5 Risk Officer | Does the order obey every hard rule? | Pass / Block | all checks pass |

**Direction:** Good news → BUY the best-scoring stock(s) if long gates pass. Bad news → SELL any long held in it; then, if all SHORT gates pass (2.9–2.11), SELL SHORT the best-scoring weak stock; otherwise no trade. Mixed/unclear → no trade (log `skipped: unclear direction`). Old/already priced in → no trade (log `skipped: priced in`). **Funnel and agents are identical for long and short; only the direction of the checks flips, and shorts get extra guards, smaller sizes and a higher bar.**

**Hard rules above every score:** paper account only; a specific news event behind every position; sold within 3 trading days (entry day = day 1); no stock above 10% of the portfolio (long OR short, absolute value); long MV + short MV ≤ 95% of equity (no margin leverage, cash never runs out); written checkable reason for every trade; no trade when data is missing or unclear.

**Sectors (ETF proxies are SIGNALS ONLY, never traded; benchmark SPY):** Technology XLK · Financials XLF · Health Care XLV · Energy XLE · Industrials XLI · Materials XLB · Utilities XLU · Consumer Discretionary XLY · Real Estate XLRE · Communication Services XLC · Consumer Staples XLP.

## 2.2 Gate 0 — source trust (starting values; they are learned, see 2.13)
| Source type | Start trust | Can trigger a trade alone? |
|---|---|---|
| SEC EDGAR filings (8-K, 10-Q, 10-K, Form 4, S-1) | 0.90 | yes |
| Official macro releases (Fed, BLS, BEA, Treasury, EIA) | 0.90 | yes |
| Company press releases / IR feeds | 0.80 | yes |
| Alpaca News API | 0.70 | yes |
| Major financial RSS (Reuters, CNBC, MarketWatch, Yahoo Finance) | 0.65 | yes |
| Aggregators, blogs, social | 0.30 | **no** — corroboration only |

Syndicated copies of one story count as ONE event. A source whose learned trust falls below 0.40 can no longer be the sole trigger.

## 2.3 Gate 1 — Event Score
`EventScore = 0.35·Materiality + 0.20·Surprise + 0.20·Novelty + 0.15·(SourceTrust×100) + 0.10·Confidence`

| Component | 90–100 | 70–89 | 50–69 | 30–49 | 0–29 |
|---|---|---|---|---|---|
| **Materiality** (35%) effect on sales/profit/valuation | Transformational: takeover, lead-drug approval/rejection, going-concern/bankruptcy, guidance change > 10%, major macro shock | Major: EPS surprise > 10%, contract > 5% of revenue, big-bank rating change with large target move | Moderate: new product, partnership, mid contract, management change | Minor: small announcement, routine filing with new detail | Noise |
| **Surprise** (20%) vs expectations | Completely unexpected / > 3× usual move | Large miss/beat vs consensus | Moderate difference | Slight difference | In line / already guided |
| **Novelty** (20%) | < 30 min old first report (or filing just published) | 30 min–2 h | 2–6 h | 6–24 h | > 24 h or a rehash |
| **Source trust** (15%) | trust ≥ 0.90 | 0.70–0.89 | 0.50–0.69 | 0.30–0.49 | < 0.30 |
| **Confidence** (10%) | ≥ 2 independent trusted sources agree, clear numeric facts | one trusted source, clear facts | clear but one mid-trust source | vague / rumour-like | speculation |

Novelty by age (yaml): < 30 min = 100; 30–120 min = 85; 120–360 = 65; 360–1440 = 40; > 1440 = 15. **Also required:** impact must plausibly play out in 1–3 trading days (horizon check). Score the news as written, not as hoped.

**Scope classification:** MACRO (rates, inflation, jobs, oil, tariffs, geopolitics, policy) → Sector Strategist; SECTOR (industry-wide regulation, commodity move, peer read-across) → Sector Strategist, then best stocks inside; COMPANY (earnings, filings, deals, product news, upgrades) → Stock Selector directly, sector as context.

## 2.4 Gate 2 — Sector Score (long)
`SectorScore = 0.40·NewsAlignment + 0.25·PriceConfirmation + 0.20·RelativeStrength + 0.15·Breadth`
- **News alignment:** the Event Score if the news points the intended trade direction; 0 if opposite.
- **Price confirmation:** D = sector-ETF return since the news (or pre-market) minus SPY return, in the trade direction. D < −1.0% → 0; −1.0…+0.25% → 0…30; +0.25…+1.5% → 60…100 (best zone); +1.5…+3.0% → 70 falling to 40 (late); > +3.0% → 30 (priced in).
- **Relative strength:** RS = 0.6·(ETF 5-day − SPY 5-day) + 0.4·(ETF 20-day − SPY 20-day), percentage points, trade direction. Score = 50 + 10·RS, clipped 0–100.
- **Breadth:** share of the sector's top 15–25 stocks moving in the trade direction today × 100.
- **Pass mark 55.**

**Macro → sector starting guide (analyst may override with written reason):** rates ↑ → Financials+; Real Estate, Utilities, high-growth Tech −. Rates ↓/dovish → Real Estate, Utilities, Tech, Consumer Disc. +; Financials −. Oil ↑ → Energy +; Consumer Disc. (airlines/travel), transport −. Oil ↓ → Consumer Disc., Industrials +; Energy −. Strong jobs/consumer data → Consumer Disc., Financials +. Weak jobs/recession fear → Staples, Utilities, Health Care +; Consumer Disc., Industrials, Financials −. Tariffs/trade → domestic-focused names +; Industrials, Materials, import-heavy Tech/Consumer −. Drug pricing/FDA/health policy → Health Care, depends on direction.

## 2.5 Gate 3 — Stock Score (long)
`StockScore = 0.30·Exposure + 0.20·Momentum + 0.15·RelStrength + 0.15·Liquidity + 0.10·NotPricedIn + 0.10·RiskFit`
| Component | Rule | Points |
|---|---|---|
| **Exposure** | share of revenue/profit hit by the news | company is the subject 100; > 50% of revenue 85; 20–50% 65; 5–20% 40; < 5% 15 |
| **Momentum** | add, clip 0–100 | price > 20-day avg +25; 5-day return 0…+5% → +0…+25 linear (above +5% adds nothing, chasing); 20-day return > 0 +20; volume vs 20-day avg ≥ 1.5× +20 (1.0–1.5× +10); RSI(14) 40–70 +10; RSI > 80 −30 |
| **Relative strength** | stock 20-day return − sector ETF 20-day return (RS, points) | 50 + 5·RS, clip 0–100 |
| **Liquidity** | avg daily volume and spread; price must be > $5 | > 5M sh & spread < 0.05% = 100; 2–5M 70; 1–2M 40; < 1M or price < $5 = reject |
| **Not priced in** | R = move since news ÷ expected move (Materiality/100 × 8%) | R < 0.25 100; 0.25–0.5 75; 0.5–1.0 40; > 1.0 10 |
| **Risk fit** | ATR(14) % of price; earnings date | ATR 1–3% 100; 3–5% 70; 5–8% 40; > 8% reject; earnings inside holding window (unless earnings ARE the news) 0 |

**Pass mark 60.** Take the top 1–2 per event; max **2 new positions per sector** at once. For sector-wide news candidates are the sector's top constituents; for company news, the named company (plus a close peer if it reads across). The Stock Selector writes 1–2 sentences: what part of the business is touched, why this company over peers, what in the chart supports/weakens it.

## 2.6 Gate 4 — Trade Score, sizing, pace
`TradeScore = 0.40·Event + 0.25·Sector + 0.35·Stock`
| Long Trade Score | Decision | Size (% of portfolio) |
|---|---|---|
| < 55 | never (absolute floor) | – |
| 55 to < entry threshold | no trade | – |
| 65–74 | enter, low conviction | 4% |
| 75–84 | enter, good conviction | 6% |
| ≥ 85 | enter, high conviction | 8% (hard cap 10%) |

Final size = min(tier size, risk-based size = 0.5% of equity ÷ stop distance). Whole-share orders. Total exposure (long + short) stays ≤ 95% of equity. No margin leverage.

**20-completed-trades pace:** on pace → entry threshold 65. Behind by k trades → threshold = max(55, 65 − 2k) **and** widen the search (more sources, more stocks per sector, smaller sizes so more fit under caps). Still short of quality ideas → **do NOT trade**; report the shortfall honestly. Too late for a new trade to close before the pilot ends (if `pilot_end` is set) → do not open. **A trade without a real news reason is worse than no trade; the floor of 55 and the verified-news-event rule are never relaxed.**

## 2.7 Portfolio-level limits
One stock 10% hard cap (long or short, absolute), 8% long target max · One sector 25% (long + short together) · Open positions ≤ 10 · Total exposure (long + short) ≤ 95% · New money per day ≤ 30% · Cash buffer ≥ 5% · If down 3% on the day: no new entries until next day.

## 2.8 Price Plan (long): entry, stop, target, management
Every trade gets a Price Plan **before** an order is sent: the Stock Selector proposes, the Risk Officer checks, the Executor places ONE **bracket order** (entry + stop + target) so stop and target live at the broker.

**Entry — where do we catch the stock?**
- Reference price **P0** = last price when the idea was approved. Decide ~60 min before the open; place the order ~5 min after the open with live quotes. Live price = mid of bid/ask.
- **Gap check:** gap vs previous close in trade direction; > +3% → SKIP (priced in); +1.5…+3% → half size. **Spread** > 0.30% → SKIP.
- **Entry order:** BUY LIMIT at `min(live × 1.002, P0 × 1.01)` — never chase > 1% above reference.
- **If not filled:** cancel after 15 min and re-check once; cancel for good 45 min after the open. Intraday news: same 15-min rule; no new entries in the last 90 min of the session.
- **Quantity:** whole shares = floor(size$ ÷ entry limit); **minimum position $1,000**. (Alpaca does not allow bracket orders with fractional/notional orders.)

**Stop — where we admit we were wrong:** stop% = clamp(1.5 × ATR14%, 1.5%, 4.0%); S = entry × (1 − stop%); stop-market. R = entry − S. Dollar risk (shares × R) ≤ 0.5% of equity, else shrink.

**Target:** T = entry + m × R, m = 1.5 (score 65–74), 2.0 (75–84), 2.5 (≥ 85). Capped at +8% above entry and at 4 × ATR%. After caps, reward:risk must be ≥ 1.5, else SKIP.

**Manage:** re-centre stop/target if the fill differs from plan by > 0.2%; partial fill accepted (legs resize), cancel the unfilled rest after 15 min. At +1R → stop to break-even (entry + 0.1%); after that trail 0.5R below the high (never below break-even). **Close of day 2:** sell if gain < +0.5R. **Day 3:** begin exiting 15 min after the open unless > +1R with trailing stop; forced sweep 60 min before the close; confirm flat 30 min before the close. No position ever survives day 3.

**Exit rules (first to trigger wins):** 1 stop-loss (broker-held) · 2 take-profit (broker-held) · 3 break-even/trailing · 4 thesis broken (contradicting news, or sector turns sharply against SPY) · 5 no follow-through (day-2 close) · 6 hard time exit (day 3).

**Worked price plan (invented):** XBIO, Trade Score 80.4 (m = 2.0). Prev close $49.20, P0 $49.80, live $49.90, ATR 3%. Gap +1.4% OK. Entry limit = min(49.90×1.002 = 50.00, 49.80×1.01 = 50.30) = **$50.00**. Stop% = min(4.5%, 4%) = 4% → **S = $48.00**, R = $2.00. **T = 50 + 2×2 = $54.00** (+8%, equals the cap). Size 6% = $6,000 → 120 shares; dollar risk $240 (0.24%). At $52.00 (+1R) stop → $50.05, then trail $1.00 under the high; day-2 close sell if < $51.00; out by day-3 close.

## 2.9 SHORTING (bad news) — what changes
| Item | Long | Short |
|---|---|---|
| Event Score | direction POSITIVE | **same formula**, direction NEGATIVE |
| Sector Score | sector ETF rising vs SPY confirms | sector ETF **falling** vs SPY confirms; priced in if already down > 3% vs SPY |
| Stock Score | strength, momentum up | **weakness**, momentum down, plus borrow & squeeze checks |
| Trade Score entry | 65 (floor 55) | **70 (floor 60)** |
| Size | 4/6/8% | **3/4/5%** |
| Stop / target | stop below, target above | stop **above**, target **below** |
| Which stock | best exposure & strength | most exposed to the bad news and already weakening, but not collapsing |

**Short eligibility — ALL must be true or reject:** Alpaca asset `shortable` AND easy-to-borrow (ETB only; no borrow fee) · price ≥ $10 · avg daily dollar volume ≥ $50M · **not already down > 10% today** (chasing / short-sale price restrictions) · **squeeze guard:** not up > 25% in last 20 days and no heavy-volume surge upward today · **no earnings inside the holding window** (unless earnings ARE the news) · ATR(14) ≤ 6% of price · **no long position in the same stock**.

**Sector Score (short):** news alignment = Event Score of NEGATIVE news; price confirmation D = SPY return − sector-ETF return since news (same bands; > +3% = priced in); RS = 0.6·(SPY 5d − ETF 5d) + 0.4·(SPY 20d − ETF 20d), score 50 + 10·RS clip 0–100; breadth = share of sector's top stocks FALLING today × 100. Weights unchanged. Pass 55.

## 2.10 Stock Score for a short
Weights unchanged (0.30 Exposure, 0.20 Momentum, 0.15 Relative weakness, 0.15 Liquidity, 0.10 Not priced in, 0.10 Risk fit). Pass 60.
- **Exposure:** same table as long.
- **Momentum (clip 0–100):** price < 20-day avg +25; 5-day return 0…−5% → +0…+25 linear (falls beyond −5% add nothing); 20-day return < 0 +20; volume ≥ 1.5× +20 (1.0–1.5× +10); RSI(14) 30–60 +10; **RSI < 20 (oversold, bounce risk) −30**.
- **Relative weakness:** 50 + 5 × (sector ETF 20d return − stock 20d return), clip 0–100.
- **Liquidity:** > 5M sh & spread < 0.05% = 100; 2–5M 70; 1–2M 40; failing eligibility = reject.
- **Not priced in:** R = fall since news ÷ expected move; < 0.25 100; 0.25–0.5 75; 0.5–1.0 40; > 1.0 10.
- **Risk fit:** ATR 1–2.5% 100; 2.5–4% 70; 4–6% 40; > 6% reject; earnings inside window 0.

## 2.11 Short trade score, limits and Short Price Plan
| Short Trade Score | Decision | Size |
|---|---|---|
| < 60 | never short (floor) | – |
| 60–69 | no trade | – |
| 70–79 | short, low conviction | 3% |
| 80–89 | short, good conviction | 4% |
| ≥ 90 | short, high conviction | 5% (hard cap 10% per stock) |

**Short book limits:** ≤ 4 open shorts · total short value ≤ 25% of portfolio · ≤ 5% per short · total exposure (long + short) ≤ 95% · one sector ≤ 25% (long + short) · risk per short (shares × R) ≤ 0.4% of equity · down 3% on the day stops new longs and shorts.

**Short Price Plan (mirror):** gap check — if already down > 3% at the open SKIP; −1.5…−3% half size. **Entry:** SELL SHORT LIMIT at `max(live × 0.998, P0 × 0.99)` (never chase down); same cancel rules (15 min, once more, none after 45 min from the open). **Stop above entry:** stop% = clamp(1.5 × ATR14%, 1.5%, **3.0%**); S = entry × (1 + stop%); R = S − entry. **Target below entry:** T = entry − m × R with m = 1.5 (70–79), 2.0 (80–89), 2.5 (≥ 90); capped at 8% below entry and 4 × ATR%; reward:risk ≥ 1.5. **Manage:** down 1R → stop to break-even (entry − 0.1%), then trail 0.5R above the lowest price; day-2 close: cover if gain < 0.5R; day 3: cover from 15 min after the open, forced cover 60 min before the close. **Extra exits — cover at once** if: positive news on the stock; sector ETF rises > 1% vs SPY after entry; price jumps 3% above entry within 30 min on ≥ 2× volume (squeeze alert).

**Broker facts (Alpaca):** shorting needs ≥ $2,000 equity (paper has $100k); all accounts are margin accounts; only easy-to-borrow stocks are shorted (no borrow fee); a bracket order can open a short (stop above, take-profit below); Alpaca checks short buying power at ~3% above the ask (the 95% cap leaves room); paper trading does not simulate borrow fees or margin interest.

**Worked short (invented):** XTEC negative guidance, 40 min old, source trust 0.70. Event = .35·80+.20·75+.20·85+.15·70+.10·80 = **78.5**. Sector (XLK, short) = .40·78.5+.25·70+.20·60+.15·55 = **69.2**. Stock = .30·100+.20·65+.15·60+.15·100+.10·75+.10·70 = **81.5**. Eligibility: all pass. Trade = .40·78.5+.25·69.2+.35·81.5 = **77.2** → 3% size. Prev close $80.00, P0 $79.20, live $79.00, ATR 2.5%, gap −1.25% (full size). Entry = max(78.84, 78.41) = **$78.84**. Stop% = min(3.75%, 3.0%) = 3.0% → **S = $81.21**, R = $2.37. **T = 78.84 − 1.5×2.37 = $75.29**. Size $3,000 → 38 shares; risk $90 (0.09%). At $76.47 (−1R) stop → $78.76; trail $1.19 above the low; day-2 close cover if > $77.66; covered by day-3 close.

## 2.12 Worked long example (invented)
Positive FDA approval news for “ExampleBio (XBIO)”, 12 min old, trust 0.90, confirmed by a second source. Event = .35·85+.20·70+.20·100+.15·90+.10·85 = **85.8**. Sector (XLV) = .40·85.8+.25·75+.20·60+.15·65 = **74.8**. Stock = .30·100+.20·70+.15·62+.15·70+.10·75+.10·70 = **78.3**. Trade = .40·85.8+.25·74.8+.35·78.3 = **80.4** → 6% size; price plan in 2.8; Risk Officer approves (6% < 10% cap, exposure < 95%, sector < 25%, news link stored).

## 2.13 Learning from results (source trust)
After a trade closes: outcome = 1.0 if profit > +0.3% after costs, 0.0 if loss worse than −0.3%, else 0.5 (shorts: profit when price falls). `trust ← clip(trust + 0.15·(outcome − trust), 0.20, 1.00)`. Update the source overall AND the source within that news category. Learned value moves a source more than 0.10 from its start only after ≥ 3 closed trades. Lower trust lowers the Event Score (15% weight) and below 0.40 removes sole-trigger status. Store every update, show it on the dashboard, and add one “what we learned” line to the daily email.

## 2.14 What must be written for EVERY trade (the “why” panel)
1) Plain-language reason, 2–4 sentences a non-expert can follow (what happened, why it matters, why this stock). 2) The news: headline, source, time, link, trust, short own-words summary (never paste full articles). 3) Score card: Event, Sector, Stock, Trade with every component. 4) Sector context: sector ETF vs SPY and what the sector is doing now. 5) Plan: side, size, entry, stop, target, last allowed exit day. 6) Risk checks: position %, exposure %, sector %, all hard rules passed. 7) Outcome: exit price/reason, P&L, what the learner changed.

---


