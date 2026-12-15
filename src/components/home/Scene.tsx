"use client";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Environment, Lightformer, MeshReflectorMaterial } from "@react-three/drei";

function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const N = 56;
interface Candle { x: number; o: number; c: number; h: number; l: number; z: number; row: number }

function useSeries() {
  return useMemo(() => {
    const rows: Candle[][] = []; const closes: THREE.Vector3[] = [];
    [0, 1, 2].forEach((row) => {
      const r = rng(11 + row * 7); let p = -2.9; const arr: Candle[] = [];
      for (let i = 0; i < N; i++) {
        const o = p; const drift = 0.11 * (row === 0 ? 1 : 0.8); const c = o + drift + (r() - 0.47) * 0.5; const h = Math.max(o, c) + r() * 0.26; const l = Math.min(o, c) - r() * 0.26; p = c;
        const z = row === 0 ? 0 : row === 1 ? -3.4 : -7; arr.push({ x: -3.4 + i * 0.13 + (row ? row * 0.06 : 0), o, c, h, l, z, row });
        if (row === 0) closes.push(new THREE.Vector3(-3.4 + i * 0.13, c, 0));
      }
      rows.push(arr);
    });
    // smooth the luminous line
    const curve = new THREE.CatmullRomCurve3(closes.filter((_, i) => i % 3 === 0), false, "catmullrom", 0.5);
    return { rows, curve };
  }, []);
}

function Candles({ rows, grow }: { rows: Candle[][]; grow: React.MutableRefObject<number> }) {
  const body = useRef<THREE.InstancedMesh>(null); const wick = useRef<THREE.InstancedMesh>(null); const all = useMemo(() => rows.flat(), [rows]);
  const tmp = useMemo(() => new THREE.Object3D(), []); const col = useMemo(() => new THREE.Color(), []);
  const done = useRef(false);
  useEffect(() => {
    if (!body.current || !wick.current) return;
    all.forEach((c, i) => {
      const up = c.c >= c.o; const row = c.row;
      col.set(row === 0 ? (up ? "#13b98d" : "#e5484d") : row === 1 ? (up ? "#4f86c0" : "#7a5a74") : "#35608f").multiplyScalar(row === 0 ? 1 : 0.9); body.current!.setColorAt(i, col); wick.current!.setColorAt(i, col.clone().multiplyScalar(0.8));
    });
    body.current.instanceColor!.needsUpdate = true; wick.current.instanceColor!.needsUpdate = true;
  }, [all, col]);
  useFrame((state) => {
    if (!body.current || !wick.current) return; const t = grow.current; if (done.current && t >= 1) return;
    all.forEach((c, i) => {
      const k = Math.min(1, Math.max(0, t * 1.6 - (i % N) / N * 0.6)); const e = 1 - Math.pow(1 - k, 3);
      const bh = Math.max(0.05, Math.abs(c.c - c.o)) * e; const by = (c.o + c.c) / 2;
      tmp.position.set(c.x, by * (0.4 + 0.6 * e) - 0.3 * (1 - e), c.z); tmp.scale.set(0.085, bh, 0.085); tmp.updateMatrix(); body.current!.setMatrixAt(i, tmp.matrix);
      const wh = (c.h - c.l) * e; tmp.position.set(c.x, (c.h + c.l) / 2 * (0.4 + 0.6 * e) - 0.3 * (1 - e), c.z); tmp.scale.set(0.016, Math.max(0.02, wh), 0.016); tmp.updateMatrix(); wick.current!.setMatrixAt(i, tmp.matrix);
    });
    body.current.instanceMatrix.needsUpdate = true; wick.current.instanceMatrix.needsUpdate = true; if (t >= 1) done.current = true; void state;
  });
  return (<>
    <instancedMesh ref={body} args={[undefined, undefined, all.length]} frustumCulled={false}><boxGeometry /><meshStandardMaterial roughness={0.45} metalness={0.1} transparent opacity={0.92} /></instancedMesh>
    <instancedMesh ref={wick} args={[undefined, undefined, all.length]} frustumCulled={false}><boxGeometry /><meshStandardMaterial roughness={0.6} transparent opacity={0.7} /></instancedMesh>
  </>);
}

