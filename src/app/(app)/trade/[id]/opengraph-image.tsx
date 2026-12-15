import { ImageResponse } from "next/og";
import { data } from "@/lib/data";
export const alt = "Anchorline Capital trade"; export const size = { width: 1200, height: 630 }; export const contentType = "image/png"; export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const t = await data.getTrade(Number(id).valueOf()).catch(() => null);
  const up = (t?.pnl ?? 0) >= 0;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0B2545", color: "#fff", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <svg width="76" height="76" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#fff" /><polyline points="8,49 20,43 28,46 44,30 55,22" fill="none" stroke="#00B386" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /><polyline points="48.5,21 55.5,21.5 55,28.5" fill="none" stroke="#00B386" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /><g fill="none" stroke="#0B2545" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="13.5" r="4.2" /><line x1="32" y1="17.8" x2="32" y2="50" /><line x1="24.5" y1="23" x2="39.5" y2="23" /><path d="M15.5 37.5 C16.5 47.5 24 52.5 32 52.5 C40 52.5 47.5 47.5 48.5 37.5" /><polyline points="11.5,41 15.5,36.5 20,40.5" /><polyline points="44,40.5 48.5,36.5 52.5,41" /></g></svg>
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 22 }}><div style={{ fontSize: 38, fontWeight: 700, letterSpacing: 4 }}>ANCHORLINE</div><div style={{ fontSize: 17, letterSpacing: 10, color: "#00B386", marginTop: 4 }}>CAPITAL</div></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, color: "#9db0c8" }}>{t ? `${t.side === "LONG" ? "Long" : "Short"} · ${t.sector}` : "Trade"}</div>
          <div style={{ display: "flex", alignItems: "baseline", marginTop: 8 }}><div style={{ fontSize: 120, fontWeight: 700 }}>{t?.ticker ?? "Trade"}</div>{t && <div style={{ fontSize: 56, marginLeft: 36, color: up ? "#00B386" : "#e5484d" }}>{`${up ? "▲ " : "▼ "}${Math.abs(t.pnlPct).toFixed(2)}%`}</div>}</div>
          <div style={{ fontSize: 30, marginTop: 14, color: "#d6e0ee", maxWidth: 1000 }}>{t?.headline ?? ""}</div>
        </div>
        <div style={{ fontSize: 22, color: "#7c90ab" }}>Pilot portfolio · paper trading only</div>
      </div>
    ), size);
}
