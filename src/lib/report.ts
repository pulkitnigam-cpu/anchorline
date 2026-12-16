// Daily investor report: data gathering (numbers come from Alpaca / the DB, never from memory) + branded HTML email.
import fs from "node:fs";
import path from "node:path";
import { alpaca } from "./alpaca";
import { q } from "./db";
import { getConfig } from "./config";
import { getRubrics } from "./rubrics";
import { llm, llmConfigured } from "./llm";
import { env } from "./env";
import { etDate, istString } from "./time";
import { dailyBars } from "./agents/market";
import { universe } from "./sources";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const usd = (n: number, d = 2) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const sgn = (n: number, d = 2) => `${n >= 0 ? "+" : "−"}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const pc = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;
const col = (n: number) => (n >= 0 ? "#00a37a" : "#e5484d");
export const siteUrl = () => env("SITE_URL", "http://localhost:3000").replace(/\/+$/, "");

export interface ReportData {
  date: string; dateLong: string; sentIst: string; salutation: string; subject: string; oneLine: string; quiet: boolean;
  kpis: { equity: number; yPnl: number; yPnlPct: number; totalPnl: number; totalPnlPct: number; cashPct: number; exposurePct: number; completed: number; target: number; winRate: number | null };
  market: { sym: string; name: string; close: number; chg: number; pct: number }[]; sectorsBest: string; sectorsWorst: string; mood: string;
  did: { action: string; ticker: string; qty: number; price: number; sizePct: number | null; stop: number | null; target: number | null; why: string; url: string; scores: string; tradeId: number; side: string }[];
  quietReasons: string[];
  positions: { ticker: string; side: string; opened: string; entry: number; now: number; pnl: number; pnlPct: number; day: number; status: string; tradeId: number }[];
  skipped: { ticker: string | null; headline: string; reason: string }[];
  take: string; rules: string[]; learning: string[]; instructions: string[]; otherEmails: string[]; costLine: string; health: string[]; llmWarning: string | null;
}

export async function buildReport(sessionToday: string, tradingDays: string[]): Promise<ReportData> {
  const cfg = await getConfig(); const R = getRubrics(); const u = universe();
  const [acct, pos] = await Promise.all([alpaca.account(), alpaca.positions()]);
  const equity = Number(acct.equity), last = Number(acct.last_equity) || equity; const start = cfg.paper_start_equity;
  const longMV = Number(acct.long_market_value), shortMV = Math.abs(Number(acct.short_market_value));
  const done = await q<any>("select count(*) n, count(*) filter (where pnl>0) w from trades where status='CLOSED'");
  const completed = Number(done[0].n), wins = Number(done[0].w);
  // ---- market ----
  const syms = [...u.index_proxies, ...Object.values(u.sectors).map((s) => s.etf)]; const bars = await dailyBars(syms);
  const mv = (s: string) => { const b = bars[s] ?? []; const a = b[b.length - 1], p = b[b.length - 2]; return a && p ? { close: a.c, chg: a.c - p.c, pct: ((a.c - p.c) / p.c) * 100 } : null; };
  const names: Record<string, string> = { SPY: "S&P 500 (SPY)", QQQ: "Nasdaq 100 (QQQ)", DIA: "Dow (DIA)" };
  const market = u.index_proxies.map((s) => ({ sym: s, name: names[s] ?? s, ...(mv(s) ?? { close: NaN, chg: NaN, pct: NaN }) }));
  const sec = Object.entries(u.sectors).map(([name, v]) => ({ name, m: mv(v.etf) })).filter((x) => x.m).sort((a, b) => b.m!.pct - a.m!.pct);
  const upN = sec.filter((s) => s.m!.pct > 0).length;
  // ---- what we did (since the last daily report, fallback 24h) ----
  const since = (await q<{ t: string }>("select max(sent_at) t from emails_out where kind='daily' and status='sent'"))[0]?.t ?? new Date(Date.now() - 24 * 3600e3).toISOString();
  const sinceTs = new Date(Math.min(+new Date(since), Date.now() - 6 * 3600e3)).toISOString();
  const opened = await q<any>("select * from trades where opened_at > $1 or (status='PENDING' and created_at > $1) order by coalesce(opened_at, created_at)", [sinceTs]);
  const closed = await q<any>("select * from trades where status='CLOSED' and closed_at > $1 order by closed_at", [sinceTs]);
  const did = [
    ...opened.map((t: any) => ({ action: t.side === "SHORT" ? "SHORT" : "BUY", ticker: t.ticker, qty: Number(t.qty), price: Number(t.entry ?? t.plan?.entry), sizePct: t.size_pct ? Number(t.size_pct) : null, stop: Number(t.stop), target: Number(t.target), why: String(t.why ?? "").slice(0, 220), url: `${siteUrl()}/trade/${t.id}`, scores: t.scores ? `Event ${Math.round(t.scores.event)}, Sector ${Math.round(t.scores.sector)}, Stock ${Math.round(t.scores.stock)}, Trade ${Math.round(t.scores.trade)}` : "", tradeId: Number(t.id), side: t.side })),
    ...closed.map((t: any) => ({ action: t.side === "SHORT" ? "COVER" : "SELL", ticker: t.ticker, qty: Number(t.qty), price: Number(t.exit), sizePct: null, stop: null, target: null, why: `${t.exit_reason === "target" ? "Target hit" : t.exit_reason === "stop" ? "Stop hit" : t.exit_reason === "time" ? "Time limit (day 3 rule)" : t.exit_reason === "thesis" ? "Thesis broken" : t.exit_reason === "no_follow_through" ? "No follow-through by day 2" : "Closed"} · P&L ${sgn(Number(t.pnl))} (${pc(Number(t.pnl_pct))})`, url: `${siteUrl()}/trade/${t.id}`, scores: "", tradeId: Number(t.id), side: t.side })),
  ];
  const allOpen = await q<any>("select * from trades where status in ('OPEN','PENDING') order by opened_at");
  const posBy = new Map(pos.map((p) => [p.symbol, p]));
  const positions = [...allOpen.map((t: any) => { const p = posBy.get(t.ticker); const dayN = Math.max(1, tradingDays.indexOf(sessionToday) - tradingDays.indexOf(String(t.entry_day ?? sessionToday).slice(0, 10)) + 1); const now = p ? Number(p.current_price) : Number(t.entry ?? 0); const dir = t.side === "SHORT" ? -1 : 1; const entry = Number(t.entry ?? now); return { ticker: t.ticker, side: t.side, opened: t.opened_at ? new Date(t.opened_at).toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" }) : "pending", entry, now, pnl: dir * (now - entry) * Number(t.qty ?? 0), pnlPct: entry ? (dir * (now - entry)) / entry * 100 : 0, day: dayN, status: t.status === "PENDING" ? "Order working" : dayN >= cfg.max_hold_days ? "Closes today (day 3)" : t.breakeven_set ? "Stop moved to break-even" : `Stop ${t.stop}`, tradeId: Number(t.id) }; }),
    ...closed.map((t: any) => ({ ticker: t.ticker, side: t.side, opened: new Date(t.opened_at).toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" }), entry: Number(t.entry), now: Number(t.exit), pnl: Number(t.pnl), pnlPct: Number(t.pnl_pct), day: 3, status: `Closed: ${t.exit_reason}`, tradeId: Number(t.id) }))];
  // ---- skipped / quiet ----
  const skippedRows = await q<any>("select s.ticker, s.headline, s.reason, s.gate, e.event_score from skipped_ideas s left join events e on e.id=s.event_id where s.created_at > now() - interval '24 hours' order by e.event_score desc nulls last limit 40");
  const skipped = skippedRows.slice(0, 3).map((s: any) => ({ ticker: s.ticker, headline: s.headline, reason: s.reason }));
  const gateCount: Record<string, number> = {}; for (const s of skippedRows) gateCount[s.gate] = (gateCount[s.gate] ?? 0) + 1;
  const gl: Record<string, string> = { event: "nothing scored high enough on news quality", sector: "the sector was not confirming the news or had already moved (priced in)", stock: "no company in the sector scored well enough", trade: "the combined score missed the bar", risk: "the Risk Officer blocked the idea", execution: "prices or spreads at the open did not fit the plan", source: "the source was not trusted enough" };
  const quietReasons = Object.entries(gateCount).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g, n]) => `${n}× ${gl[g] ?? g}`);
  const llmSt = llmConfigured(); const llmWarning = llmSt.ok ? null : "AI provider not configured — the agents are not trading until it is set up.";
  const quiet = did.length === 0;
  // ---- housekeeping ----
  const trust = await q<any>("select note from trust_updates where at > now() - interval '30 hours' order by id desc limit 3");
  const cfgChanges = await q<any>("select id, key, old_value, new_value, at from config_history where acknowledged=false order by id");
  const mails = await q<any>("select id, from_addr, subject, sender_ok, action, summary from emails_in where received_at > now() - interval '30 hours' and received_at > coalesce((select (v->>'at')::timestamptz from kv where k='go_live'), '-infinity'::timestamptz) order by id desc limit 10");
  const instructions = [
    ...cfgChanges.map((c: any) => `Applied: ${c.key} changed from ${JSON.stringify(c.old_value)} to ${JSON.stringify(c.new_value)} (effective ${istString(c.at)}).`),
    ...mails.filter((m: any) => m.sender_ok && m.action && /^(refused|ambiguous|rejected)/.test(m.action)).map((m: any) => `Not applied (${m.action}): ${String(m.summary ?? m.subject).slice(0, 160)}`),
  ];
  const otherEmails = mails.filter((m: any) => !m.sender_ok).map((m: any) => `From ${esc(m.from_addr)}: "${esc(String(m.subject).slice(0, 80))}" — ${esc(String(m.summary ?? "summarised").slice(0, 140))} (no action taken)`);
  const yday = etDate(new Date(Date.now() - 86400e3)); const cost = await q<any>("select llm_usd, hosting_usd from daily_costs where date <= $1 order by date desc limit 1", [yday]);
  const llmC = Number(cost[0]?.llm_usd ?? 0), host = cfg.hosting_cost_per_day_usd;
  const lastBeats = await q<any>("select agent, at from heartbeats"); const stale = lastBeats.filter((h: any) => Date.now() - new Date(h.at).getTime() > 6 * 3600e3).map((h: any) => h.agent);
  const largest = Math.max(0, ...pos.map((p) => Math.abs(Number(p.market_value)) / equity * 100));
  const pace = Math.max(0, cfg.target_completed_trades - completed);
  const takeFallback = `${sec[0] ? `Yesterday ${sec[0].name} led (${pc(sec[0].m!.pct)}) and ${sec[sec.length - 1].name} lagged (${pc(sec[sec.length - 1].m!.pct)}). ` : ""}Today we keep new positions small, skip entries after a gap above ${R.price_plan.entry.gap_skip_pct}%, and sell everything within ${cfg.max_hold_days} trading days. ${pace > 0 ? `We are ${pace} trades short of the ${cfg.target_completed_trades} needed, so we are scanning more sources and sectors without lowering the quality floor.` : "We have reached the number of completed trades the committee asked for."}`;
  let take = takeFallback;
  if (llmSt.ok && llmSt.provider !== "mock") { try { const r = await llm({ agent: "reporter", system: "You write the 'Our take for today' paragraph of a daily investor email for a non-expert family-office client. 3-5 plain sentences: market view, sectors in focus, events ahead if known, main risks, the plan, and the honest pace note. No hype, no advice, no invented events or numbers.", user: JSON.stringify({ sectors: sec.slice(0, 3).map((s) => [s.name, s.m!.pct.toFixed(2)]), worst: sec.slice(-2).map((s) => [s.name, s.m!.pct.toFixed(2)]), openPositions: positions.length, tradesToday: did.length, completed, target: cfg.target_completed_trades, skippedTop: skipped.map((s) => s.reason) }), maxTokens: 350 }); if (r.text.trim()) take = r.text.trim(); } catch { /* fallback text */ } }
  const yPnl = equity - last, nNew = opened.length, nClosed = closed.length;
  const dt = new Date();
  const dateLong = dt.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/New_York" });
  const shortD = dt.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "America/New_York" });
  const sal = env("REPORT_SALUTATION", "Dear Investor");
  return {
    date: sessionToday, dateLong, sentIst: istString(dt), salutation: sal,
    subject: `Anchorline Pilot — Daily Report ${shortD} | P&L ${sgn(yPnl, 0)} (${pc(last ? (yPnl / last) * 100 : 0)}) | ${quiet ? "No trades today" : `${nNew} new, ${nClosed} closed`}`,
    oneLine: `Here is your daily update on the Anchorline pilot portfolio. Yesterday the portfolio ${yPnl >= 0 ? "gained" : "lost"} ${Math.abs(last ? (yPnl / last) * 100 : 0).toFixed(2)}% to ${usd(equity, 0)}; ${quiet ? "we have no new trades today" : `we opened ${nNew} new position${nNew === 1 ? "" : "s"} and closed ${nClosed}`}. Details below.`,
    quiet, kpis: { equity, yPnl, yPnlPct: last ? (yPnl / last) * 100 : 0, totalPnl: equity - start, totalPnlPct: ((equity - start) / start) * 100, cashPct: (Number(acct.cash) / equity) * 100, exposurePct: ((longMV + shortMV) / equity) * 100, completed, target: cfg.target_completed_trades, winRate: completed ? (wins / completed) * 100 : null },
    market, sectorsBest: sec.slice(0, 2).map((s) => `${s.name} ${pc(s.m!.pct)}`).join(", "), sectorsWorst: sec.slice(-2).reverse().map((s) => `${s.name} ${pc(s.m!.pct)}`).join(", "), mood: `${upN} of ${sec.length} sectors up`,
    did, quietReasons, positions, skipped, take,
    rules: [`Largest position ${largest.toFixed(1)}% (cap ${cfg.max_position_pct}%)`, `exposure ${(((longMV + shortMV) / equity) * 100).toFixed(0)}% (cap ${R.exposure.max_gross_pct}%)`, `short book ${((shortMV / equity) * 100).toFixed(0)}% (cap ${R.short.limits.max_total_short_pct}%)`, `cash ${((Number(acct.cash) / equity) * 100).toFixed(0)}%`],
    learning: trust.map((t: any) => t.note), instructions, otherEmails,
    costLine: `Cost yesterday ${usd(llmC + host)} (AI ${usd(llmC)}, hosting ${usd(host)})`, health: stale.length ? [`No recent activity from: ${stale.join(", ")}`] : [], llmWarning,
  };
}

// ------------------------------------------------------------------ HTML (table layout + inline CSS for email clients)
const th = (t: string) => `<th align="left" style="background:#387ed1;color:#fff;padding:6px 8px;font-size:12px;font-weight:600;">${t}</th>`;
const td = (t: string, extra = "", i = 0) => `<td style="padding:6px 8px;font-size:12px;border-bottom:1px solid #dfe5ec;${i % 2 ? "background:#f3f6fa;" : ""}${extra}">${t}</td>`;
const tbl = (head: string[], rows: string[][]) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 10px;"><tr>${head.map(th).join("")}</tr>${rows.map((r, i) => `<tr>${r.map((c) => td(c, "", i)).join("")}</tr>`).join("")}</table>`;
const h3 = (t: string) => `<h3 style="margin:14px 0 2px;font-size:14px;color:#387ed1;">${t}</h3>`;
const tag = (side: string) => { const s = side === "SHORT" || side === "COVER"; const c = s ? "#e5484d" : "#00a37a"; return `<span style="background:${c};color:#fff;border-radius:3px;padding:1px 5px;font-size:10px;font-weight:700;">${esc(side)}</span>`; };

