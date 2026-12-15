# Deploying Anchorline (Neon + Vercel + GitHub Actions)

Order matters: **database, then Vercel env vars, then first deploy, then scheduler secrets.**

## 1. Neon (database)
Project `anchorline` (AWS US-East). Use the **pooled** connection string as `DATABASE_URL`. The app creates its own tables on the first request and caches a schema hash in `kv`.

## 2. GitHub
Create an empty repository, push `main`. Add these **repository secrets** (Settings > Secrets and variables > Actions) for the 5-minute scheduler in `.github/workflows/tick.yml`:

| Secret | Value |
|---|---|
| `SITE_URL` | production URL with `https://`, no trailing slash |
| `CRON_SECRET` | same random 32+ character value as on Vercel |

## 3. Vercel
Import the GitHub repo. Framework Next.js, root `./`, Node.js 22.x, default build and install commands, production branch `main`. Turn **Deployment Protection off for Production** so the scheduler and assessors can open the site. Enable Fluid Compute (routes use `maxDuration = 300`).

Set the variables **before** the first production deploy (names only here; values never go in git):

| Name | Secret | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Neon pooled string. Required in production. |
| `CRON_SECRET` | yes | Required by `/api/cron/tick` and `/api/agents/*`. |
| `ALPACA_API_KEY_ID` | yes | Paper key, starts with `PK`. |
| `ALPACA_API_SECRET_KEY` | yes | Paper secret. |
| `ALPACA_BASE_URL` | no | `https://paper-api.alpaca.markets` (the app refuses anything else). |
| `ALPACA_DATA_URL` | no | `https://data.alpaca.markets` |
| `ALPACA_DATA_FEED` | no | `iex` |
| `LLM_PROVIDER` | no | `gemini` (never `mock` in production). |
| `GEMINI_API_KEY` | yes | Must be on a billing-enabled project. |
| `GEMINI_MODEL` | no | `gemini-3-flash-preview` |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` | no | For the daily email. |
| `SMTP_PASS` | yes | App password. |
| `IMAP_HOST` `IMAP_PORT` `IMAP_USER` | no | For instruction emails. |
| `IMAP_PASS` | yes | App password. |
| `REPORT_TO` | no | `squad_1@pg27.mesaschool.co` |
| `ALLOWED_INSTRUCTION_SENDER` | no | Only this sender may change settings. |
| `SEC_USER_AGENT` | no | Generic contact string for SEC EDGAR. |
| `FINNHUB_API_KEY` | yes | Optional; earnings checks are "unknown" without it, which blocks shorts. |
| `SITE_URL` | no | Production URL. |

Do **not** set `DEMO_MODE`. It is ignored in production.

## 4. After the first deploy
1. Open `/api/health`: every check should be `ok` (SMTP/IMAP show `warn` until configured).
2. Run `SITE_URL=... GITHUB_REPO_URL=... CRON_SECRET=... npm run presubmit`.
3. Trigger the workflow once by hand (Actions > Anchorline scheduler > Run workflow) and confirm HTTP 200.
4. Watch `/workflow` for the first live tick.

## Safety reminders
Paper account only. Never commit `.env*`. Revoke any key that was ever pasted into a chat.
