// One-page branded PDF of the daily report (pdf-lib, no native deps). Never blocks the send: caller wraps in try/catch.
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { ReportData } from "./report";

const clean = (s: string) => s.replace(/[−–]/g, "-").replace(/[—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
const navy = rgb(0.043, 0.145, 0.271), green = rgb(0, 0.702, 0.525), red = rgb(0.898, 0.282, 0.302), ink = rgb(0.133, 0.149, 0.169), grey = rgb(0.42, 0.447, 0.502);
const money = (n: number, d = 0) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const sg = (n: number, d = 0) => `${n >= 0 ? "+" : "-"}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const pct = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(2)}%`;

export async function renderPdf(d: ReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create(); doc.setTitle(`Anchorline Pilot - Daily Report ${d.date}`); doc.setAuthor("Anchorline Capital - AI Pilot Desk");
  const page = doc.addPage([595, 842]); const f = await doc.embedFont(StandardFonts.Helvetica), b = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595, M = 36; let y = 842;
  const dark = await doc.embedPng(fs.readFileSync(path.join(process.cwd(), "public/brand/logo-mark-light.png"))); const mark = await doc.embedPng(fs.readFileSync(path.join(process.cwd(), "public/brand/logo-mark.png")));
  page.drawRectangle({ x: 0, y: 842 - 64, width: W, height: 64, color: navy });
  page.drawImage(dark, { x: M, y: 842 - 54, width: 40, height: 40 });
  page.drawText("ANCHORLINE", { x: M + 52, y: 842 - 34, size: 15, font: b, color: rgb(1, 1, 1) });
  page.drawText("C A P I T A L", { x: M + 52, y: 842 - 48, size: 7.5, font: f, color: green });
  page.drawText("Daily Report", { x: W - M - 120, y: 842 - 30, size: 10, font: b, color: rgb(0.81, 0.85, 0.89) });
  page.drawText(clean(d.dateLong), { x: W - M - 120, y: 842 - 44, size: 8.5, font: f, color: rgb(0.81, 0.85, 0.89) });
  y = 842 - 84;
  const wrap = (t: string, font: PDFFont, size: number, width: number) => { const words = clean(t).split(/\s+/); const lines: string[] = []; let cur = ""; for (const w of words) { const n = cur ? cur + " " + w : w; if (font.widthOfTextAtSize(n, size) > width) { lines.push(cur); cur = w; } else cur = n; } if (cur) lines.push(cur); return lines; };
  const para = (t: string, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; x?: number; width?: number; gap?: number; max?: number } = {}) => { const size = o.size ?? 9; const lines = wrap(t, o.font ?? f, size, o.width ?? W - 2 * M - (o.x ?? 0)).slice(0, o.max ?? 99); for (const l of lines) { page.drawText(l, { x: M + (o.x ?? 0), y, size, font: o.font ?? f, color: o.color ?? ink }); y -= size + 3; } y -= o.gap ?? 0; };
  const h = (t: string) => { y -= 4; page.drawText(clean(t), { x: M, y, size: 10.5, font: b, color: rgb(0.22, 0.494, 0.82) }); y -= 14; };
  para(`${d.salutation},`, { font: b, size: 10 }); para(d.oneLine, { size: 9, gap: 4 });
  const k = d.kpis; const cells: [string, string, ReturnType<typeof rgb>][] = [["Portfolio", money(k.equity), ink], ["Yesterday", `${sg(k.yPnl)} (${pct(k.yPnlPct)})`, k.yPnl >= 0 ? green : red], ["Since start", `${sg(k.totalPnl)} (${pct(k.totalPnlPct)})`, k.totalPnl >= 0 ? green : red], ["Cash / exposure", `${k.cashPct.toFixed(0)}% / ${k.exposurePct.toFixed(0)}%`, ink], ["Completed", `${k.completed} / ${k.target}`, ink], ["Win rate", k.winRate == null ? "-" : `${k.winRate.toFixed(0)}%`, ink]];
  const cw = (W - 2 * M) / 3; cells.forEach((c, i) => { const x = M + (i % 3) * cw, yy = y - Math.floor(i / 3) * 34; page.drawRectangle({ x, y: yy - 28, width: cw - 4, height: 30, borderColor: rgb(0.875, 0.898, 0.925), borderWidth: 0.7 }); page.drawText(c[0].toUpperCase(), { x: x + 6, y: yy - 9, size: 6.5, font: f, color: grey }); page.drawText(clean(c[1]), { x: x + 6, y: yy - 22, size: 10.5, font: b, color: c[2] }); }); y -= 74;
  h("1. Market yesterday"); para(d.market.map((m) => `${m.name} ${Number.isFinite(m.close) ? money(m.close, 2) : "-"} ${Number.isFinite(m.pct) ? pct(m.pct) : ""}`).join("   |   "), { size: 8.5 }); para(`Best: ${d.sectorsBest}. Worst: ${d.sectorsWorst}. ${d.mood}.`, { size: 8.5, color: grey });
  h(d.quiet ? "2. No trades today - here is why" : "2. What we did");
  if (d.quiet) para(`Nothing passed all of our checks, and a trade without a good reason is worse than no trade. ${d.quietReasons.length ? "Top reasons: " + d.quietReasons.join("; ") + "." : ""}`, { size: 8.5 });
  else for (const x of d.did.slice(0, 6)) para(`${x.action} ${x.ticker}  ${x.qty} @ ${money(x.price, 2)}${x.stop ? `  stop ${money(x.stop, 2)} / target ${money(x.target ?? 0, 2)}` : ""}  - ${x.why}${x.scores ? " (" + x.scores + ")" : ""}`, { size: 8, max: 3 });
  h("3. Earlier trades and open positions");
  if (!d.positions.length) para("No open positions.", { size: 8.5 }); else for (const p of d.positions.slice(0, 8)) para(`${p.ticker} ${p.side}  entry ${money(p.entry, 2)}  now ${money(p.now, 2)}  P&L ${sg(p.pnl)} (${pct(p.pnlPct)})  day ${p.day} of 3  ${p.status}`, { size: 8, color: p.pnl >= 0 ? rgb(0, 0.55, 0.4) : red });
  h("4. Ideas considered but not traded"); para(d.skipped.length ? d.skipped.map((s) => `${s.ticker ? s.ticker + ": " : ""}${s.reason}`).join("  |  ") : "None worth listing.", { size: 8, max: 4 });
  h("5. Our take for today"); para(d.take, { size: 8.5, max: 8 });
  h("6. Rules, learning, housekeeping"); para(`${d.rules.join(" | ")}. ${d.learning.join(" ")} Instructions: ${d.instructions.length ? d.instructions.join(" ") : "none from Karthik today."} ${d.costLine}.${d.llmWarning ? " " + d.llmWarning : ""}`, { size: 7.5, color: grey, max: 9 });
  page.drawText("Regards, Anchorline Capital - AI Pilot Desk", { x: M, y: 58, size: 8.5, font: b, color: ink });
  page.drawLine({ start: { x: M, y: 46 }, end: { x: W - M, y: 46 }, thickness: 0.5, color: rgb(0.875, 0.898, 0.925) });
  page.drawImage(mark, { x: M, y: 26, width: 14, height: 14 });
  page.drawText("ANCHORLINE CAPITAL  -  Pilot portfolio - paper trading only, not investment advice", { x: M + 20, y: 30, size: 7, font: f, color: grey });
  return doc.save();
}
void (null as unknown as PDFPage);
