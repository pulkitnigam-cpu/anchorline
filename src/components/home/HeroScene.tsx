"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Poster } from "./Poster";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
function canWebGL() { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } }

export function HeroScene() {
  const [mode, setMode] = useState<"pending" | "3d" | "static">("pending"); const [ready, setReady] = useState(false); const [active, setActive] = useState(true);
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
    const weak = (innerWidth < 700 && navigator.hardwareConcurrency <= 4) || mem < 2;
    setMode(reduce || weak || !canWebGL() ? "static" : "3d");
    const vis = () => setActive(!document.hidden); document.addEventListener("visibilitychange", vis); return () => document.removeEventListener("visibilitychange", vis);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden>
      <Poster className={`absolute inset-0 transition-opacity duration-700 ${mode === "3d" && ready ? "opacity-0" : "opacity-100"}`} />
      {mode === "3d" && <div className="pointer-events-auto absolute inset-0"><Scene active={active} onReady={() => setTimeout(() => setReady(true), 400)} /></div>}
    </div>
  );
}
