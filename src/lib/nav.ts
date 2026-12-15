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
