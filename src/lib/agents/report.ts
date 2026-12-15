// 9. REPORTER — daily investor email at open − 60 min (Alpaca clock), every trading day incl. quiet days. If a day was missed, the next run sends immediately.
import { q } from "../db";
import { getConfig } from "../config";
import { getSession } from "../session";
import { buildReport, renderHtml } from "../report";
import { renderPdf } from "../pdf";
import { sendMail } from "../mailer";
import { env } from "../env";
import { tracked } from "../events";

export async function runReport(force = false) {
  const sess = await getSession(); const cfg = await getConfig();
  if (!sess.isTradingDay || !sess.openAt) return { sent: false, note: "not a trading day" };
  const due = new Date(sess.openAt.getTime() + cfg.report_time_offset * 60000);
  if (!force && sess.now < due) return { sent: false, note: "not yet due" };
  if (!force && sess.closeAt && sess.now > sess.closeAt) return { sent: false, note: "after close" };
  const already = await q("select 1 from emails_out where kind='daily' and report_date=$1 and (status='sent' or (status='not_configured' and sent_at > now() - interval '1 hour')) limit 1", [sess.today]);
  if (already.length && !force) return { sent: false, note: "already sent today" };
  const failedToday = await q<{ n: string }>("select count(*) n from emails_out where kind='daily' and report_date=$1 and status='failed'", [sess.today]);
  if (!force && Number(failedToday[0].n) >= 6) return { sent: false, note: "retry limit reached" };
  return tracked("reporter", "Building the daily report", async () => {
    const d = await buildReport(sess.today, sess.tradingDays); const html = renderHtml(d);
    let pdf: Uint8Array | null = null; let htmlOut = html;
    try { pdf = await renderPdf(d); } catch { htmlOut = html.replace("</body>", `<div style="text-align:center;font-size:10px;color:#6b7280;padding:6px;">PDF attachment unavailable today.</div></body>`); }
    const res = await sendMail({ to: env("REPORT_TO", "squad_1@pg27.mesaschool.co"), subject: d.subject, html: htmlOut, pdf, kind: "daily", reportDate: sess.today });
    if (res.ok) await q("update config_history set acknowledged=true where acknowledged=false");
    return { result: { sent: res.ok, subject: d.subject }, summary: res.ok ? `Report sent: ${d.subject}` : `Report not sent: ${res.error}`, blocked: !res.ok };
  });
}
