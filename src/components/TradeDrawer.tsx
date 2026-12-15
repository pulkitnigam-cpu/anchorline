"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { m } from "motion/react";
import { useDrawer } from "./DrawerContext";
import { TradeDetail } from "./TradeDetail";
import { EASE } from "./motion";

const FOCUSABLE = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';

export function TradeDrawer({ id }: { id: number }) {
  const { close } = useDrawer(); const panel = useRef<HTMLDivElement>(null); const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null; closeBtn.current?.focus({ preventScroll: true });
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const els = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)); if (!els.length) return;
      const first = els[0], last = els[els.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || !panel.current.contains(a))) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (a === last || !panel.current.contains(a))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", f); document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", f); document.body.style.overflow = ""; if (prev && document.contains(prev)) prev.focus({ preventScroll: true }); };
  }, [close]);
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Trade detail">
      <m.div className="absolute inset-0 bg-[rgba(8,16,28,.35)] backdrop-blur-[2px]" onClick={close} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
      <m.div ref={panel} className="absolute inset-y-0 right-0 flex w-full max-w-[600px] flex-col border-l border-line bg-surface shadow-[var(--elev-pop)]"
        initial={{ x: "100%", opacity: 0.6 }} animate={{ x: 0, opacity: 1, transition: { type: "spring", stiffness: 380, damping: 40, mass: 0.9 } }} exit={{ x: "100%", opacity: 0, transition: { duration: 0.2, ease: EASE } }}>
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-line bg-[color-mix(in_srgb,var(--wash)_50%,var(--surface))] px-5 text-[12px]">
          <Link href={`/trade/${id}`} className="link">Open as page</Link>
          <button ref={closeBtn} onClick={close} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-[var(--r-ctl)] text-mute hover:bg-wash hover:text-ink"><svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5" fill="none"><path d="M2 2l10 10M12 2L2 12" /></svg></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6 pb-24"><TradeDetail id={id} /></div>
      </m.div>
    </div>
  );
}
