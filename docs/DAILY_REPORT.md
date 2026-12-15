# PART 4 — DAILY INVESTOR REPORT (format, sample, HTML template)

The full specification of sections, timing and rules is **Part 1, Section K**. This part gives the **sample** and a **branded HTML template**. Delivery: HTML email whose body carries the whole one-page summary **plus** the same one-page PDF attached (build the HTML first; never block the send on the PDF). Use `pdf-lib` or `@react-pdf/renderer` for the PDF on Vercel; put the logo (PNG rendered from the SVG in Part 5) in the PDF header and footer.

## 4.1 Sample (all names and numbers invented — shows the format only)
**To:** squad_1@pg27.mesaschool.co **Subject:** `Anchorline Pilot — Daily Report Wed 16 Dec | P&L +$612 (+0.60%) | 2 new, 1 closed`

> **[logo] ANCHORLINE CAPITAL — Pilot portfolio · Daily Report** — Wed 16 Dec 2026 · sent 7:00 pm IST, 60 min before US open
>
> **Dear Investor,**
> Here is your daily update on the Anchorline pilot portfolio. Yesterday the portfolio gained 0.60% to $103,420, we opened two new positions today and closed one at its target. Details below.
>
> **Headline:** Portfolio value $103,420 · Yesterday +$612 (+0.60%) · Since start +$3,420 (+3.42%) · Cash / exposure 38% / 62% · Completed trades 11 / 20 · Win rate 64%
>
> **1. How the market did yesterday**
> | Index (ETF proxy) | Close | Change | Move | Sectors |
> |---|---|---|---|---|
> | S&P 500 (SPY) | $608.40 | +3.12 pts | +0.52% | Best: Energy +1.4%, Financials +0.9% |
> | Nasdaq 100 (QQQ) | $531.85 | −1.10 pts | −0.21% | Worst: Technology −0.6%, Utilities −0.4% |
> | Dow (DIA) | $445.20 | +2.35 pts | +0.53% | Mood: 7 of 11 sectors up |
>
> **2. What we did**
> | Action | Stock | Qty @ price | Size | Stop / Target | Why (news, source, score) |
> |---|---|---|---|---|---|
> | BUY | XBIO | 120 @ $50.00 | 6.0% | $48.00 / $54.00 | Drug approval announced; filing + Alpaca News. Event 86, Sector 75, Stock 78, Trade **80** |
> | SHORT | XTEC | 38 @ $78.84 | 3.0% | $81.21 / $75.29 | Company cut its outlook; Alpaca News (trust 0.70). Event 79, Sector 69, Stock 82, Trade **77** |
> | SELL | XBNK | 60 @ $92.10 | – | target hit | Earlier long closed at target; bank earnings beat has played out |
>
> **3. Earlier trades: results and what is open**
> | Stock | Side | Opened | Entry | Now / exit | P&L | Day | Status |
> |---|---|---|---|---|---|---|---|
> | XBNK | Long | Mon | $88.50 | $92.10 (sold) | +$216 (+4.1%) | 3 of 3 | Closed: target |
> | XOIL | Long | Mon | $34.20 | $34.95 | +$180 (+2.2%) | 2 of 3 | Open, stop moved to break-even |
> | XRET | Long | Tue | $61.00 | $59.90 | −$132 (−1.8%) | 1 of 3 | Open, stop $58.60 |
> | XCON | Short | Tue | $27.40 | $26.80 | +$90 (+2.2%) | 1 of 3 | Open, target $25.30 |
>
> **4. Ideas we looked at but did NOT trade:** XMAT: positive news but already up 4% since (priced in). XHLT: score 61, below the 65 bar. XAIR: bad news, but earnings due within 3 days, so no short.
>
> **5. Our take for today:** Yesterday's strength was led by Energy and Financials while Technology lagged. Today we are watching rate-sensitive sectors ahead of tomorrow's central-bank decision, and company results from retail and banks. Risk is a gap in either direction at the open, so we keep new positions small and will not enter after a gap above 3%. We are 9 trades short of the 20 needed, so we are scanning more sources and sectors, without lowering the quality floor.
>
> **6. Rules, learning, housekeeping:** Largest position 6.0% (cap 10%) · exposure 62% (cap 95%) · short book 3% (cap 25%) · cash 38% · all checks passed. Learning: Alpaca News on earnings trust 0.70 → 0.73 after the XBNK win; one source lowered to 0.55. Instructions received: none from Karthik today; 2 other emails summarised, no action. Cost yesterday $0.41 (AI $0.33, hosting $0.08); all agents healthy.
>
> Regards, **Anchorline Capital — AI Pilot Desk**

