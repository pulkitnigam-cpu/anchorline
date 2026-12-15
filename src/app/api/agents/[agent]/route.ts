import { NextRequest, NextResponse } from "next/server";
import { authorized, deny } from "@/lib/auth";
import { tick, type Step } from "@/lib/orchestrator";
import { runReport } from "@/lib/agents/report";
export const dynamic = "force-dynamic"; export const maxDuration = 300;
const MAP: Record<string, Step> = { ingest: "ingest", analyze: "analyze", decide: "decide", execute: "execute", manage: "manage", report: "report", mail: "mail" };
async function handle(req: NextRequest, ctx: { params: Promise<{ agent: string }> }) {
  if (!authorized(req)) return deny();
  const { agent } = await ctx.params; const step = MAP[agent]; if (!step) return NextResponse.json({ error: "unknown agent" }, { status: 404 });
  if (agent === "report" && new URL(req.url).searchParams.get("force") === "1") return NextResponse.json(await runReport(true));
  return NextResponse.json(await tick(step));
}
export const GET = handle; export const POST = handle;
