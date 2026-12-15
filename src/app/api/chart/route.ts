import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
import type { ChartData } from "@/lib/types";
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams; const tid = p.get("tradeId");
  const tf = (["1D", "5D", "1M"].includes(p.get("tf") ?? "") ? p.get("tf") : "1M") as ChartData["tf"];
  return NextResponse.json(await data.getChart((p.get("symbol") ?? "SPY").toUpperCase(), tf, tid ? Number(tid) : undefined));
}
