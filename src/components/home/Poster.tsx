// Static, lightweight poster of the scene: also the fallback for reduced-motion and low-power devices.
const pts: [number, number][] = [[0, 78], [8, 74], [16, 76], [26, 66], [36, 69], [46, 58], [56, 54], [66, 44], [76, 40], [86, 28], [96, 22], [100, 16]];
export function Poster({ className = "" }: { className?: string }) {
  const bars = Array.from({ length: 34 }, (_, i) => { const x = 4 + i * 2.9; const base = 78 - i * 1.7 + Math.sin(i * 1.7) * 4; const h = 3 + ((i * 7) % 9); return { x, y: base - h / 2, h, up: (i * 5) % 7 !== 3 }; });
  return (
    <svg className={className} viewBox="0 0 100 90" preserveAspectRatio="xMidYMid slice" role="presentation">
      <defs><radialGradient id="pg" cx="68%" cy="30%" r="70%"><stop offset="0" stopColor="#12335a" /><stop offset="1" stopColor="#0a1626" /></radialGradient><filter id="pb"><feGaussianBlur stdDeviation="0.9" /></filter></defs>
      <rect width="100" height="90" fill="url(#pg)" />
      {bars.map((b, i) => <g key={i} opacity={0.75}><line x1={b.x} x2={b.x} y1={b.y - b.h * 0.8} y2={b.y + b.h * 0.8} stroke={b.up ? "#0f8f6e" : "#a33c41"} strokeWidth={0.12} /><rect x={b.x - 0.7} y={b.y - b.h / 2} width={1.4} height={b.h} fill={b.up ? "#13b98d" : "#d4474c"} opacity={0.85} /></g>)}
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#00b386" strokeWidth={1.6} opacity={0.5} filter="url(#pb)" />
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#2cf0bd" strokeWidth={0.45} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
