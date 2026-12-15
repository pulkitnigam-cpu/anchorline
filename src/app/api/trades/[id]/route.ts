import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params; const t = await data.getTrade(Number(id));
  return t ? NextResponse.json(t) : NextResponse.json({ error: "not found" }, { status: 404 });
}