function RiseLine({ curve, grow }: { curve: THREE.CatmullRomCurve3; grow: React.MutableRefObject<number> }) {
  const geos = useMemo(() => [0.022, 0.06, 0.15].map((r) => new THREE.TubeGeometry(curve, 260, r, 10, false)), [curve]);
  const mats = useRef<THREE.Mesh[]>([]); const head = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const p = Math.min(1, Math.max(0, (grow.current - 0.15) / 0.85)); const e = 1 - Math.pow(1 - p, 3);
    geos.forEach((g) => { const total = g.index!.count; g.setDrawRange(0, Math.floor((total * e) / 3) * 3); });
    if (head.current) { const pt = curve.getPoint(Math.min(0.999, e)); head.current.position.copy(pt); head.current.visible = e > 0.01; }
  });
  return (<group position={[0, 0, 0.1]}>
    <mesh geometry={geos[0]} ref={(m) => { if (m) mats.current[0] = m; }} frustumCulled={false}><meshBasicMaterial color="#2cf0bd" toneMapped={false} /></mesh>
    <mesh geometry={geos[1]} frustumCulled={false}><meshBasicMaterial color="#00b386" transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} /></mesh>
    <mesh geometry={geos[2]} frustumCulled={false}><meshBasicMaterial color="#00b386" transparent opacity={0.07} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} /></mesh>
    <mesh ref={head}><sphereGeometry args={[0.07, 16, 16]} /><meshBasicMaterial color="#b9ffe9" toneMapped={false} /></mesh>
  </group>);
}

function Anchor() {
  const g = useRef<THREE.Group>(null);
  const parts = useMemo(() => {
    const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
    const mk = (pts: THREE.Vector3[], r: number, seg = 96) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.5), seg, r, 24, false);
    const arc: THREE.Vector3[] = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * (0.02 + 0.96 * (i / 40)); arc.push(v(-Math.cos(a) * 1.55, -1.7 - Math.sin(a) * 1.05 + 0.95)); }
    // fluke: a beveled arrowhead extruded from a 2D shape
    const sh = new THREE.Shape(); sh.moveTo(0, 0.42); sh.quadraticCurveTo(0.34, 0.1, 0.46, -0.22); sh.quadraticCurveTo(0.12, -0.08, 0, -0.1); sh.quadraticCurveTo(-0.12, -0.08, -0.46, -0.22); sh.quadraticCurveTo(-0.34, 0.1, 0, 0.42);
    const fluke = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 8, curveSegments: 24 }); fluke.center();
    return { shank: mk([v(0, 1.28), v(0, -1.85)], 0.115, 40), stock: mk([v(-0.82, 0.88), v(0.82, 0.88)], 0.085, 40), arc: mk(arc, 0.11), ring: new THREE.TorusGeometry(0.36, 0.085, 32, 96), cap: new THREE.SphereGeometry(0.115, 32, 32), cap2: new THREE.SphereGeometry(0.09, 32, 32), fluke };
  }, []);
  const { pointer } = useThree();
  const rot = useRef({ y: 0, x: 0 });
  useFrame((st, dt) => {
    if (!g.current) return;
    const h = document.documentElement.scrollHeight - innerHeight; const sc = h > 0 ? scrollY / h : 0;
    const ty = Math.sin(st.clock.elapsedTime * 0.35) * 0.25 + pointer.x * 0.95 + sc * Math.PI * 3;
    const tx = -pointer.y * 0.28;
    rot.current.y += (ty - rot.current.y) * Math.min(1, dt * 3.5); rot.current.x += (tx - rot.current.x) * Math.min(1, dt * 3.5);
    g.current.rotation.set(rot.current.x, rot.current.y, 0); g.current.position.y = 0.55 + Math.sin(st.clock.elapsedTime * 0.6) * 0.09;
  });
  const m = <meshPhysicalMaterial color="#f2f6ff" roughness={0.24} metalness={0.92} clearcoat={1} clearcoatRoughness={0.1} envMapIntensity={2.6} />;
  return (<group ref={g} position={[-1.15, 0.55, 1.2]} scale={1.05}>
    <mesh geometry={parts.shank}>{m}</mesh><mesh geometry={parts.stock}>{m}</mesh><mesh geometry={parts.arc}>{m}</mesh>
    <mesh geometry={parts.ring} position={[0, 1.66, 0]}>{m}</mesh>
    <mesh geometry={parts.cap} position={[0, -1.85, 0]}>{m}</mesh><mesh geometry={parts.cap2} position={[-0.82, 0.88, 0]}>{m}</mesh><mesh geometry={parts.cap2} position={[0.82, 0.88, 0]}>{m}</mesh>
    <mesh geometry={parts.fluke} position={[-1.56, -0.95, 0]} rotation={[0, 0, -0.95]}>{m}</mesh>
    <mesh geometry={parts.fluke} position={[1.56, -0.95, 0]} rotation={[0, 0, 0.95]}>{m}</mesh>
  </group>);
}

