"use client";
import { useRef, useState } from "react";
import { AnimatePresence, m, useMotionValue, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";

const EASE = [0.22, 1, 0.36, 1] as const;

export const STAGES = [
  { n: "01", name: "Ingest", does: "Collects news from SEC filings, official releases, company pages, Alpaca and RSS feeds, and removes duplicates." },
  { n: "02", name: "News Analyst", does: "Reads each item, decides what happened, how big it is, and whether it is good or bad news. Gives it an Event Score." },
  { n: "03", name: "Sector Strategist", does: "Checks whether the sector is actually moving the way the news says, or if the move is already priced in." },
  { n: "04", name: "Stock Selector", does: "Chooses the single best company in the sector and writes the plain-language reason." },
  { n: "05", name: "Risk Officer", does: "Checks every hard limit: position cap, cash buffer, sector cap, daily loss. Can veto any trade." },
  { n: "06", name: "Executor", does: "Places the bracket order on the Alpaca paper account with the entry, stop and target." },
];

/**
 * Pinned showcase: while the section scrolls, the stage name is set huge behind a single
 * trade ticket, each stage in its own colour, and the ticket tilts toward the pointer.
 * Reduced motion gets the same content as a plain list.
 */
export function Gates({ still }: { still: boolean }) {
  if (still) return <GatesList />;
  return <GatesPinned />;
}

function GatesList() {
  return (
    <ol className="mx-auto mt-14 grid max-w-[1080px] gap-px overflow-hidden rounded-[var(--r-sheet)] border border-[var(--line)] bg-[var(--line)]">
      {STAGES.map((s, i) => (
        <li key={s.n} className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-6 bg-[var(--paper)] p-7 sm:grid-cols-[96px_minmax(0,1fr)_minmax(0,1.3fr)]">
          <span className="figure text-[36px] leading-none" style={{ color: `var(--stage-${i + 1})` }}>{s.n}</span>
          <h3 className="display text-[26px] leading-[1.05]">{s.name}</h3>
          <p className="col-span-2 mt-2 text-[16px] leading-[1.6] text-[var(--mute)] sm:col-span-1 sm:mt-0">{s.does}</p>
        </li>
      ))}
    </ol>
  );
}

function GatesPinned() {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => setI(Math.min(STAGES.length - 1, Math.max(0, Math.floor(p * STAGES.length * 0.999)))));
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);

  // Pointer tilt (mouse only), sprung so it settles rather than snaps.
  const rx = useMotionValue(0), ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 120, damping: 16 }), sry = useSpring(ry, { stiffness: 120, damping: 16 });
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 16); rx.set(-((e.clientY - r.top) / r.height - 0.5) * 12);
  };
  const leave = () => { rx.set(0); ry.set(0); };

  const s = STAGES[i]; const color = `var(--stage-${i + 1})`;
  return (
    <div ref={ref} className="relative" style={{ height: `${STAGES.length * 75 + 100}vh` }}>
      <div className="sticky top-0 flex h-[100svh] flex-col overflow-hidden" onPointerMove={move} onPointerLeave={leave}>
        <div className="mx-auto flex w-full max-w-[1280px] items-baseline justify-between px-6 pt-28 sm:px-10">
          <h2 className="display text-[clamp(24px,2.4vw,34px)] leading-[1.05]">How an idea becomes a trade.</h2>
          <span className="figure text-[15px] text-[var(--mute)]"><span style={{ color }}>{s.n}</span> / 0{STAGES.length}</span>
        </div>

        <div className="relative grid flex-1 place-items-center [perspective:1200px]">
          {/* The stage name, set huge behind the ticket. */}
          <AnimatePresence mode="popLayout" initial={false}>
            <m.div key={s.name} aria-hidden className="display pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 select-none whitespace-nowrap text-center leading-[0.9]"
              style={{ color, fontSize: `min(15vw, ${150 / s.name.length}vw)` }}
              initial={{ opacity: 0, y: 70, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -70, filter: "blur(6px)" }}
              transition={{ duration: 0.7, ease: EASE }}>{s.name}</m.div>
          </AnimatePresence>

          {/* The ticket: one stage at a time, tilting toward the pointer. */}
          <m.article style={{ rotateX: srx, rotateY: sry }} className="ticket grained relative w-[min(340px,82vw)] rounded-[18px] p-7 [transform-style:preserve-3d]">
            <AnimatePresence mode="wait" initial={false}>
              <m.div key={s.n} initial={{ opacity: 0, y: 12, rotate: i % 2 ? 1.5 : -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.45, ease: EASE }}>
                <div className="flex items-center justify-between text-[13px] text-[var(--mute)]"><span>Stage {s.n}</span><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden /></div>
                <h3 className="display mt-10 text-[30px] leading-[1.02]">{s.name}</h3>
                <p className="mt-4 text-[15.5px] leading-[1.6] text-[var(--mute)]">{s.does}</p>
                <div className="mt-8 border-t border-dashed border-[var(--line)] pt-4 text-[13px] text-[var(--mute)]">Anchorline Capital</div>
              </m.div>
            </AnimatePresence>
          </m.article>
        </div>

        {/* Progress along the six stages. */}
        <div className="mx-auto w-full max-w-[1280px] px-6 pb-10 sm:px-10">
          <ol className="hidden grid-cols-6 gap-4 text-[13px] sm:grid">
            {STAGES.map((x, k) => <li key={x.n} className="transition-colors duration-500" style={{ color: k === i ? `var(--stage-${k + 1})` : "var(--faint)" }}>{x.name}</li>)}
          </ol>
          <div className="mt-3 h-px w-full bg-[var(--line)]"><m.div className="h-px origin-left bg-[var(--brass)]" style={{ scaleX: bar }} /></div>
        </div>
      </div>
    </div>
  );
}
