import { data } from "@/lib/data";
import { NextResponse } from "next/server";
export const dynamic = "force-dynamic";
export async function GET() { return NextResponse.json(await data.getWorkflow()); }
