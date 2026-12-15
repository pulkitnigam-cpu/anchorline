import { neon } from "@neondatabase/serverless";
import { createHash } from "node:crypto";
import { SCHEMA } from "./schema";

type Row = Record<string, any>;
interface Driver { query(text: string, params?: unknown[]): Promise<Row[]> }
let driver: Driver | null = null;
let ready: Promise<void> | null = null;

async function open(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) { const s = neon(url); return { query: async (t, p) => (await s.query(t, p as any[])) as Row[] }; }
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is not set");
  // local dev / tests: in-memory PGlite (same SQL as Neon)
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR; // optional persistence in dev
  const pg = dir ? new PGlite(dir) : new PGlite();
  return {
    query: async (t, p) => {
      const r = await pg.query(t, p as any[]);
      return r.rows as Row[];
    },
  };
}

/** Run a parameterised query; the schema is created on first use. */
export async function q<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (!driver) driver = await open();
  if (!ready) ready = (async () => {
    // Fast path for serverless cold starts: skip ~28 DDL round trips when the stored schema hash matches.
    const hash = createHash("sha1").update(SCHEMA).digest("hex");
    try { const r = await driver!.query("select v from kv where k='_schema'"); if (r[0]?.v === hash) return; } catch { /* kv missing: fresh database */ }
    for (const stmt of SCHEMA.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await driver!.query(stmt);
    await driver!.query("insert into kv(k,v) values('_schema',$1::jsonb) on conflict (k) do update set v=excluded.v", [JSON.stringify(hash)]);
  })();
  await ready;
  return (await driver.query(text, params)) as T[];
}
export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | null> { return (await q<T>(text, params))[0] ?? null; }
export async function kvGet<T = unknown>(k: string): Promise<T | null> { const r = await one<{ v: T }>("select v from kv where k=$1", [k]); return r ? r.v : null; }
export async function kvSet(k: string, v: unknown): Promise<void> { await q("insert into kv(k,v) values($1,$2::jsonb) on conflict (k) do update set v=excluded.v, updated_at=now()", [k, JSON.stringify(v)]); }
/** Soft lock so overlapping scheduler calls don't double-run an agent. Returns true if acquired. */
export async function lock(name: string, seconds: number): Promise<boolean> {
  const r = await q("insert into locks(name, until) values($1, now() + ($2 || ' seconds')::interval) on conflict (name) do update set until=excluded.until where locks.until < now() returning name", [name, String(seconds)]);
  return r.length > 0;
}
export async function unlock(name: string) { await q("update locks set until = now() where name=$1", [name]); }
export function resetDriverForTests() { driver = null; ready = null; }
