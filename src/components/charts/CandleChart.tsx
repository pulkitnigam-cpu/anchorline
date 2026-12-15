"use client";
import { useEffect, useRef } from "react";
import { createChart, CandlestickSeries, HistogramSeries, LineStyle, createSeriesMarkers, ColorType, type IChartApi, type UTCTimestamp, type SeriesMarker, type Time } from "lightweight-charts";
import type { ChartData } from "@/lib/types";
import { useTheme } from "@/lib/hooks";

export function CandleChart({ data, height = 320, onMarker }: { data: ChartData | undefined; height?: number; onMarker?: (id: number) => void }) {
  const host = useRef<HTMLDivElement>(null); const [theme] = useTheme(); const chartRef = useRef<IChartApi | null>(null);
  useEffect(() => {
    if (!host.current || !data) return;
    const cs = getComputedStyle(document.documentElement);
    // Tokens are oklch(); the chart library wants hex. Paint one pixel and read it back as #rrggbb.
    const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", { willReadFrequently: true });
    const v = (n: string) => { const raw = cs.getPropertyValue(n).trim(); if (!cx || !raw) return raw || "#888888"; cx.clearRect(0, 0, 1, 1); cx.fillStyle = raw; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return "#" + [d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, "0")).join(""); };
    const up = v("--up"), down = v("--down"), line = v("--line"), mute = v("--mute"), ink = v("--ink");
    const chart = createChart(host.current, {
      height, autoSize: true, layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: mute, fontFamily: "Instrument Sans Variable, system-ui", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: line } }, rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.25 } },
      timeScale: { borderVisible: false, timeVisible: data.tf !== "1M", secondsVisible: false }, crosshair: { vertLine: { color: mute, labelBackgroundColor: ink }, horzLine: { color: mute, labelBackgroundColor: ink } },
      handleScale: { mouseWheel: false }, handleScroll: { mouseWheel: false },
    });
    chartRef.current = chart;
    const cand = chart.addSeries(CandlestickSeries, { upColor: up, downColor: down, borderVisible: false, wickUpColor: up, wickDownColor: down });
    cand.setData(data.candles.map((c) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close })));
    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    vol.setData(data.candles.map((c) => ({ time: c.time as UTCTimestamp, value: c.volume, color: (c.close >= c.open ? up : down) + "55" })));
    const mk: SeriesMarker<Time>[] = data.markers.map((m) => ({ time: m.time as UTCTimestamp, position: m.side === "BUY" || m.side === "COVER" ? "belowBar" : "aboveBar", shape: m.side === "BUY" || m.side === "COVER" ? "arrowUp" : "arrowDown", color: m.side === "BUY" || m.side === "COVER" ? up : down, text: m.side, size: 1.4 }));
    createSeriesMarkers(cand, mk.sort((a, b) => (a.time as number) - (b.time as number)));
    const col = { entry: ink, stop: down, target: up };
    data.lines.forEach((l) => cand.createPriceLine({ price: l.price, color: col[l.kind], lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: l.kind }));
    chart.timeScale().fitContent();
    chart.subscribeClick((p) => { if (!onMarker || !p.time) return; const m = data.markers.find((x) => Math.abs(x.time - (p.time as number)) < (data.tf === "1M" ? 43200 : data.tf === "5D" ? 1800 : 300) && x.tradeId); if (m?.tradeId) onMarker(m.tradeId); });
    return () => { chart.remove(); chartRef.current = null; };
  }, [data, height, theme, onMarker]);
  return <div ref={host} style={{ height }} className="w-full" />;
}