/** Holographic rings that orbit the anchor and react to the cursor. */
function Halo() {
  const a = useRef<THREE.Mesh>(null); const b = useRef<THREE.Mesh>(null); const c = useRef<THREE.Mesh>(null);
  useFrame((st) => { const t = st.clock.elapsedTime; if (a.current) { a.current.rotation.x = 1.15 + Math.sin(t * 0.4) * 0.2; a.current.rotation.z = t * 0.25; } if (b.current) { b.current.rotation.x = 0.5; b.current.rotation.y = t * 0.3; b.current.rotation.z = -t * 0.18; } if (c.current) { c.current.rotation.x = 1.7; c.current.rotation.z = -t * 0.12; } });
  const mat = (col: string, o: number) => <meshBasicMaterial color={col} transparent opacity={o} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />;
  return (<group position={[-1.15, 0.55, 1.2]}>
    <mesh ref={a}><torusGeometry args={[2.9, 0.012, 8, 220]} />{mat("#2cf0bd", 0.85)}</mesh>
    <mesh ref={b}><torusGeometry args={[3.5, 0.008, 8, 220]} />{mat("#8fb8ff", 0.6)}</mesh>
    <mesh ref={c}><torusGeometry args={[4.2, 0.006, 8, 220]} />{mat("#2cf0bd", 0.35)}</mesh>
    <pointLight position={[0, 0, 2]} intensity={30} distance={10} color="#2cf0bd" />
    <pointLight position={[-3, 2, -1]} intensity={25} distance={10} color="#7aa8ff" />
  </group>);
}

/** A procedural studio environment (no network): soft key, teal rim, cool fill. Gives the chrome real reflections. */
function Studio() {
  return (<Environment resolution={256} frames={1}>
    <color attach="background" args={["#050b14"]} />
    <Lightformer form="rect" intensity={3.2} position={[-5, 4, 6]} scale={[7, 3, 1]} color="#dce9ff" />
    <Lightformer form="rect" intensity={2.2} position={[6, 2, 3]} scale={[2, 6, 1]} color="#2cf0bd" />
    <Lightformer form="rect" intensity={2.2} position={[0, -3, 5]} scale={[10, 1.5, 1]} color="#5b86bd" />
    <Lightformer form="ring" intensity={2.4} position={[0, 6, -4]} scale={4} color="#9db8dc" />
  </Environment>);
}

/** Dark mirror floor: the candles and the anchor reflect in it. */
function Floor() {
  return (<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.45, -3]}>
    <planeGeometry args={[60, 40]} />
    <MeshReflectorMaterial resolution={512} mixBlur={1.2} mixStrength={1.15} blur={[300, 80]} mirror={0.6} roughness={0.9} depthScale={0.9} minDepthThreshold={0.4} maxDepthThreshold={1.4} color="#060d18" metalness={0.5} />
  </mesh>);
}

