"use client";
/**
 * Home hero: a polished brass anchor over a living 3D market.
 * - Cursor: a warm light follows the pointer, so reflections sweep across the metal; the anchor turns to face it.
 * - Scroll: the camera descends and the anchor sinks into the candlestick field ("dropping anchor").
 * - Post: selective bloom on the emissive equity line, a vignette and a fine film grain.
 * Desktop only (HeroScene decides); phones get a static poster.
 */
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Environment, Lightformer, MeshReflectorMaterial } from "@react-three/drei";
import { EffectComposer, Bloom, Vignette, Noise } from "@react-three/postprocessing";

/* Palette, in one place. P&L candles keep the brief's green/red; everything else is warm brass on warm black. */
const C = {
  ground: "#0d0a07", fog: "#0d0a07", brass: "#d6ab5c", brassDeep: "#a9813f",
  line: "#ffd58a", lineHalo: "#f2b250", up: "#00b386", down: "#e5484d", back: "#6b5a43", backDim: "#4a3f31",
  key: "#ffd9a0", rim: "#a9bccd", lamp: "#ffe2b0",
};

function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const N = 64;
interface Candle { x: number; o: number; c: number; h: number; l: number; z: number; row: number }

/** Shared scroll progress: 0 at the top, 1 after one viewport. */
const scroll = { p: 0 };

function useSeries() {
  return useMemo(() => {
    const rows: Candle[][] = []; const closes: THREE.Vector3[] = [];
    [0, 1, 2].forEach((row) => {
      const r = rng(23 + row * 11); let p = -2.6; const arr: Candle[] = []; const z = row === 0 ? -0.6 : row === 1 ? -4 : -8;
      const span = row === 0 ? 0.13 : 0.19; const x0 = row === 0 ? -0.9 : -4.4;
      for (let i = 0; i < N; i++) {
        const o = p; const c = o + 0.075 + (r() - 0.46) * 0.42; const h = Math.max(o, c) + r() * 0.22; const l = Math.min(o, c) - r() * 0.22; p = c;
        arr.push({ x: x0 + i * span, o, c, h, l, z, row });
        if (row === 0) closes.push(new THREE.Vector3(x0 + i * span, c, z + 0.05));
      }
      rows.push(arr);
    });
    const curve = new THREE.CatmullRomCurve3(closes.filter((_, i) => i % 2 === 0), false, "catmullrom", 0.5);
    return { rows, curve };
  }, []);
}

function Candles({ rows, grow }: { rows: Candle[][]; grow: React.MutableRefObject<number> }) {
  const body = useRef<THREE.InstancedMesh>(null); const wick = useRef<THREE.InstancedMesh>(null); const all = useMemo(() => rows.flat(), [rows]);
  const tmp = useMemo(() => new THREE.Object3D(), []); const done = useRef(false);
  useEffect(() => {
    if (!body.current || !wick.current) return; const col = new THREE.Color();
    all.forEach((c, i) => {
      const up = c.c >= c.o;
      col.set(c.row === 0 ? (up ? C.up : C.down) : c.row === 1 ? C.back : C.backDim);
      body.current!.setColorAt(i, col); wick.current!.setColorAt(i, col.clone().multiplyScalar(0.75));
    });
    body.current.instanceColor!.needsUpdate = true; wick.current.instanceColor!.needsUpdate = true;
  }, [all]);
  useFrame(() => {
    if (!body.current || !wick.current) return; const t = grow.current; if (done.current && t >= 1) return;
    all.forEach((c, i) => {
      const k = Math.min(1, Math.max(0, t * 1.7 - ((i % N) / N) * 0.7)); const e = 1 - Math.pow(1 - k, 3);
      const bh = Math.max(0.05, Math.abs(c.c - c.o)) * e; const by = (c.o + c.c) / 2;
      tmp.position.set(c.x, by * (0.4 + 0.6 * e) - 0.3 * (1 - e), c.z); tmp.scale.set(0.09, bh, 0.09); tmp.updateMatrix(); body.current!.setMatrixAt(i, tmp.matrix);
      const wh = (c.h - c.l) * e; tmp.position.set(c.x, ((c.h + c.l) / 2) * (0.4 + 0.6 * e) - 0.3 * (1 - e), c.z); tmp.scale.set(0.018, Math.max(0.02, wh), 0.018); tmp.updateMatrix(); wick.current!.setMatrixAt(i, tmp.matrix);
    });
    body.current.instanceMatrix.needsUpdate = true; wick.current.instanceMatrix.needsUpdate = true; if (t >= 1) done.current = true;
  });
  return (<>
    <instancedMesh ref={body} args={[undefined, undefined, all.length]} frustumCulled={false}><boxGeometry /><meshStandardMaterial roughness={0.35} metalness={0.25} /></instancedMesh>
    <instancedMesh ref={wick} args={[undefined, undefined, all.length]} frustumCulled={false}><boxGeometry /><meshStandardMaterial roughness={0.6} /></instancedMesh>
  </>);
}

