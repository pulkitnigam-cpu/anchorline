// ONE provider-agnostic LLM module. LLM_PROVIDER = gemini | openrouter | anthropic | mock.  Logs tokens + cost for every call (daily_costs, llm_calls).
// In production a missing/failed provider means the agents must NOT trade (llmReady() gates analysis) and the report says "AI provider not configured".
import { env, isProd, redact } from "./env";
import { q } from "./db";
import { getConfig } from "./config";
import { etDate } from "./time";

export type Provider = "gemini" | "openrouter" | "anthropic" | "mock";
export const provider = (): Provider => (["gemini", "openrouter", "anthropic", "mock"].includes(env("LLM_PROVIDER")) ? (env("LLM_PROVIDER") as Provider) : "mock");
export function llmConfigured(): { ok: boolean; provider: Provider; reason?: string } {
  const p = provider();
  if (p === "mock") return isProd() ? { ok: false, provider: p, reason: "AI provider not configured (mock is local development only)" } : { ok: true, provider: p };
  if (p === "gemini") return env("GEMINI_API_KEY") ? { ok: true, provider: p } : { ok: false, provider: p, reason: "AI provider not configured (GEMINI_API_KEY missing)" };
  if (p === "openrouter") return env("OPENROUTER_API_KEY") ? { ok: true, provider: p } : { ok: false, provider: p, reason: "AI provider not configured (OPENROUTER_API_KEY missing)" };
  return env("ANTHROPIC_API_KEY") ? { ok: true, provider: p } : { ok: false, provider: p, reason: "AI provider not configured (ANTHROPIC_API_KEY missing)" };
}
export interface LlmResult { text: string; tokensIn: number; tokensOut: number; costUsd: number; model: string }
export interface LlmRequest { agent: string; system: string; user: string; json?: boolean; maxTokens?: number; mock?: (req: LlmRequest) => string }

async function price(model: string, tin: number, tout: number, reported?: number): Promise<number> {
  if (typeof reported === "number" && reported > 0) return reported;
  const p = (await getConfig()).llm_price_per_mtok; return (tin * p.input + tout * p.output) / 1e6;
}
async function record(agent: string, prov: string, model: string, tin: number, tout: number, cost: number, ok: boolean, error?: string) {
  await q("insert into llm_calls(agent, provider, model, tokens_in, tokens_out, cost_usd, ok, error) values($1,$2,$3,$4,$5,$6,$7,$8)", [agent, prov, model, tin, tout, cost, ok, error ? redact(error).slice(0, 300) : null]);
  const d = etDate();
  await q(`insert into daily_costs(date, llm_usd, tokens_in, tokens_out, calls) values($1,$2,$3,$4,1)
           on conflict (date) do update set llm_usd = daily_costs.llm_usd + excluded.llm_usd, tokens_in = daily_costs.tokens_in + excluded.tokens_in, tokens_out = daily_costs.tokens_out + excluded.tokens_out, calls = daily_costs.calls + 1`, [d, cost, tin, tout]);
}

