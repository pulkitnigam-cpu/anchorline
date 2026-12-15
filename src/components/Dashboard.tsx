"use client";
import { Suspense, useEffect, useRef } from "react";
import { m } from "motion/react";
import { EASE } from "./motion";
import { useSearchParams } from "next/navigation";
import { useTitle } from "@/lib/useTitle";
import { KARTHIK_TABS, FAMILY_TABS, ANAND_TABS } from "@/lib/nav";
import type { View } from "@/lib/types";
import { Overview } from "./tabs/Overview";
import { Positions } from "./tabs/Positions";
import { History } from "./tabs/History";
import { News } from "./tabs/News";
import { Workflow } from "./tabs/Workflow";
import { Rubrics } from "./tabs/Rubrics";
import { Learning } from "./tabs/Learning";
import { Costs } from "./tabs/Costs";

function Inner({ view }: { view: View }) {
  const sp = useSearchParams(); const allowed: readonly { id: string; label: string }[] = view === "family" ? FAMILY_TABS : view === "anand" ? ANAND_TABS : KARTHIK_TABS;
  const t = allowed.find((x) => x.id === sp.get("tab")) ?? allowed[0]; useTitle(t.label); const prevTab = useRef<string | null>(null); const skipIn = prevTab.current === null;
  // Direction-aware tab change: the new panel slides in from the side you moved toward; its cards settle in with a short stagger (CSS .tab-enter).
  const idx = allowed.findIndex((x) => x.id === t.id); const prevIdx = allowed.findIndex((x) => x.id === prevTab.current); const dir = prevIdx < 0 ? 0 : idx > prevIdx ? 1 : -1;
  const still = typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => { prevTab.current = t.id; }, [t.id]);
  return <m.div key={t.id} className={skipIn ? undefined : "tab-enter"} initial={skipIn ? false : { opacity: 0, x: still ? 0 : dir * 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.42, ease: EASE }}>{{
    overview: <Overview view={view} />, positions: <Positions view={view} />, history: <History view={view} />, news: <News />,
    workflow: <Workflow />, rubrics: <Rubrics />, learning: <Learning />, costs: <Costs />,
  }[t.id]}</m.div>;
}
export function Dashboard({ view }: { view: View }) { return <Suspense fallback={null}><Inner view={view} /></Suspense>; }
