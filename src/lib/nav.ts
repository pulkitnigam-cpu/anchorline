export const KARTHIK_TABS = [
  { id: "overview", label: "Overview" }, { id: "positions", label: "Positions" }, { id: "history", label: "History" },
  { id: "news", label: "News & Signals" }, { id: "workflow", label: "Workflow" }, { id: "rubrics", label: "Rubrics" },
  { id: "learning", label: "Learning" }, { id: "costs", label: "Costs & Health" },
] as const;
export const FAMILY_TABS = [{ id: "overview", label: "Overview" }, { id: "positions", label: "Positions" }, { id: "history", label: "History" }, { id: "news", label: "News & Signals" }] as const;
export const ANAND_TABS = [{ id: "overview", label: "Summary" }, { id: "workflow", label: "Workflow" }] as const;
export type TabId = (typeof KARTHIK_TABS)[number]["id"];
export const ROLES = [{ id: "karthik", label: "Karthik", href: "/karthik" }, { id: "family", label: "Family", href: "/family/1" }, { id: "anand", label: "Anand", href: "/anand" }] as const;
export function roleFromPath(p: string) { return p.startsWith("/family") ? "family" : p.startsWith("/anand") ? "anand" : "karthik"; }
export function tabsFor(role: string) { return role === "family" ? FAMILY_TABS : role === "anand" ? ANAND_TABS : KARTHIK_TABS; }
/** Trading tabs sit in the main tab line; system pages live in the right-hand System menu (all `?tab=` ids and routes keep working). */
export const TRADING_IDS = ["overview", "positions", "history", "news", "learning"] as const;
export const SYSTEM_ITEMS = [
  { id: "workflow", label: "Workflow", href: "/karthik?tab=workflow", icon: "workflow" }, { id: "rubrics", label: "Rubrics", href: "/karthik?tab=rubrics", icon: "rubrics" },
  { id: "costs", label: "Costs", href: "/karthik?tab=costs", icon: "costs" }, { id: "health", label: "Health", href: "/health", icon: "health" },
] as const;
export function systemActive(path: string, tab: string | null) {
  if (path === "/workflow") return "workflow"; if (path === "/rubrics") return "rubrics"; if (path === "/health") return "health";
  if (roleFromPath(path) === "karthik" && !path.startsWith("/trade") && (tab === "workflow" || tab === "rubrics" || tab === "costs")) return tab; return null;
}
