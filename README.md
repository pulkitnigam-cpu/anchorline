<p align="center"><img src="public/brand/logo-mark.png" width="72" alt="Anchorline Capital"></p>

# Anchorline Capital — news-driven paper-trading pilot

An autonomous system that reads US market news and filings, decides trades (buys **and** shorts) using fixed, auditable rubrics, trades an **Alpaca PAPER account only**, emails a daily investor report, and serves a live dashboard. Every trade carries a written, checkable reason and the news link behind it. *Learning exercise — not investment advice.*

## What is in the box

| Piece | Where |
|---|---|
| 10 agents (ingest → analyst → sector → stock → risk → executor, + manager, learner, reporter, mail) | `src/lib/agents/*` |
| Hard constraints H1–H17 as code + tests | `src/lib/risk.ts`, `src/lib/gateway.ts`, `src/lib/env.ts`, `tests/*` |
| Every threshold / weight | `config/rubrics.yaml` (loaded by `src/lib/rubrics.ts`; rendered on the Rubrics page) |
| Runtime config (non-secret) and emailed overrides | `config/config.yaml`, `config_history` table |
| Dashboard (Karthik, family, Anand), trade drawer, workflow, rubrics | `src/app/*`, `src/components/*` |
| Scheduler (every ~5 min) | `.github/workflows/tick.yml` → `GET /api/cron/tick` (+ daily Vercel Cron fallback) |
| Pre-submission checks | `npm run presubmit` |

## Run locally

```bash
npm install
cp .env.example .env.local        # fill in the PAPER keys etc. — never commit it
LLM_PROVIDER=mock DEMO_MODE=1 npm run dev   # demo fixtures, local only (refused in production)
npm test                                    # unit + acceptance tests (PGlite in-memory DB)
```

Without `DATABASE_URL` the app uses an in-memory PGlite database (development only). In production `DATABASE_URL` (Neon) is required.

## Deploy (all free tiers)

1. **Neon**: create a project, copy the *pooled* connection string → `DATABASE_URL`.
2. **Vercel**: import this repo; set the env vars from `.env.example` (Alpaca paper keys, `LLM_PROVIDER` + key, SMTP/IMAP, `SEC_USER_AGENT`, `CRON_SECRET`, `SITE_URL`).
3. **GitHub**: add repository secrets `SITE_URL` and `CRON_SECRET` (same value as Vercel). The workflow then calls the agents every 5 minutes. Optionally add a second free trigger at cron-job.org pointing to the same URL with the header `Authorization: Bearer <CRON_SECRET>`.
4. Run `npm run presubmit` with `SITE_URL` and `GITHUB_REPO_URL` set.

## Safety design (the short version)

* **Paper only (H1):** the Alpaca base URL is a constant; the app refuses to start (`instrumentation.ts`) and every request/order re-asserts it.
* **Every order goes through one gateway** that re-runs the Risk Officer: news link present (H3), single stock ≤ 10 % of equity on absolute value (H5, target 8 % long / 5 % short), gross exposure ≤ 95 % and cash ≥ 5 % with no leverage (H6), sector / short-book / risk caps, short eligibility rules.
* **Exits (H4):** broker-held bracket (stop + target); day-2 close check; day-3 exits from open + 15 min; forced sweep at close − 60 min; flat confirmation at close − 30 min; anything older is force-closed at once.
* **Email (H11/H12):** only the allow-listed sender can change config, only whitelisted keys, validated by code. Live-trading / secrets / data-sharing / code requests are refused and reported. Other mail is summarised, never executed. News text is treated as data.
* **LLM:** one provider-agnostic module (`LLM_PROVIDER` = `openrouter` | `anthropic` | `mock`). With no working provider in production the agents do not trade and the report says *AI provider not configured*.
* **Secrets (H17):** env vars only; `.env*` is git-ignored; logs and API errors are redacted.
