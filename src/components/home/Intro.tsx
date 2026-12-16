"use client";
import { useEffect, useState } from "react";
import { m } from "motion/react";

const SPLIT = [0.76, 0, 0.24, 1] as const;
const EASE = [0.22, 1, 0.36, 1] as const;

/** The anchor mark drawn in brass, used only by the opening sequence. */
function AnchorMark() {
  return (
    <svg viewBox="0 0 64 80" width="92" height="115" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="32" cy="9" r="6" />
      <path d="M18 23h28M32 15v61M7 50c1 16 11 26 25 26s24-10 25-26" />
      <path d="M3 56l4-7 6 5M61 56l-4-7-6 5" />
    </svg>
  );
}

/**
 * Opening sequence: a brass horizon draws across the dark, the anchor rises out of it,
 * then the screen parts from that line to reveal the hero. Once per visit; skipped for
 * reduced motion and hidden entirely when scripting is off (see the noscript rule).
 */
export function Intro({ onReveal }: { onReveal: () => void }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const skip = matchMedia("(prefers-reduced-motion: reduce)").matches || sessionStorage.getItem("al-intro") === "1";
    if (skip) { setOn(false); onReveal(); return; }
    sessionStorage.setItem("al-intro", "1");
    const html = document.documentElement; html.style.overflow = "hidden";
    const a = setTimeout(onReveal, 2050);
    const b = setTimeout(() => { setOn(false); html.style.overflow = ""; }, 3100);
    return () => { clearTimeout(a); clearTimeout(b); html.style.overflow = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!on) return null;
  return (
    <div className="intro fixed inset-0 z-50" aria-hidden>
      <m.div className="absolute inset-x-0 top-0 h-1/2 bg-[var(--paper)]" initial={{ y: 0 }} animate={{ y: "-100%" }} transition={{ duration: 1.05, ease: SPLIT, delay: 1.95 }} />
      <m.div className="absolute inset-x-0 bottom-0 h-1/2 bg-[var(--paper)]" initial={{ y: 0 }} animate={{ y: "100%" }} transition={{ duration: 1.05, ease: SPLIT, delay: 1.95 }} />
      <m.div className="absolute inset-0" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.45, ease: "easeOut", delay: 1.85 }}>
        <m.div className="absolute inset-x-[6vw] top-1/2 h-px origin-center bg-[var(--brass)]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.95, ease: EASE, delay: 0.25 }} />
        <div className="absolute left-1/2 top-1/2 h-[124px] w-[104px] -translate-x-1/2 -translate-y-full overflow-hidden">
          <m.div className="flex h-full items-end justify-center text-[var(--brass)]" initial={{ y: "105%" }} animate={{ y: "0%" }} transition={{ duration: 0.85, ease: EASE, delay: 0.95 }}><AnchorMark /></m.div>
        </div>
      </m.div>
    </div>
  );
}
