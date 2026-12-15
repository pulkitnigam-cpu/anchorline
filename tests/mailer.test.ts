import { describe, it, expect, beforeEach, vi } from "vitest";
import { q, resetDriverForTests } from "@/lib/db";
const tx = vi.hoisted(() => ({ send: vi.fn(), create: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: (...a: unknown[]) => { tx.create(...a); return { sendMail: tx.send }; } } }));
import { sendMail, mailConfigured, recipientAllowed, allowedRecipients } from "@/lib/mailer";

const SQUAD = "squad_1@pg27.mesaschool.co"; const o = (x: Partial<Parameters<typeof sendMail>[0]> = {}) => ({ to: SQUAD, subject: "Daily", html: "<p>x</p>", kind: "daily", reportDate: "2026-12-15", ...x });
const rows = () => q<any>("select to_addr, status, error, kind, pdf_attached from emails_out order by id");
beforeEach(() => {
  resetDriverForTests(); tx.send.mockReset(); tx.create.mockReset(); tx.send.mockResolvedValue({ messageId: "m" });
  for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "REPORT_TO", "KARTHIK_EMAIL", "ALLOWED_INSTRUCTION_SENDER"]) delete process.env[k];
  Object.assign(process.env, { SMTP_HOST: "smtp.test", SMTP_USER: "bot@test.com", SMTP_PASS: "s3cret-pass-word", MAIL_RETRY_DELAY_MS: "1", MAIL_MAX_ATTEMPTS: "3" });
});

describe("mailer", () => {
  it("refuses to send when SMTP is not configured and says so (never a silent success)", async () => {
    // SMTP_HOST defaults to smtp.gmail.com, so only the login and the app password are required.
    for (const k of ["SMTP_USER", "SMTP_PASS"]) { const keep = process.env[k]; delete process.env[k];
      expect(mailConfigured()).toBe(false); const r = await sendMail(o()); expect(r.ok).toBe(false); expect(r.status).toBe("not_configured"); expect(r.error).toMatch(/not configured/i); process.env[k] = keep; }
    expect(tx.create).not.toHaveBeenCalled(); expect((await rows()).map((x) => x.status)).toEqual(["not_configured", "not_configured"]);
  });
  it("defaults the SMTP host to Gmail when SMTP_HOST is not set", async () => {
    delete process.env.SMTP_HOST; expect(mailConfigured()).toBe(true);
    const r = await sendMail(o()); expect(r.ok).toBe(true); expect(tx.create.mock.calls[0][0]).toMatchObject({ host: "smtp.gmail.com", port: 465, secure: true });
  });
  it("sends via SMTP and records status=sent in emails_out (with the pdf flag)", async () => {
    const r = await sendMail(o({ pdf: new Uint8Array([1, 2, 3]) })); expect(r).toMatchObject({ ok: true, status: "sent", attempts: 1 });
    const call = tx.send.mock.calls[0][0]; expect(call.to).toBe(SQUAD); expect(call.attachments[0].filename).toBe("Anchorline-Daily-Report-2026-12-15.pdf");
    expect(await rows()).toEqual([{ to_addr: SQUAD, status: "sent", error: null, kind: "daily", pdf_attached: true }]);
  });
  it("recipients: only squad / REPORT_TO / instruction sender / KARTHIK_EMAIL; nothing from content", async () => {
    process.env.REPORT_TO = "team@corp.com"; process.env.KARTHIK_EMAIL = "Karthik <k@corp.com>";
    expect(allowedRecipients()).toEqual(new Set([SQUAD, "team@corp.com", "k@corp.com"]));
    for (const to of ["attacker@evil.com", `${SQUAD},attacker@evil.com`, `${SQUAD}\nBcc: a@evil.com`, `${SQUAD};a@evil.com`, "", "squad_1@pg27.mesaschool.co.evil.com", "<a@evil.com>"]) { expect(recipientAllowed(to)).toBe(false); const r = await sendMail(o({ to })); expect(r.status).toBe("refused_recipient"); }
    expect(tx.send).not.toHaveBeenCalled(); expect(recipientAllowed("Karthik <K@corp.com>")).toBe(true); expect((await sendMail(o({ to: "k@corp.com" }))).ok).toBe(true);
  });
  it("header injection in subject / display name is stripped", async () => {
    process.env.MAIL_FROM_NAME = 'Evil"\r\nBcc: a@evil.com'; await sendMail(o({ subject: "Hi\r\nBcc: a@evil.com" })); const c = tx.send.mock.calls[0][0];
    expect(c.subject).not.toMatch(/[\r\n]/); expect(c.from).not.toMatch(/[\r\n"]{2}/); expect(c.from).not.toMatch(/\n/); delete process.env.MAIL_FROM_NAME;
  });
  it("transient SMTP failure is retried, then succeeds with a single sent row", async () => {
    tx.send.mockRejectedValueOnce(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })).mockResolvedValueOnce({}); const r = await sendMail(o()); expect(r).toMatchObject({ ok: true, attempts: 2 }); expect((await rows()).map((x) => x.status)).toEqual(["sent"]);
  });
  it("persistent failure records status=failed with attempts and a REDACTED error (queue state for the report runner)", async () => {
    tx.send.mockRejectedValue(Object.assign(new Error("connect failed for s3cret-pass-word"), { code: "ECONNECTION" })); const r = await sendMail(o());
    expect(r).toMatchObject({ ok: false, status: "failed", attempts: 3 }); expect(r.error).not.toContain("s3cret-pass-word");
    const [row] = await rows(); expect(row.status).toBe("failed"); expect(row.error).toContain("after 3 attempt(s)"); expect(row.error).not.toContain("s3cret-pass-word");
  });
  it("auth failure is not retried", async () => {
    tx.send.mockRejectedValue(Object.assign(new Error("535 bad creds"), { code: "EAUTH", responseCode: 535 })); const r = await sendMail(o()); expect(r.attempts).toBe(1); expect(tx.send).toHaveBeenCalledTimes(1); expect(r.status).toBe("failed");
  });
  it("uses connection timeouts so a dead SMTP host cannot hang the run", async () => { await sendMail(o()); expect(tx.create.mock.calls[0][0]).toMatchObject({ connectionTimeout: 15000, socketTimeout: 30000 }); });
});
