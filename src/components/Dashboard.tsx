"use client";
import { Suspense } from "react";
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
  const t = allowed.find((x) => x.id === sp.get("tab")) ?? allowed[0]; useTitle(t.label);
  return <div key={t.id} className="fade-in">{{
    overview: <Overview view={view} />, positions: <Positions view={view} />, history: <History view={view} />, news: <News />,
    workflow: <Workflow />, rubrics: <Rubrics />, learning: <Learning />, costs: <Costs />,
  }[t.id]}</div>;
}
export function Dashboard({ view }: { view: View }) { return <Suspense fallback={null}><Inner view={view} /></Suspense>; }