function Dust() {
  const pts = useMemo(() => { const r = rng(5); const a = new Float32Array(260 * 3); for (let i = 0; i < 260; i++) { a[i * 3] = -10 + r() * 24; a[i * 3 + 1] = -4 + r() * 14; a[i * 3 + 2] = -9 + r() * 14; } return a; }, []);
  const ref = useRef<THREE.Points>(null); useFrame((s) => { if (ref.current) ref.current.rotation.y = s.clock.elapsedTime * 0.01; });
  return <points ref={ref}><bufferGeometry><bufferAttribute attach="attributes-position" args={[pts, 3]} /></bufferGeometry><pointsMaterial size={0.035} color="#8fb0d9" transparent opacity={0.45} sizeAttenuation depthWrite={false} /></points>;
}

function Rig({ scroll, grow, wide }: { scroll: React.MutableRefObject<number>; grow: React.MutableRefObject<number>; wide: boolean }) {
  const { camera, pointer, clock } = useThree();
  const path = useMemo(() => new THREE.CatmullRomCurve3([new THREE.Vector3(-3.1, 0.7, 12.5), new THREE.Vector3(-6.9, -0.7, 7), new THREE.Vector3(0.5, 3.4, 10), new THREE.Vector3(5.2, 5.2, 7)]), []);
  const look = useMemo(() => new THREE.CatmullRomCurve3([new THREE.Vector3(wide ? -3.1 : 0, 0.7, 0), new THREE.Vector3(-6.9, -1.0, 0), new THREE.Vector3(0.5, 2.4, 0), new THREE.Vector3(5.2, 3.6, -1)]), [wide]);
  const cur = useRef(new THREE.Vector3()); const tgt = useRef(new THREE.Vector3(0, 0, 0)); const sm = useRef(0);
  useFrame((_, dt) => {
    grow.current = Math.min(1, grow.current + dt / 3.2);
    sm.current += (scroll.current - sm.current) * Math.min(1, dt * 3.2);
    const p = Math.min(1, Math.max(0, sm.current)); const pos = path.getPoint(p); const lk = look.getPoint(p);
    pos.x += pointer.x * 0.7; pos.y += pointer.y * 0.4 + Math.sin(clock.elapsedTime * 0.3) * 0.05; camera.position.lerp(pos, Math.min(1, dt * 4)); cur.current.lerp(lk, Math.min(1, dt * 4)); tgt.current.copy(cur.current); camera.lookAt(tgt.current);
  });
  return null;
}

export default function Scene({ active, onReady }: { active: boolean; onReady: () => void }) {
  const { rows, curve } = useSeries(); const grow = useRef(0); const scroll = useRef(0); const wide = typeof window !== "undefined" && window.innerWidth > 900;
  useEffect(() => { const f = () => { const h = document.documentElement.scrollHeight - innerHeight; scroll.current = h > 0 ? scrollY / h : 0; }; f(); addEventListener("scroll", f, { passive: true }); addEventListener("resize", f); return () => { removeEventListener("scroll", f); removeEventListener("resize", f); }; }, []);
  return (
    <Canvas dpr={[1, 1.75]} frameloop={active ? "always" : "never"} camera={{ position: [-3.1, 0.7, 12.5], fov: 38, near: 0.1, far: 60 }} gl={{ antialias: true, powerPreference: "high-performance", alpha: true }} onCreated={() => onReady()} style={{ position: "absolute", inset: 0 }}>
      <fog attach="fog" args={["#07101d", 10, 30]} />
      <Studio />
      <ambientLight intensity={0.25} /><directionalLight position={[4, 8, 6]} intensity={1.1} color="#d9e8ff" /><pointLight position={[-1, 1.5, 4]} intensity={22} distance={12} color="#00b386" />
      <Rig scroll={scroll} grow={grow} wide={wide} />
      <group rotation={[0, -0.12, 0]}><Candles rows={rows} grow={grow} /><RiseLine curve={curve} grow={grow} /><Anchor /><Halo /><Dust /></group>
      <Floor />
    </Canvas>
  );
}
