import nodemailer from "nodemailer";
import { env, redact } from "./env";
import { q } from "./db";

export const mailConfigured = () => !!(env("SMTP_USER") && env("SMTP_PASS") && env("SMTP_HOST"));
const wrap = (html: string, site: string) => `<!doctype html><html><body style="margin:0;background:#f3f6fa;font-family:Inter,Arial,sans-serif;color:#22262b;"><table role="presentation" width="100%"><tr><td align="center" style="padding:16px;"><table role="presentation" width="600" style="background:#fff;border:1px solid #dfe5ec;border-radius:10px;overflow:hidden;"><tr><td style="background:#0B2545;padding:12px 18px;"><table><tr><td width="44"><img src="${site}/brand/logo-mark-light.png" width="36" height="36" alt="Anchorline Capital" style="display:block;border:0;"></td><td style="color:#fff;"><div style="font-size:15px;font-weight:700;letter-spacing:2px;">ANCHORLINE</div><div style="font-size:9px;letter-spacing:6px;color:#00B386;">CAPITAL</div></td></tr></table></td></tr><tr><td style="padding:18px;font-size:14px;line-height:1.55;">${html}</td></tr><tr><td style="background:#f3f6fa;padding:10px 18px;font-size:11px;color:#6b7280;"><img src="${site}/brand/logo-mark.png" width="16" height="16" alt="" style="vertical-align:middle;border:0;"> Anchorline Capital · Pilot portfolio · Paper trading only, not investment advice</td></tr></table></td></tr></table></body></html>`;
export const brandedNotice = (bodyHtml: string) => wrap(bodyHtml, env("SITE_URL", "http://localhost:3000").replace(/\/+$/, ""));

const DEFAULT_SQUAD = "squad_1@pg27.mesaschool.co";
const bare = (v: string) => { const m = String(v ?? "").trim().match(/^(?:[^<>]*<([^<>]+)>|([^<>\s,;]+))$/); return (m ? (m[1] ?? m[2]) : "").trim().toLowerCase(); };
/** Only the configured report address, the instruction allow-list and (optionally) KARTHIK_EMAIL may ever receive mail. */
export function allowedRecipients(): Set<string> {
  return new Set([DEFAULT_SQUAD, env("REPORT_TO"), env("ALLOWED_INSTRUCTION_SENDER"), env("KARTHIK_EMAIL")].map((x) => bare(x)).filter(Boolean));
}
export const recipientAllowed = (to: string) => { const a = bare(to); return !!a && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(a) && !/[\r\n,;]/.test(to) && allowedRecipients().has(a); };
const oneLine = (s: string) => String(s ?? "").replace(/[\r\n\u2028\u2029]+/g, " ").trim();
const TRANSIENT = /^(ETIMEDOUT|ECONNECTION|ECONNRESET|ESOCKET|EDNS|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)$/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SendResult { ok: boolean; error?: string; status: "sent" | "failed" | "not_configured" | "refused_recipient"; attempts: number }

/** Sends one mail. Never throws. Every outcome is recorded in emails_out (sent | failed | not_configured | refused_recipient). A failed row is the retry queue: the daily-report runner re-attempts the day's report. */
export async function sendMail(o: { to: string; subject: string; html: string; pdf?: Uint8Array | null; kind: string; reportDate?: string }): Promise<SendResult> {
  const rec = async (status: string, error?: string) => { try { await q("insert into emails_out(to_addr, subject, html, pdf_attached, kind, report_date, status, error) values($1,$2,$3,$4,$5,$6,$7,$8)", [oneLine(o.to).slice(0, 200), oneLine(o.subject).slice(0, 300), o.html, !!o.pdf, o.kind, o.reportDate ?? null, status, error ?? null]); } catch { /* recording must never break the caller */ } };
  if (!recipientAllowed(o.to)) { const e = "recipient not on the allow-list (squad address / instruction sender)"; await rec("refused_recipient", e); return { ok: false, error: e, status: "refused_recipient", attempts: 0 }; }
  if (!mailConfigured()) { await rec("not_configured", "SMTP not configured"); return { ok: false, error: "SMTP not configured", status: "not_configured", attempts: 0 }; }
  const maxAttempts = Math.max(1, Number(env("MAIL_MAX_ATTEMPTS", "3"))); const delay = Number(env("MAIL_RETRY_DELAY_MS", "2000")); let last = "unknown error"; let attempts = 0;
  const port = Number(env("SMTP_PORT", "465"));
  const msg = { from: `"${oneLine(env("MAIL_FROM_NAME", "Anchorline Capital - AI Pilot Desk")).replace(/["<>]/g, "")}" <${env("SMTP_USER")}>`, to: bare(o.to), subject: oneLine(o.subject), html: o.html, attachments: o.pdf ? [{ filename: `Anchorline-Daily-Report-${(o.reportDate ?? "latest").replace(/[^0-9A-Za-z-]/g, "")}.pdf`, content: Buffer.from(o.pdf), contentType: "application/pdf" }] : [] };
  while (attempts < maxAttempts) {
    attempts++;
    try {
      const tx = nodemailer.createTransport({ host: env("SMTP_HOST"), port, secure: port === 465, auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
      await tx.sendMail(msg);
      await rec("sent"); return { ok: true, status: "sent", attempts };
    } catch (e) {
      const err = e as Error & { code?: string; responseCode?: number }; last = redact(err.message ?? String(e)).slice(0, 300);
      const permanent = err.code === "EAUTH" || err.code === "EENVELOPE" || (typeof err.responseCode === "number" && err.responseCode >= 500 && err.responseCode < 600 && !(err.code && TRANSIENT.test(err.code)));
      if (permanent || attempts >= maxAttempts) break;
      await sleep(delay * attempts);
    }
  }
  await rec("failed", `after ${attempts} attempt(s): ${last}`);
  return { ok: false, error: last, status: "failed", attempts };
}