/** The equity line: a bright core (blooms) with two soft halos, drawn in over the first seconds. */
function RiseLine({ curve, grow }: { curve: THREE.CatmullRomCurve3; grow: React.MutableRefObject<number> }) {
  const geos = useMemo(() => [0.02, 0.055, 0.14].map((r) => new THREE.TubeGeometry(curve, 320, r, 10, false)), [curve]);
  const head = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const p = Math.min(1, Math.max(0, (grow.current - 0.15) / 0.85)); const e = 1 - Math.pow(1 - p, 3);
    geos.forEach((g) => { const total = g.index!.count; g.setDrawRange(0, Math.floor((total * e) / 3) * 3); });
    if (head.current) { head.current.position.copy(curve.getPoint(Math.min(0.999, e))); head.current.visible = e > 0.01; }
  });
  return (<group>
    <mesh geometry={geos[0]} frustumCulled={false}><meshBasicMaterial color={new THREE.Color(C.line).multiplyScalar(2.2)} toneMapped={false} /></mesh>
    <mesh geometry={geos[1]} frustumCulled={false}><meshBasicMaterial color={C.lineHalo} transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} /></mesh>
    <mesh geometry={geos[2]} frustumCulled={false}><meshBasicMaterial color={C.lineHalo} transparent opacity={0.07} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} /></mesh>
    <mesh ref={head}><sphereGeometry args={[0.075, 20, 20]} /><meshBasicMaterial color={new THREE.Color(C.lamp).multiplyScalar(3)} toneMapped={false} /></mesh>
  </group>);
}

