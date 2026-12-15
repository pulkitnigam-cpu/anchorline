"use client";
import { usePoll, useMedia, useNow } from "@/lib/hooks";
import { ago, spct, sign } from "@/lib/fmt";
import type { TickerItem } from "@/lib/types";
import { useDrawer } from "./DrawerContext";

function Item({ it, now, onOpen }: { it: TickerItem; now: number; onOpen: (id: number) => void }) {
  if (it.kind === "quote") { const s = sign(it.changePct ?? 0); return <span className="flex items-center gap-1.5 px-5 text-[12px]"><span className="font-medium">{it.sym}</span><span className={`num ${s}`}>{s === "up" ? "▲" : s === "down" ? "▼" : ""} {spct(it.changePct ?? 0).replace(/^[+-]/, "")}</span></span>; }
  const dot = it.direction === "POSITIVE" ? "var(--up)" : it.direction === "NEGATIVE" ? "var(--down)" : "var(--faint)";
  const internal = it.url?.startsWith("/trade/"); const body = (<><span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: dot }} /><span>{it.text}</span>{it.at && <span className="text-faint">{ago(it.at, now)}</span>}</>);
  const cls = "flex items-center gap-2 px-5 text-[12px] text-mute transition-colors hover:text-ink";
  return internal ? <button className={cls} onClick={() => onOpen(Number(it.url!.split("/").pop()))}>{body}</button> : it.url ? <a className={cls} href={it.url} target="_blank" rel="noreferrer">{body}</a> : <span className={cls}>{body}</span>;
}
export function TickerBar() {
  const { data } = usePoll<TickerItem[]>("/api/ticker", 60000); const reduce = useMedia("(prefers-reduced-motion: reduce)"); const { open } = useDrawer(); const now = useNow(30000);
  const items = data ?? [];
  const row = (k: string) => <div key={k} className="flex shrink-0 items-center" aria-hidden={k === "b"}>{items.map((it, i) => <span key={i} className="flex items-center">{i > 0 && <span className="h-3 w-px bg-line" />}<Item it={it} now={now} onOpen={open} /></span>)}</div>;
  return (
    <div className="marquee fixed inset-x-0 bottom-0 z-30 h-8 overflow-hidden border-t border-line bg-surface/95 backdrop-blur" role="region" aria-label="Latest news">
      <div className="absolute inset-y-0 left-0 z-10 flex items-center bg-surface pl-4 pr-3 text-[11px] font-medium text-mute"><span className="mr-2 h-[6px] w-[6px] rounded-full bg-up breathe" />News</div>
      <div className="marquee-mask h-full pl-16">
        {items.length === 0 ? <div className="flex h-full items-center px-5 text-[12px] text-faint">Waiting for headlines</div> :
          <div className="marquee-track h-full items-center" style={{ ["--dur" as string]: `${Math.max(60, items.length * 7)}s` }}>{row("a")}{!reduce && row("b")}</div>}
      </div>
    </div>
  );
}
