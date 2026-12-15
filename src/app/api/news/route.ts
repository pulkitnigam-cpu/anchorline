import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const n = Number(new URL(req.url).searchParams.get("limit") ?? 40);
  return NextResponse.json(await data.getNews(Math.min(200, Math.max(1, n || 40))));
}