/** A classic admiralty anchor in polished brass: ring, stock, shank, crown, arms and beveled flukes. */
function Anchor({ x }: { x: number }) {
  const g = useRef<THREE.Group>(null); const { pointer } = useThree(); const rot = useRef({ x: 0, y: 0 });
  const parts = useMemo(() => {
    const v = (px: number, py: number, pz = 0) => new THREE.Vector3(px, py, pz);
    const tube = (pts: THREE.Vector3[], r: number, seg = 96) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.5), seg, r, 32, false);
    const arc: THREE.Vector3[] = []; for (let i = 0; i <= 48; i++) { const a = Math.PI * (0.04 + 0.92 * (i / 48)); arc.push(v(-Math.cos(a) * 1.5, -1.05 - Math.sin(a) * 0.95)); }
    const sh = new THREE.Shape(); sh.moveTo(0, 0.46); sh.quadraticCurveTo(0.36, 0.12, 0.5, -0.24); sh.quadraticCurveTo(0.13, -0.09, 0, -0.12); sh.quadraticCurveTo(-0.13, -0.09, -0.5, -0.24); sh.quadraticCurveTo(-0.36, 0.12, 0, 0.46);
    const fluke = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 10, curveSegments: 32 }); fluke.center();
    return {
      shank: tube([v(0, 1.42), v(0, -1.9)], 0.12, 48), stock: new THREE.CapsuleGeometry(0.085, 1.7, 12, 32), arc: tube(arc, 0.115),
      ring: new THREE.TorusGeometry(0.34, 0.075, 40, 120), collar: new THREE.TorusGeometry(0.15, 0.05, 24, 64), crown: new THREE.SphereGeometry(0.16, 48, 48), fluke,
    };
  }, []);
  useFrame((st, dt) => {
    if (!g.current) return; const t = st.clock.elapsedTime; const p = scroll.p;
    const ty = Math.sin(t * 0.3) * 0.18 + pointer.x * 0.85 + p * Math.PI * 0.9; const tx = -pointer.y * 0.3 + p * 0.25;
    const k = Math.min(1, dt * 3.2); rot.current.y += (ty - rot.current.y) * k; rot.current.x += (tx - rot.current.x) * k;
    g.current.rotation.set(rot.current.x, rot.current.y, Math.sin(t * 0.4) * 0.03);
    g.current.position.set(x, -0.05 + Math.sin(t * 0.55) * 0.08 - p * 2.6, 0.9);
  });
  const metal = <meshPhysicalMaterial color={C.brass} metalness={1} roughness={0.14} clearcoat={0.9} clearcoatRoughness={0.06} envMapIntensity={1.45} />;
  return (<group ref={g} scale={0.98}>
    <mesh geometry={parts.ring} position={[0, 1.78, 0]}>{metal}</mesh>
    <mesh geometry={parts.collar} position={[0, 1.4, 0]} rotation={[Math.PI / 2, 0, 0]}>{metal}</mesh>
    <mesh geometry={parts.stock} position={[0, 1.05, 0]} rotation={[0, 0, Math.PI / 2]}>{metal}</mesh>
    <mesh geometry={parts.shank}>{metal}</mesh>
    <mesh geometry={parts.arc}>{metal}</mesh>
    <mesh geometry={parts.crown} position={[0, -1.98, 0]}>{metal}</mesh>
    <mesh geometry={parts.fluke} position={[-1.5, -1.0, 0]} rotation={[0, 0, -0.98]}>{metal}</mesh>
    <mesh geometry={parts.fluke} position={[1.5, -1.0, 0]} rotation={[0, 0, 0.98]}>{metal}</mesh>
  </group>);
}

/** The cursor's lantern: a warm light that tracks the pointer in front of the anchor, with a faint visible glow. */
function CursorLight() {
  const light = useRef<THREE.PointLight>(null); const glow = useRef<THREE.Mesh>(null); const { pointer, viewport } = useThree(); const pos = useRef(new THREE.Vector3(2, 1, 3.4));
  useFrame((_, dt) => {
    const target = new THREE.Vector3((pointer.x * viewport.width) / 2.2, (pointer.y * viewport.height) / 2.2, 3.4);
    pos.current.lerp(target, Math.min(1, dt * 5));
    light.current?.position.copy(pos.current); glow.current?.position.copy(pos.current);
  });
  return (<>
    <pointLight ref={light} intensity={70} distance={12} decay={2} color={C.lamp} />
    <mesh ref={glow}><sphereGeometry args={[0.05, 16, 16]} /><meshBasicMaterial color={new THREE.Color(C.lamp).multiplyScalar(4)} toneMapped={false} transparent opacity={0.85} /></mesh>
  </>);
}

/** Procedural lamp-lit studio (no network): a big warm softbox, a cool faint rim, a warm floor bounce. */
function Studio() {
  return (<Environment resolution={256} frames={1}>
    <color attach="background" args={[C.ground]} />
    <Lightformer form="rect" intensity={3.4} position={[-5, 5, 5]} scale={[8, 4, 1]} color={C.key} />
    <Lightformer form="rect" intensity={1.1} position={[6, 1, 2]} scale={[2, 7, 1]} color={C.rim} />
    <Lightformer form="rect" intensity={1.6} position={[0, -4, 4]} scale={[12, 1.5, 1]} color={C.brassDeep} />
    <Lightformer form="ring" intensity={1.8} position={[2, 6, -5]} scale={4} color={C.key} />
  </Environment>);
}

