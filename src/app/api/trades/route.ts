import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
import type { TradeFilters } from "@/lib/types";
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams; const f: Record<string, string> = {};
  p.forEach((v, k) => { f[k] = v; });
  return NextResponse.json(await data.getTrades(f as TradeFilters));
}
