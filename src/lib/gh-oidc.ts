import { createPublicKey, createVerify } from "node:crypto";

/**
 * Verifies a GitHub Actions OIDC token, so the scheduler workflow can call the tick route
 * without any stored secret. Accepts only tokens GitHub signed for this repository's
 * scheduler workflow on main, for the "anchorline-tick" audience, and not expired.
 */
export const GH_ISSUER = "https://token.actions.githubusercontent.com";
export const TICK_AUDIENCE = "anchorline-tick";
const SKEW = 60;

type Jwk = { kid?: string; kty?: string; n?: string; e?: string; [k: string]: unknown };
let cache: { at: number; keys: Jwk[] } | null = null;
async function githubKeys(): Promise<Jwk[]> {
  if (cache && Date.now() - cache.at < 3600e3) return cache.keys;
  const r = await fetch(`${GH_ISSUER}/.well-known/jwks`, { cache: "no-store" });
  if (!r.ok) throw new Error(`jwks ${r.status}`);
  const keys = ((await r.json()) as { keys: Jwk[] }).keys; cache = { at: Date.now(), keys }; return keys;
}

const b64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export type Expect = { repo: string; ref?: string; workflow?: string; now?: number };

/** Returns null when the token is valid, otherwise the reason it was refused. */
export async function verifyGithubToken(token: string, expect: Expect, keys?: Jwk[]): Promise<string | null> {
  const parts = token.split("."); if (parts.length !== 3) return "not a JWT";
  let head: { alg?: string; kid?: string }, claims: Record<string, unknown>;
  try { head = JSON.parse(b64(parts[0]).toString()); claims = JSON.parse(b64(parts[1]).toString()); } catch { return "unreadable token"; }
  if (head.alg !== "RS256") return "unexpected algorithm";
  const jwk = (keys ?? await githubKeys()).find((k) => k.kid === head.kid); if (!jwk) return "unknown signing key";
  const ok = createVerify("RSA-SHA256").update(`${parts[0]}.${parts[1]}`).verify(createPublicKey({ key: jwk as never, format: "jwk" }), b64(parts[2]));
  if (!ok) return "bad signature";
  const now = expect.now ?? Math.floor(Date.now() / 1000);
  if (claims.iss !== GH_ISSUER) return "wrong issuer";
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud]; if (!aud.includes(TICK_AUDIENCE)) return "wrong audience";
  if (typeof claims.exp !== "number" || claims.exp + SKEW < now) return "expired";
  if (typeof claims.nbf === "number" && claims.nbf - SKEW > now) return "not yet valid";
  if (String(claims.repository ?? "").toLowerCase() !== expect.repo.toLowerCase()) return "wrong repository";
  if (claims.ref !== (expect.ref ?? "refs/heads/main")) return "wrong branch";
  const wf = expect.workflow ?? ".github/workflows/tick.yml";
  if (!String(claims.workflow_ref ?? "").includes(`/${wf}@`)) return "wrong workflow";
  return null;
}
