"use client";
import { Fragment, type ReactNode } from "react";
import { usePoll } from "@/lib/hooks";
import { Bar, ErrorNote, Skeleton } from "../ui";
import { titleCase } from "@/lib/fmt";
import type { RubricsView } from "@/lib/types";

type O = Record<string, any>;
const label = (k: string) => titleCase(k.replace(/^(\d)/, "$1")).replace(/ pct/gi, " %").replace(/ usd/gi, " $").replace(/ min$/i, " (min)");
const val = (v: unknown) => typeof v === "number" || typeof v === "string" ? String(v) : typeof v === "boolean" ? (v ? "Yes" : "No") : "";
function Block({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return <section id={id} className="card scroll-mt-28 p-6 sm:p-7"><h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>{note && <p className="mt-1 max-w-[62ch] text-[13px] text-mute">{note}</p>}<div className="mt-5">{children}</div></section>;
}
function KV({ o }: { o: O }) { return <dl className="grid grid-cols-1 gap-x-12 sm:grid-cols-2">{Object.entries(o).filter(([, v]) => typeof v !== "object").map(([k, v]) => <div key={k} className="flex items-baseline justify-between border-b border-line/70 py-2 text-[13px]"><dt className="text-mute">{label(k)}</dt><dd className="num">{val(v)}</dd></div>)}</dl>; }
function Weights({ title, o }: { title: string; o: O }) {
  return <div><h3 className="mb-3 text-[13px] font-medium">{title}</h3><div className="space-y-2.5">{Object.entries(o).map(([k, v]) => <div key={k} className="grid grid-cols-[130px_1fr_42px] items-center gap-3 text-[12.5px]"><span className="text-mute">{label(k)}</span><Bar value={(v as number) * 100} /><span className="num text-right">{Math.round((v as number) * 100)}%</span></div>)}</div></div>;
}
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return <div className="scroll-x"><table className="w-full text-[13px]"><thead><tr className="border-b border-line">{head.map((h, i) => <th key={h} className={`th py-2 font-medium ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line/70">{r.map((c, j) => <td key={j} className={`num py-2 ${j ? "text-right" : ""}`}>{c}</td>)}</tr>)}</tbody></table></div>;
}
const range = (t: O) => t.max >= 100 ? `${t.min}+` : `${t.min} to ${Math.floor(t.max)}`;

function Md({ src }: { src: string }) {
  const lines = src.split("\n"); const out: ReactNode[] = []; let i = 0;
  const inline = (s: string): ReactNode => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, k) => p.startsWith("**") ? <strong key={k}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={k}>{p.slice(1, -1)}</code> : <Fragment key={k}>{p}</Fragment>);
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith("### ")) out.push(<h3 key={i}>{inline(l.slice(4))}</h3>);
    else if (l.startsWith("## ")) out.push(<h2 key={i}>{inline(l.slice(3))}</h2>);
    else if (l.startsWith("# ")) out.push(<h2 key={i}>{inline(l.slice(2))}</h2>);
    else if (l.startsWith("|")) { const rows: string[][] = []; while (i < lines.length && lines[i].startsWith("|")) { if (!/^\|[\s\-|:]+\|?$/.test(lines[i])) rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim())); i++; } i--; out.push(<table key={i}><thead><tr>{rows[0].map((c, k) => <th key={k}>{inline(c)}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table>); }
    else if (/^\s*[-*] /.test(l)) { const items: string[] = []; while (i < lines.length && /^\s*[-*] /.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*] /, "")); i++; } i--; out.push(<ul key={i}>{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ul>); }
    else if (l.trim() && l.trim() !== "---") out.push(<p key={i}>{inline(l)}</p>);
    i++;
  }
  return <div className="md max-w-[78ch]">{out}</div>;
}

export function Rubrics() {
  const { data, error, reload } = usePoll<RubricsView>("/api/rubrics");
  if (!data) return error ? <ErrorNote what="rubrics" onRetry={reload} /> : <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-48 w-full !rounded-[var(--r-2)]" /></div>;
  const r = data.rubrics as O; const g: O = r.gates ?? {}; const w: O = r.weights ?? {}; const sz: O = r.sizing ?? {}; const pp: O = r.price_plan ?? {}; const sh: O = r.short ?? {}; const ex: O = r.exits ?? {}; const lr: O = r.learning ?? {};
  const worked = data.markdown.match(/## 2\.12[\s\S]*?(?=\n## )/)?.[0]?.split("\n").slice(1).join("\n").trim();
  const funnel: [string, string][] = [["News", "from sources, scored for trust"], ["Event", `${g.event_min}+`], ["Sector", `${g.sector_min}+`], ["Stock", `${g.stock_min}+`], ["Trade", `${g.trade_entry_default}+`], ["Risk Officer", "all limits"], ["Order", "bracket"]];
  const sectionLinks = [["funnel", "Funnel"], ["scores", "Scores"], ["sizing", "Sizing"], ["plan", "Price plan"], ["exits", "Exits"], ["short", "Shorts"], ["trust", "Source trust"], ["example", "Worked example"]];
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-[28px] font-semibold tracking-[-0.02em]">Rubrics</h1><p className="mt-1.5 max-w-[60ch] text-[13px] text-mute">Every threshold on this page is read from the live configuration, so what you see is what the system uses.</p></div>
        {data.pdfAvailable && <a href="/Anchorline_Scoring_Rubrics.pdf" download className="btn">Download Rubrics PDF</a>}</header>
      <nav aria-label="Rubric sections" className="hidden-sb scroll-x -mx-4 flex gap-2 px-4 text-[12.5px] text-mute sm:mx-0 sm:px-0">{sectionLinks.map(([id, l]) => <a key={id} href={`#${id}`} className="pillbtn whitespace-nowrap px-3.5 py-1.5 transition-colors hover:text-ink">{l}</a>)}</nav>

      <Block id="funnel" title="Decision funnel" note="An idea must clear every gate in order. Failing any gate ends it, and the reason is stored.">
        <ol className="grid gap-2 sm:grid-cols-4 lg:grid-cols-7">{funnel.map(([k, v], i) => <li key={k} className="rounded-[var(--r-ctl)] bg-wash p-3 shadow-[inset_0_0_0_1px_var(--line)]"><div className="text-[11px] text-faint">Gate {i}</div><div className="mt-1 text-[14px] font-medium">{k}</div><div className="num mt-0.5 text-[12px] text-mute">{v}</div></li>)}</ol>
        <p className="mt-3 text-[12.5px] text-mute">Trade Score absolute floor is {g.trade_absolute_floor}; each trade the system is behind pace lowers the entry score by {g.pace_threshold_step_per_trade_behind}. A source trusted below {g.min_source_trust_for_trigger} cannot trigger a trade alone.</p>
      </Block>

      <Block id="scores" title="Scores and weights" note="Each score is a weighted sum of components, each 0 to 100.">
        <div className="grid gap-x-14 gap-y-10 md:grid-cols-2">
          <Weights title={`Event Score (pass ${g.event_min})`} o={w.event ?? {}} /><Weights title={`Sector Score (pass ${g.sector_min})`} o={w.sector ?? {}} />
          <Weights title={`Stock Score (pass ${g.stock_min})`} o={w.stock ?? {}} /><Weights title={`Trade Score (pass ${g.trade_entry_default})`} o={w.trade ?? {}} />
        </div>
        <div className="mt-10 grid gap-x-14 gap-y-10 md:grid-cols-2">
          {r.novelty_age_minutes && <div><h3 className="mb-2 text-[13px] font-medium">Novelty by news age (minutes)</h3><Table head={["Age", "Score"]} rows={Object.entries(r.novelty_age_minutes as O).map(([k, v]) => [k.replace("<", "under ").replace(">", "over "), v])} /></div>}
          {r.sector_price_confirmation_D_pct && <div><h3 className="mb-2 text-[13px] font-medium">Sector price confirmation (move in %)</h3><Table head={["Sector move", "Score"]} rows={(r.sector_price_confirmation_D_pct as O[]).map((b) => [b.range, b.score])} /></div>}
          {r.stock_scoring && Object.entries(r.stock_scoring as O).map(([k, v]) => <div key={k}><h3 className="mb-2 text-[13px] font-medium">Stock: {label(k)}</h3><Table head={["Condition", "Points"]} rows={Object.entries(v as O).map(([a, b]) => [label(a), val(b)])} /></div>)}
        </div>
      </Block>

      <Block id="sizing" title="Position sizing and limits" note="Size depends on the Trade Score. Hard limits apply to every order, whatever the score.">
        <div className="grid gap-x-14 gap-y-8 md:grid-cols-2">
          <div><h3 className="mb-2 text-[13px] font-medium">Long size by Trade Score</h3><Table head={["Trade Score", "% of portfolio"]} rows={(sz.tiers ?? []).map((t: O) => [range(t), `${t.pct}%`])} /></div>
          <div><h3 className="mb-2 text-[13px] font-medium">Short size by Trade Score</h3><Table head={["Trade Score", "% of portfolio"]} rows={(sh.sizing_tiers ?? []).map((t: O) => [range(t), `${t.pct}%`])} /></div>
        </div>
        <h3 className="mb-1 mt-9 text-[13px] font-medium">Portfolio limits</h3><KV o={sz} />
        <h3 className="mb-1 mt-9 text-[13px] font-medium">Short book limits</h3><KV o={sh.limits ?? {}} />
      </Block>

      <Block id="plan" title="Price plan" note="Entry, stop and target are computed before an order is placed.">
        <div className="grid gap-x-14 gap-y-8 md:grid-cols-2">
          <div><h3 className="mb-1 text-[13px] font-medium">Entry</h3><KV o={pp.entry ?? {}} /></div><div><h3 className="mb-1 text-[13px] font-medium">Stop</h3><KV o={pp.stop ?? {}} /></div>
          <div><h3 className="mb-2 text-[13px] font-medium">Target by Trade Score (multiple of risk)</h3><Table head={["Trade Score", "Reward : risk"]} rows={(pp.target?.multiple_by_tier ?? []).map((t: O) => [range(t), `${t.r}R`])} /><div className="mt-3"><KV o={Object.fromEntries(Object.entries(pp.target ?? {}).filter(([, v]) => typeof v !== "object"))} /></div></div>
          <div><h3 className="mb-1 text-[13px] font-medium">Management</h3><KV o={pp.manage ?? {}} /></div>
        </div>
      </Block>

      <Block id="exits" title="Exits" note="Every position leaves by target, stop, or the day-3 rule."><KV o={ex} /></Block>

      <Block id="short" title="Shorting" note="Bad news can be traded by selling short, under tighter rules."><div className="grid gap-x-14 gap-y-8 md:grid-cols-2"><div><h3 className="mb-1 text-[13px] font-medium">Gates</h3><KV o={sh.gates ?? {}} /></div><div><h3 className="mb-1 text-[13px] font-medium">Eligibility</h3><KV o={sh.eligibility ?? {}} /></div><div><h3 className="mb-1 text-[13px] font-medium">Extra exits</h3><KV o={sh.extra_exits ?? {}} /></div></div></Block>

      <Block id="trust" title="Source trust" note="The starting value is the prior. The learned value moves with closed trades.">
        <div className="space-y-3">{data.learnedTrust.map((t) => <div key={t.source} className="grid grid-cols-[140px_1fr_96px] items-center gap-4 text-[13px]"><span>{label(t.source)}</span><div className="relative"><Bar value={t.learned * 100} /><div className="absolute -top-[3px] h-[11px] w-[2px] bg-faint" style={{ left: `${t.prior * 100}%` }} title="starting value" /></div><span className="num text-right"><span className="text-faint">{t.prior.toFixed(2)}</span> → {t.learned.toFixed(2)}</span></div>)}</div>
        <h3 className="mb-1 mt-9 text-[13px] font-medium">How trust is learned</h3><KV o={lr} />
      </Block>

      <Block id="example" title="Worked example">{worked ? <Md src={worked} /> : <p className="text-[13px] text-mute">No worked example in the document.</p>}</Block>
      <details className="card p-6"><summary className="cursor-pointer text-[13.5px] font-semibold">Full rubric document</summary><div className="mt-4"><Md src={data.markdown} /></div></details>
    </div>
  );
}
