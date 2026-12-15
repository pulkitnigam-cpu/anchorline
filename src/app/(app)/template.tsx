"use client";
import type { ReactNode } from "react";
import { m } from "motion/react";
import { EASE } from "@/components/motion";

/** Route transition: short fade + 8px rise. Re-mounts on every navigation between pages. */
export default function Template({ children }: { children: ReactNode }) {
  return <m.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE }}>{children}</m.div>;
}
