import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = Number(new URL(req.url).searchParams.get("since") ?? 0);
  return NextResponse.json(await data.getAgentEvents(Number.isFinite(s) ? s : 0));
}
