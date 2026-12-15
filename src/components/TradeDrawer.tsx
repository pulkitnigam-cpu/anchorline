"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useDrawer } from "./DrawerContext";
import { TradeDetail } from "./TradeDetail";

export function TradeDrawer({ id }: { id: number }) {
  const { close } = useDrawer();
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === "Escape" && close(); window.addEventListener("keydown", f); document.body.style.overflow = "hidden"; return () => { window.removeEventListener("keydown", f); document.body.style.overflow = ""; }; }, [close]);
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Trade detail">
      <div className="fade-in absolute inset-0 bg-[rgba(8,16,28,.35)]" onClick={close} />
      <div className="drawer-in absolute inset-y-0 right-0 flex w-full max-w-[600px] flex-col border-l border-line bg-surface shadow-[var(--shadow)]">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-5 text-[12px]">
          <Link href={`/trade/${id}`} className="link">Open as page</Link>
          <button onClick={close} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-md text-mute hover:bg-wash hover:text-ink"><svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5" fill="none"><path d="M2 2l10 10M12 2L2 12" /></svg></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6 pb-24"><TradeDetail id={id} /></div>
      </div>
    </div>
  );
}
