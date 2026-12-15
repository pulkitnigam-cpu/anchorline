"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Poster } from "./Poster";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
function canWebGL() { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } }

/**
 * Desktop (a mouse and >= 900px): the live 3D scene, with a pre-rendered frame of it shown while it loads or if WebGL is off.
 * Phones and tablets: a light static poster. The layer fades out over the second screen and stops rendering once hidden.
 */
export function HeroScene() {
  const [mode, setMode] = useState<"pending" | "3d" | "static">("pending"); const [ready, setReady] = useState(false); const [active, setActive] = useState(true);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const desktop = innerWidth >= 900 && matchMedia("(any-pointer: fine)").matches;
    setMode(desktop && canWebGL() ? "3d" : "static");
    let hidden = false; let onscreen = true;
    const sync = () => setActive(!hidden && onscreen);
    const vis = () => { hidden = document.hidden; sync(); };
    const sc = () => {
      const o = 1 - Math.min(1, Math.max(0, (scrollY - innerHeight * 0.55) / (innerHeight * 0.6)));
      if (layer.current) layer.current.style.opacity = String(o);
      const now = o > 0.01; if (now !== onscreen) { onscreen = now; sync(); }
    };
    sc(); document.addEventListener("visibilitychange", vis); addEventListener("scroll", sc, { passive: true });
    return () => { document.removeEventListener("visibilitychange", vis); removeEventListener("scroll", sc); };
  }, []);
  return (
    <div ref={layer} className="pointer-events-none fixed inset-0 z-0" aria-hidden data-hero={mode}>
      <Poster className="absolute inset-0 min-[900px]:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hero-3d.webp" alt="" fetchPriority="high" className={`absolute inset-0 hidden h-full w-full object-cover transition-opacity duration-700 min-[900px]:block ${mode === "3d" && ready ? "opacity-0" : "opacity-100"}`} />
      {mode === "3d" && <div className="absolute inset-0"><Scene active={active} onReady={() => setTimeout(() => setReady(true), 500)} /></div>}
      {/* reading scrim: keeps the headline column calm over the scene */}
      <div className="hero-scrim pointer-events-none absolute inset-0" />
    </div>
  );
}
