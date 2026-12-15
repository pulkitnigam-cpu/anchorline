"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
const Ctx = createContext<{ id: number | null; open: (id: number) => void; close: () => void }>({ id: null, open: () => {}, close: () => {} });
export const useDrawer = () => useContext(Ctx);
export function DrawerProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const read = () => { const t = new URLSearchParams(location.search).get("trade"); setId(t ? Number(t) : null); };
    read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, []);
  const open = useCallback((n: number) => { const u = new URL(location.href); u.searchParams.set("trade", String(n)); history.pushState(null, "", u); setId(n); }, []);
  const close = useCallback(() => { const u = new URL(location.href); u.searchParams.delete("trade"); history.replaceState(null, "", u); setId(null); }, []);
  return <Ctx.Provider value={{ id, open, close }}>{children}</Ctx.Provider>;
}
