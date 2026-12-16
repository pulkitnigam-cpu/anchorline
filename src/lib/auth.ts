import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
/** Cron/agent routes require CRON_SECRET (Authorization: Bearer … or x-cron-secret). Refuses everything if the secret is unset, in every environment. */
export function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // never open, in any environment: set CRON_SECRET (also in .env.local for dev)
  const got = (req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? req.headers.get("x-cron-secret") ?? "").trim();
  const a = Buffer.from(got), b = Buffer.from(secret); return a.length === b.length && timingSafeEqual(a, b);
}
export const deny = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

/** The tick route also accepts the scheduler workflow's GitHub OIDC token (no stored secret needed). */
export async function authorizedTick(req: NextRequest): Promise<boolean> {
  if (authorized(req)) return true;
  const tok = (req.headers.get("x-github-oidc") ?? "").trim(); if (!tok) return false;
  const { verifyGithubToken } = await import("./gh-oidc");
  const why = await verifyGithubToken(tok, { repo: process.env.GITHUB_TICK_REPO || "pulkitnigam-cpu/anchorline" }).catch((e) => `verify failed: ${(e as Error).message}`);
  if (why) console.warn(`[tick] GitHub token refused: ${why}`);
  return why === null;
}
