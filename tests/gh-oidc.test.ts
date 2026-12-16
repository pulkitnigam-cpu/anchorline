import { describe, it, expect } from "vitest";
import { generateKeyPairSync, createSign } from "node:crypto";
import { verifyGithubToken, GH_ISSUER, TICK_AUDIENCE } from "../src/lib/gh-oidc";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1" };
const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = 1_800_000_000;
const good = { iss: GH_ISSUER, aud: TICK_AUDIENCE, exp: now + 300, nbf: now - 10, repository: "pulkitnigam-cpu/anchorline", ref: "refs/heads/main", workflow_ref: "pulkitnigam-cpu/anchorline/.github/workflows/tick.yml@refs/heads/main" };
function sign(claims: object, kid = "k1", key = privateKey) {
  const h = enc({ alg: "RS256", kid }), p = enc(claims);
  return `${h}.${p}.${createSign("RSA-SHA256").update(`${h}.${p}`).sign(key).toString("base64url")}`;
}
const exp = { repo: "pulkitnigam-cpu/anchorline", now };

describe("GitHub OIDC tick auth", () => {
  it("accepts a token from this repo's scheduler on main", async () => { expect(await verifyGithubToken(sign(good), exp, [jwk])).toBeNull(); });
  it("refuses another repository", async () => { expect(await verifyGithubToken(sign({ ...good, repository: "evil/anchorline" }), exp, [jwk])).toBe("wrong repository"); });
  it("refuses another branch", async () => { expect(await verifyGithubToken(sign({ ...good, ref: "refs/heads/dev" }), exp, [jwk])).toBe("wrong branch"); });
  it("refuses another workflow", async () => { expect(await verifyGithubToken(sign({ ...good, workflow_ref: "pulkitnigam-cpu/anchorline/.github/workflows/other.yml@refs/heads/main" }), exp, [jwk])).toBe("wrong workflow"); });
  it("refuses the wrong audience", async () => { expect(await verifyGithubToken(sign({ ...good, aud: "something-else" }), exp, [jwk])).toBe("wrong audience"); });
  it("refuses an expired token", async () => { expect(await verifyGithubToken(sign({ ...good, exp: now - 120 }), exp, [jwk])).toBe("expired"); });
  it("refuses a token signed by another key", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    expect(await verifyGithubToken(sign(good, "k1", other), exp, [jwk])).toBe("bad signature");
  });
  it("refuses a tampered payload", async () => {
    const [h, , s] = sign(good).split("."); const t = `${h}.${enc({ ...good, repository: "evil/x" })}.${s}`;
    expect(await verifyGithubToken(t, exp, [jwk])).toBe("bad signature");
  });
  it("refuses a non-RS256 header", async () => { const t = `${enc({ alg: "none", kid: "k1" })}.${enc(good)}.`; expect(await verifyGithubToken(t, exp, [jwk])).toBe("unexpected algorithm"); });
});
