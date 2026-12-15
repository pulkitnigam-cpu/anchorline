import nodemailer from "nodemailer";
import { env, redact } from "./env";
import { q } from "./db";

export const mailConfigured = () => !!(env("SMTP_USER") && env("SMTP_PASS") && env("SMTP_HOST"));
const wrap = (html: string, site: string) => `<!doctype html><html><body style="margin:0;background:#f3f6fa;font-family:Inter,Arial,sans-serif;color:#22262b;"><table role="presentation" width="100%"><tr><td align="center" style="padding:16px;"><table role="presentation" width="600" style="background:#fff;border:1px solid #dfe5ec;border-radius:10px;overflow:hidden;"><tr><td style="background:#0B2545;padding:12px 18px;"><table><tr><td width="44"><img src="${site}/brand/logo-mark-light.png" width="36" height="36" alt="Anchorline Capital" style="display:block;border:0;"></td><td style="color:#fff;"><div style="font-size:15px;font-weight:700;letter-spacing:2px;">ANCHORLINE</div><div style="font-size:9px;letter-spacing:6px;color:#00B386;">CAPITAL</div></td></tr></table></td></tr><tr><td style="padding:18px;font-size:14px;line-height:1.55;">${html}</td></tr><tr><td style="background:#f3f6fa;padding:10px 18px;font-size:11px;color:#6b7280;"><img src="${site}/brand/logo-mark.png" width="16" height="16" alt="" style="vertical-align:middle;border:0;"> Anchorline Capital · Pilot portfolio · Paper trading only, not investment advice</td></tr></table></td></tr></table></body></html>`;
export const brandedNotice = (bodyHtml: string) => wrap(bodyHtml, env("SITE_URL", "http://localhost:3000").replace(/\/+$/, ""));

export async function sendMail(o: { to: string; subject: string; html: string; pdf?: Uint8Array | null; kind: string; reportDate?: string }): Promise<{ ok: boolean; error?: string }> {
  const rec = async (status: string, error?: string) => q("insert into emails_out(to_addr, subject, html, pdf_attached, kind, report_date, status, error) values($1,$2,$3,$4,$5,$6,$7,$8)", [o.to, o.subject, o.html, !!o.pdf, o.kind, o.reportDate ?? null, status, error ?? null]);
  if (!mailConfigured()) { await rec("not_configured", "SMTP not configured"); return { ok: false, error: "SMTP not configured" }; }
  try {
    const port = Number(env("SMTP_PORT", "465"));
    const tx = nodemailer.createTransport({ host: env("SMTP_HOST"), port, secure: port === 465, auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") } });
    await tx.sendMail({ from: `"${env("MAIL_FROM_NAME", "Anchorline Capital - AI Pilot Desk")}" <${env("SMTP_USER")}>`, to: o.to, subject: o.subject, html: o.html, attachments: o.pdf ? [{ filename: `Anchorline-Daily-Report-${o.reportDate ?? "latest"}.pdf`, content: Buffer.from(o.pdf), contentType: "application/pdf" }] : [] });
    await rec("sent"); return { ok: true };
  } catch (e) { const m = redact((e as Error).message); await rec("failed", m); return { ok: false, error: m }; }
}
