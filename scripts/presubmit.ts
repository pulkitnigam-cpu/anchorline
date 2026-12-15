// Pre-submission checklist (brief §G.12): proves the hard constraints and that every link opens.
// Usage: SITE_URL=https://... GITHUB_REPO_URL=https://github.com/... CRON_SECRET=... npm run presubmit [-- --send-email]
import { execSync } from "node:child_process";
import fs from "node:fs";

type R = { name: string; status: "PASS" | "FAIL" | "WARN"; detail: string };
const out: R[] = [];
const add = (name: string, status: R["status"], detail: string) => {
  out.push({ name, status, detail });
  console.log(`${status === "PASS" ? "✔" : status === "WARN" ? "!" : "✘"} ${name} — ${detail}`);
};
const site = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
const repo = process.env.GITHUB_REPO_URL ?? "";
const get = async (url: string, init: RequestInit = {}) => {
  try {
    return await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(25000), ...init });
  } catch {
    return null;
  }
};

(async () => {
  // H1 / H17 static checks
  try {
    const { assertPaperOnly } = await import("../src/lib/env");
    assertPaperOnly();
    add("H1 paper-only config", "PASS", "endpoint is paper-api.alpaca.markets");
  } catch (e) {
    add("H1 paper-only config", "FAIL", (e as Error).message);
  }
  const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
  add(".env not tracked", files.some((f) => /^\.env(\..*)?$/.test(f) && f !== ".env.example") ? "FAIL" : "PASS", "only .env.example may be committed");
  const secrets = ["ALPACA_API_SECRET_KEY", "ALPACA_API_KEY_ID", "SMTP_PASS", "IMAP_PASS", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "FINNHUB_API_KEY", "CRON_SECRET", "DATABASE_URL"]
    .map((k) => process.env[k])
    .filter((v): v is string => !!v && v.length > 8);
  const pats = [/PK[A-Z0-9]{18,}/, /sk-[A-Za-z0-9_-]{24,}/, /postgres(ql)?:\/\/[^\s"']+:[^\s"']+@/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
  const hits: string[] = [];
  for (const f of files) {
    if (/\.(png|ico|pdf|lock)$/.test(f) || f === "package-lock.json") continue;
    let t = "";
    try {
      t = fs.readFileSync(f, "utf8");
    } catch {
      continue;
    }
    if (secrets.some((s) => t.includes(s)) || pats.some((p) => p.test(t))) hits.push(f);
  }
  add("secret scan of tracked files", hits.length ? "FAIL" : "PASS", hits.length ? hits.join(", ") : `${files.length} files clean`);

  // tests
  try {
    execSync("npx vitest run", { stdio: "pipe" });
    add("unit + acceptance tests", "PASS", "all green");
  } catch {
    add("unit + acceptance tests", "FAIL", "npm test failed");
  }

  // links (a link that does not open scores zero)
  if (!site) add("live site URL", "FAIL", "set SITE_URL");
  else
    for (const p of ["/", "/karthik", "/anand", "/family/1", "/workflow", "/rubrics", "/health", "/api/health"]) {
      const r = await get(site + p);
      add(`link ${p}`, r?.status === 200 ? "PASS" : "FAIL", r ? `HTTP ${r.status}` : "unreachable");
    }
  if (!repo) add("GitHub repo URL", "FAIL", "set GITHUB_REPO_URL");
  else {
    const r = await get(repo);
    add("GitHub repo opens", r?.status === 200 ? "PASS" : "FAIL", r ? `HTTP ${r.status}` : "unreachable");
  }
  if (site) {
    const hr = await get(site + "/api/health");
    const h: any = hr ? await hr.json().catch(() => null) : null;
    if (h) for (const [k, v] of Object.entries<string>(h.checks ?? {})) add(`health: ${k}`, v.startsWith("ok") ? "PASS" : v.startsWith("warn") ? "WARN" : "FAIL", v);
    const tr = await get(site + "/api/trades");
    const trades: any[] = tr ? await tr.json().catch(() => []) : [];
    const urls = [...new Set(trades.map((t) => t.newsUrl).filter(Boolean))].slice(0, 30);
    let bad = 0;
    for (const u of urls) {
      const r = (await get(u, { method: "HEAD" })) ?? (await get(u));
      if (!r || r.status >= 400) {
        bad++;
        add("trade news link", "WARN", `${u} → ${r?.status ?? "unreachable"} (some publishers block HEAD/bots; open it by hand)`);
      }
    }
    add("trade news links", urls.length === 0 ? "WARN" : bad ? "WARN" : "PASS", `${urls.length} checked, ${bad} problematic`);
    if (process.env.CRON_SECRET) {
      const r = await get(site + "/api/cron/tick?step=manage", { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
      add("scheduler endpoint (authorised)", r?.status === 200 ? "PASS" : "FAIL", r ? `HTTP ${r.status}` : "unreachable");
      const u = await get(site + "/api/cron/tick");
      add("scheduler endpoint refuses anonymous calls", u?.status === 401 ? "PASS" : "FAIL", u ? `HTTP ${u.status}` : "unreachable");
    }
  }

  // Alpaca paper account
  try {
    const { alpaca } = await import("../src/lib/alpaca");
    const a = await alpaca.account();
    const o = await alpaca.orders("all", 5);
    add("Alpaca paper account", "PASS", `status ${a.status}, equity $${Number(a.equity).toFixed(0)}, ${o.length} recent orders`);
  } catch (e) {
    add("Alpaca paper account", "FAIL", (e as Error).message);
  }

  // email
  const { mailConfigured, sendMail } = await import("../src/lib/mailer");
  add("SMTP configured", mailConfigured() ? "PASS" : "FAIL", mailConfigured() ? "set" : "SMTP_* missing");
  add("IMAP configured", process.env.IMAP_USER ? "PASS" : "FAIL", process.env.IMAP_USER ? "set" : "IMAP_* missing");
  if (process.argv.includes("--send-email") && mailConfigured()) {
    const r = await sendMail({ to: process.env.REPORT_TO ?? "squad_1@pg27.mesaschool.co", subject: "Anchorline Pilot — pre-submission test email", html: "<p>Test email from the Anchorline pilot desk. Please confirm receipt.</p>", kind: "test" });
    add("test email to squad address", r.ok ? "PASS" : "FAIL", r.ok ? "sent — confirm it arrived" : r.error ?? "failed");
  }
  const { llmConfigured } = await import("../src/lib/llm");
  const l = llmConfigured();
  add("LLM provider", l.ok && l.provider !== "mock" ? "PASS" : "FAIL", l.ok ? l.provider : l.reason ?? "not configured");

  const fails = out.filter((r) => r.status === "FAIL").length;
  console.log(`\n${out.length} checks · ${out.filter((r) => r.status === "PASS").length} pass · ${out.filter((r) => r.status === "WARN").length} warn · ${fails} FAIL`);
  process.exit(fails ? 1 : 0);
})();
