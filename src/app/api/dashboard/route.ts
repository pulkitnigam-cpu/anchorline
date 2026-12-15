import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
import type { View } from "@/lib/types";
export async function GET(req: Request) {
  const v = new URL(req.url).searchParams.get("view") as View | null;
  return NextResponse.json(await data.getDashboard(v === "family" || v === "anand" ? v : "karthik"));
}
