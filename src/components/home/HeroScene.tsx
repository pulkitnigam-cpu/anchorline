"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Poster } from "./Poster";

const Scene = dynamic(() => import("./Scene"), { ssr: false });
function canWebGL() { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } }

export function HeroScene() {
  const [mode, setMode] = useState<"pending" | "3d" | "static">("pending"); const [ready, setReady] = useState(false); const [active, setActive] = useState(true);
  useEffect(() => {
    // 3D is a desktop experience: any screen with a mouse/trackpad and at least 900px wide gets it, whatever the OS motion setting.
    // Phones and tablets (touch-first or narrow) get the static poster. Only a browser with no WebGL at all falls back on desktop.
    const desktop = innerWidth >= 900 && matchMedia("(any-pointer: fine)").matches;
    setMode(desktop && canWebGL() ? "3d" : "static");
    const vis = () => setActive(!document.hidden); document.addEventListener("visibilitychange", vis); return () => document.removeEventListener("visibilitychange", vis);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden data-hero={mode}>
      {/* Phones: light SVG poster. Desktop: a pre-rendered frame of the real 3D scene, shown while the scene loads or if WebGL is off. */}
      <Poster className={`absolute inset-0 min-[900px]:hidden`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/hero-3d.webp" alt="" fetchPriority="high" className={`absolute inset-0 hidden h-full w-full object-cover transition-opacity duration-700 min-[900px]:block ${mode === "3d" && ready ? "opacity-0" : "opacity-100"}`} />
      {mode === "3d" && <div className="pointer-events-auto absolute inset-0"><Scene active={active} onReady={() => setTimeout(() => setReady(true), 400)} /></div>}
    </div>
  );
}