export async function llm(req: LlmRequest): Promise<LlmResult> {
  const st = llmConfigured(); if (!st.ok) throw new Error(st.reason);
  const prov = st.provider;
  try {
    if (prov === "mock") {
      const text = req.mock ? req.mock(req) : "{}";
      await record(req.agent, "mock", "mock", 0, 0, 0, true);
      return { text, tokensIn: 0, tokensOut: 0, costUsd: 0, model: "mock" };
    }
    if (prov === "gemini") {
      // Primary model first; on quota (429) or overload (503) fall back to the next model, so one exhausted free-tier quota does not stop the analyst.
      const models = [env("GEMINI_MODEL", "gemini-3-flash-preview"), ...env("GEMINI_FALLBACK_MODELS", "gemini-3.1-flash-lite-preview,gemini-flash-lite-latest").split(",").map((m) => m.trim()).filter(Boolean)].filter((m, i, a) => a.indexOf(m) === i);
      let lastErr: Error | null = null;
      // A 503 ("high demand") is usually momentary: give the fallback models one more pass after a short pause.
      const attempts = [...models, ...models.slice(1)];
      for (const [i, model] of attempts.entries()) {
        if (i === models.length) { if (!lastErr?.message.includes("503")) break; await new Promise((res) => setTimeout(res, 2000)); }
        const body: Record<string, unknown> = { systemInstruction: { parts: [{ text: req.system }] }, contents: [{ role: "user", parts: [{ text: req.user }] }], generationConfig: { maxOutputTokens: req.maxTokens ?? 1500, temperature: 0.1, thinkingConfig: { thinkingLevel: env("GEMINI_THINKING_LEVEL", "low") }, ...(req.json ? { responseMimeType: "application/json" } : {}) } };
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", headers: { "x-goog-api-key": env("GEMINI_API_KEY"), "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
        const j: any = await r.json().catch(() => ({}));
        if (r.status === 429 || r.status === 503) { lastErr = new Error(`Gemini ${r.status} on ${model}`); continue; }
        if (!r.ok) throw new Error(`Gemini ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
        const fin = j.candidates?.[0]?.finishReason; if (fin && fin !== "STOP") throw new Error(`Gemini finishReason=${fin} (output truncated or blocked)`);
        const tin = j.usageMetadata?.promptTokenCount ?? 0, tout = (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0);
        const cost = await price(model, tin, tout);
        await record(req.agent, prov, model, tin, tout, cost, true);
        return { text: (j.candidates?.[0]?.content?.parts ?? []).filter((x: any) => !x.thought).map((x: any) => x.text ?? "").join(""), tokensIn: tin, tokensOut: tout, costUsd: cost, model };
      }
      throw lastErr ?? new Error("Gemini: no model available");
    }
    if (prov === "openrouter") {
      const model = env("OPENROUTER_MODEL", "google/gemini-3.7-flash");
      const body: Record<string, unknown> = { model, max_tokens: req.maxTokens ?? 1500, temperature: 0.1, usage: { include: true }, messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }] };
      if (req.json) body.response_format = { type: "json_object" };
      if (model.startsWith("google/")) body.provider = { only: ["google-vertex", "google-ai-studio"], allow_fallbacks: false };
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", headers: { Authorization: `Bearer ${env("OPENROUTER_API_KEY")}`, "content-type": "application/json", "X-Title": "Anchorline Pilot" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
      const j: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`OpenRouter ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
      const tin = j.usage?.prompt_tokens ?? 0, tout = j.usage?.completion_tokens ?? 0;
      const cost = await price(model, tin, tout, j.usage?.cost);
      await record(req.agent, prov, model, tin, tout, cost, true);
      return { text: j.choices?.[0]?.message?.content ?? "", tokensIn: tin, tokensOut: tout, costUsd: cost, model };
    }
    const model = env("ANTHROPIC_MODEL", "claude-opus-5-5");
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": env("ANTHROPIC_VERSION", "2023-06-01"), "content-type": "application/json" }, body: JSON.stringify({ model, max_tokens: req.maxTokens ?? 1500, system: req.system, messages: [{ role: "user", content: req.user }] }), signal: AbortSignal.timeout(60000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Anthropic ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
    const tin = j.usage?.input_tokens ?? 0, tout = j.usage?.output_tokens ?? 0;
    const cost = await price(model, tin, tout);
    await record(req.agent, prov, model, tin, tout, cost, true);
    return { text: (j.content ?? []).map((c: any) => c.text ?? "").join(""), tokensIn: tin, tokensOut: tout, costUsd: cost, model };
  } catch (e) {
    await record(req.agent, prov, "-", 0, 0, 0, false, e instanceof Error ? e.message : String(e)).catch(() => {});
    throw e;
  }
}
/** Parse JSON from an LLM reply (tolerates fences / prose around it). Returns null if unparseable. */
export function parseJson<T = any>(text: string): T | null {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t) as T; } catch { /* fall through */ }
  const m = t.match(/\{[\s\S]*\}/); if (m) { try { return JSON.parse(m[0]) as T; } catch { /* ignore */ } }
  return null;
}