export function renderHtml(d: ReportData): string {
  const tpl = fs.readFileSync(path.join(process.cwd(), "emails", "daily-report.html"), "utf8");
  const k = d.kpis; const cell = (label: string, val: string, c = "#22262b") => `<td style="padding:8px;border:1px solid #dfe5ec;"><div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px;">${label}</div><div style="font-size:15px;font-weight:700;color:${c};font-variant-numeric:tabular-nums;">${val}</div></td>`;
  const kpi = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>${cell("Portfolio", usd(k.equity, 0))}${cell("Yesterday", `${sgn(k.yPnl, 0)} (${pc(k.yPnlPct)})`, col(k.yPnl))}${cell("Since start", `${sgn(k.totalPnl, 0)} (${pc(k.totalPnlPct)})`, col(k.totalPnl))}</tr><tr>${cell("Cash / exposure", `${k.cashPct.toFixed(0)}% / ${k.exposurePct.toFixed(0)}%`)}${cell("Completed trades", `${k.completed} / ${k.target}`)}${cell("Win rate", k.winRate == null ? "—" : `${k.winRate.toFixed(0)}%`)}</tr></table>`;
  const market = h3("1. How the market did yesterday") + tbl(["Index (ETF proxy)", "Close", "Change", "Move"], d.market.map((m) => [esc(m.name), Number.isFinite(m.close) ? usd(m.close) : "—", `<span style="color:${col(m.chg)}">${Number.isFinite(m.chg) ? (m.chg >= 0 ? "+" : "−") + Math.abs(m.chg).toFixed(2) + " pts" : "—"}</span>`, `<span style="color:${col(m.pct)}">${Number.isFinite(m.pct) ? pc(m.pct) : "—"}</span>`])) + `<div style="font-size:12px;color:#22262b;margin-bottom:6px;">Best: ${esc(d.sectorsBest)} · Worst: ${esc(d.sectorsWorst)} · Mood: ${esc(d.mood)}</div>`;
  const actions = h3(d.quiet ? "2. No trades today — here is why" : "2. What we did") + (d.quiet
    ? `<div style="font-size:13px;line-height:1.5;">Nothing passed all of our checks, and a trade without a good reason is worse than no trade. ${d.quietReasons.length ? "Top reasons: " + esc(d.quietReasons.join("; ")) + "." : "No qualifying news was found overnight."}</div>`
    : tbl(["Action", "Stock", "Qty @ price", "Size", "Stop / Target", "Why (news, source, score)"], d.did.map((x) => [tag(x.action), `<a href="${x.url}" style="color:#387ed1;font-weight:700;">${esc(x.ticker)}</a>`, `${x.qty} @ ${usd(x.price)}`, x.sizePct ? `${x.sizePct.toFixed(1)}%` : "–", x.stop ? `${usd(x.stop)} / ${usd(x.target ?? 0)}` : "–", `${esc(x.why)}${x.scores ? `<br><span style="color:#6b7280">${esc(x.scores)}</span>` : ""}`])));
  const pos = h3("3. Earlier trades: results and what is open") + (d.positions.length ? tbl(["Stock", "Side", "Opened", "Entry", "Now / exit", "P&L", "Day", "Status"], d.positions.map((p) => [`<a href="${siteUrl()}/trade/${p.tradeId}" style="color:#387ed1;font-weight:700;">${esc(p.ticker)}</a>`, tag(p.side === "SHORT" ? "SHORT" : "LONG"), esc(p.opened), usd(p.entry), usd(p.now), `<span style="color:${col(p.pnl)}">${sgn(p.pnl, 0)} (${pc(p.pnlPct)})</span>`, `${p.day} of 3`, esc(p.status)])) : `<div style="font-size:12px;">No open positions.</div>`);
  const skipped = h3("4. Ideas we looked at but did NOT trade") + `<div style="font-size:12px;line-height:1.5;">${d.skipped.length ? d.skipped.map((s) => `${s.ticker ? `<b>${esc(s.ticker)}</b>: ` : ""}${esc(s.reason)} <span style="color:#6b7280">(${esc(s.headline.slice(0, 70))})</span>`).join("<br>") : "None worth listing."}</div>`;
  const take = h3("5. Our take for today") + `<div style="font-size:13px;line-height:1.55;">${esc(d.take)}</div>`;
  const small = [d.rules.join(" · ") + " · all checks passed.", d.learning.length ? "Learning: " + d.learning.map(esc).join(" ") : "Learning: no closed trades to learn from yet.", "Instructions received: " + (d.instructions.length ? d.instructions.map(esc).join(" ") : "none from Karthik today.") + (d.otherEmails.length ? ` ${d.otherEmails.length} other email(s) summarised, no action: ${d.otherEmails.join(" | ")}` : ""), d.costLine + (d.health.length ? ` · ${esc(d.health.join("; "))}` : " · all agents healthy.") + (d.llmWarning ? ` · <b style="color:#e5484d">${esc(d.llmWarning)}</b>` : "")];
  const rules = h3("6. Rules, learning, housekeeping") + `<div style="font-size:11px;line-height:1.6;color:#4b5563;">${small.join("<br>")}</div>`;
  return tpl.replaceAll("{{site_url}}", siteUrl()).replace("{{report_date_long}}", esc(d.dateLong)).replace("{{salutation}}", esc(d.salutation)).replace("{{one_sentence_summary}}", esc(d.oneLine))
    .replace("{{kpi_table_html}}", kpi).replace("{{section_market_html}}", market).replace("{{section_actions_html}}", actions).replace("{{section_positions_html}}", pos).replace("{{section_skipped_html}}", skipped).replace("{{section_take_html}}", take).replace("{{section_rules_html}}", rules);
}