**Quiet day:** same layout; section 2 becomes “No trades today — here is why:” with the top reasons (nothing scored above the bar, priced in, risk veto, data missing).

## 4.2 Branded HTML email template (adapt; keep structure, colours, logo, greeting, sign-off)
Email clients need table layout and inline CSS. The logo `<img>` must use an **absolute https URL** of the hosted PNG (`https://<site>/brand/logo-mark.png`, render it from the SVG at build time, e.g. with `sharp`, 128×128) with `alt="Anchorline Capital"` and fixed width/height so layout survives blocked images.

```html title=emails/daily-report.html
<!doctype html>
<html><body style="margin:0;background:#f3f6fa;font-family:Inter,Arial,Helvetica,sans-serif;color:#22262b;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px;">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dfe5ec;border-radius:10px;overflow:hidden;">
  <!-- header band -->
  <tr><td style="background:#0B2545;padding:14px 20px;">
    <table role="presentation" width="100%"><tr>
      <td width="48"><img src="{{site_url}}/brand/logo-mark-light.png" width="40" height="40" alt="Anchorline Capital" style="display:block;border:0;"></td>
      <td style="color:#ffffff;">
        <div style="font-size:16px;font-weight:700;letter-spacing:2px;">ANCHORLINE</div>
        <div style="font-size:10px;letter-spacing:6px;color:#00B386;">CAPITAL</div>
      </td>
      <td align="right" style="color:#cfd8e3;font-size:12px;">Daily Report<br>{{report_date_long}}</td>
    </tr></table>
  </td></tr>
  <!-- greeting -->
  <tr><td style="padding:18px 20px 6px 20px;font-size:14px;line-height:1.5;">
    <b>{{salutation}},</b><br>{{one_sentence_summary}}
  </td></tr>
  <!-- KPI strip (6 cells; colour pnl cells #00a37a for gains, #e5484d for losses) -->
  <tr><td style="padding:8px 20px;">{{kpi_table_html}}</td></tr>
  <!-- sections 1..6: each = h3 (colour #387ed1) + table with header row background #387ed1, white text, zebra rows #f3f6fa -->
  <tr><td style="padding:4px 20px;">{{section_market_html}}{{section_actions_html}}{{section_positions_html}}{{section_skipped_html}}{{section_take_html}}{{section_rules_html}}</td></tr>
  <!-- sign-off -->
  <tr><td style="padding:10px 20px 18px 20px;font-size:14px;">Regards,<br><b>Anchorline Capital — AI Pilot Desk</b></td></tr>
  <!-- footer -->
  <tr><td style="background:#f3f6fa;padding:12px 20px;font-size:11px;color:#6b7280;">
    <img src="{{site_url}}/brand/logo-mark.png" width="16" height="16" alt="" style="vertical-align:middle;border:0;"> Anchorline Capital · Pilot portfolio · Paper trading only, not investment advice ·
    <a href="{{site_url}}/karthik" style="color:#387ed1;">Open the dashboard</a>
  </td></tr>
</table>
</td></tr></table>
</body></html>
```

**Rules for the report content** are in Part 1 §K (order, wording, quiet-day behaviour, numbers taken from Alpaca, links to `/trade/<id>`, store each sent email in `emails_out`). Profit = `#00a37a`, loss = `#e5484d`, SHORT tag red, BUY tag green.

---


