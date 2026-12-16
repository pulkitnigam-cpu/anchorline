import { NextRequest, NextResponse } from "next/server";
import { authorizedTick, deny } from "@/lib/auth";
import { tick, type Step } from "@/lib/orchestrator";
export const dynamic = "force-dynamic"; export const maxDuration = 300;
async function handle(req: NextRequest) {
  if (!(await authorizedTick(req))) return deny();
  const step = (new URL(req.url).searchParams.get("step") ?? "all") as Step;
  return NextResponse.json(await tick(step));
}
export const GET = handle; export const POST = handle;