function Floor() {
  return (<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.35, -3]}>
    <planeGeometry args={[70, 50]} />
    <MeshReflectorMaterial resolution={512} mixBlur={1.4} mixStrength={1.3} blur={[320, 90]} mirror={0.55} roughness={0.95} depthScale={0.8} minDepthThreshold={0.4} maxDepthThreshold={1.4} color={C.ground} metalness={0.5} />
  </mesh>);
}

function Dust() {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => { const r = rng(5); const n = 380; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (r() - 0.5) * 22; a[i * 3 + 1] = (r() - 0.3) * 10; a[i * 3 + 2] = -r() * 14 + 3; } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(a, 3)); return g; }, []);
  useFrame((s) => { if (ref.current) { ref.current.rotation.y = s.clock.elapsedTime * 0.012; ref.current.position.y = Math.sin(s.clock.elapsedTime * 0.2) * 0.1; } });
  return <points ref={ref} geometry={geo}><pointsMaterial size={0.022} color={C.lamp} transparent opacity={0.5} depthWrite={false} sizeAttenuation /></points>;
}

/** Camera: a slow pointer parallax on top of a scroll-driven descent toward the market. */
function Rig() {
  const { camera, pointer } = useThree(); const look = useRef(new THREE.Vector3(0.8, -0.2, 0));
  useFrame((st, dt) => {
    const p = scroll.p; const k = Math.min(1, dt * 3);
    const tgt = new THREE.Vector3(-0.2 + pointer.x * 0.6 - p * 1.6, 0.4 + pointer.y * 0.35 - p * 2.2 + Math.sin(st.clock.elapsedTime * 0.25) * 0.05, 11 - p * 4.2);
    camera.position.lerp(tgt, k); look.current.lerp(new THREE.Vector3(0.8 - p * 0.6, -0.2 - p * 2.4, 0), k); camera.lookAt(look.current);
  });
  return null;
}

function Grow({ g }: { g: React.MutableRefObject<number> }) { useFrame((_, dt) => { g.current = Math.min(1, g.current + dt / 3); }); return null; }

export default function Scene({ active, onReady }: { active: boolean; onReady: () => void }) {
  const { rows, curve } = useSeries(); const grow = useRef(0);
  const anchorX = typeof window !== "undefined" && window.innerWidth < 1200 ? 2.4 : 2.9;
  useEffect(() => {
    const f = () => { scroll.p = Math.min(1.2, Math.max(0, scrollY / innerHeight)); };
    f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f);
  }, []);
  return (
    <Canvas eventSource={typeof document !== "undefined" ? document.documentElement : undefined} eventPrefix="client" dpr={[1, 1.6]} frameloop={active ? "always" : "never"} camera={{ position: [-0.2, 0.4, 11], fov: 34, near: 0.1, far: 70 }}
      gl={{ antialias: false, powerPreference: "high-performance", alpha: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      onCreated={({ gl }) => { gl.setClearColor(C.ground); onReady(); }} style={{ position: "absolute", inset: 0 }}>
      <fog attach="fog" args={[C.fog, 9, 30]} />
      <Studio />
      <ambientLight intensity={0.12} />
      <directionalLight position={[-4, 7, 5]} intensity={0.9} color={C.key} />
      <CursorLight />
      <Grow g={grow} /><Rig />
      <Candles rows={rows} grow={grow} /><RiseLine curve={curve} grow={grow} />
      <Anchor x={anchorX} />
      <Dust /><Floor />
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.85} radius={0.7} />
        <Vignette offset={0.28} darkness={0.62} />
        <Noise opacity={0.035} />
      </EffectComposer>
    </Canvas>
  );
}
