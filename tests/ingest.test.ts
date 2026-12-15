import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resetDriverForTests, q } from "@/lib/db";
import { fromRssFeed, fromEdgar, fromFinnhub, runSource, canonicalUrl, strip, dedupeItems, normalizeItem, secUserAgent, type RawItem } from "@/lib/agents/ingest";
import { sourceHealth, BACKOFF_AFTER } from "@/lib/sources";

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>
<item><title><![CDATA[Fed holds rates &amp; signals patience]]></title><link>https://www.example.com/a/?utm_source=tw&amp;id=7</link><description>&lt;p&gt;Policy &amp;amp; outlook&lt;/p&gt;\u0007</description><pubDate>Mon, 14 Dec 2026 15:00:00 GMT</pubDate></item>
<item><title>Fed holds rates and signals patience</title><link>https://example.com/a?id=7&amp;utm_medium=x</link></item>
<item><title>Oil jumps</title><link>javascript:alert(1)</link></item>
</channel></rss>`;
const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>8-K - ACME CORP (0001) (Filer)</title><link href="https://www.sec.gov/Archives/edgar/data/1/0001-index.htm"/><summary>&lt;b&gt;Filed:&lt;/b&gt; 2026-12-14 &lt;b&gt;Item 2.02&lt;/b&gt;: Results</summary><updated>2026-12-14T21:00:00-05:00</updated><id>urn:tag:sec.gov:0001</id></entry>
<entry><title>8-K - BORING INC</title><link href="https://www.sec.gov/x"/><summary>Item 9.01 Exhibits</summary><updated>2026-12-14T21:00:00-05:00</updated></entry></feed>`;
const resp = (body: string, status = 200) => new Response(body, { status });
const feed = { id: "t", name: "Test Feed", kind: "financial_rss", url: "https://feeds.test/rss" };
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => { resetDriverForTests(); fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); delete process.env.SEC_USER_AGENT; });
afterEach(() => { vi.unstubAllGlobals(); delete process.env.FINNHUB_API_KEY; });

describe("sanitization", () => {
  it("strips HTML, decodes entities, removes control chars, truncates", () => {
    expect(strip("<p>A &amp;amp; B&nbsp;&#8217;s\u0000\u0007 <script>x()</script>ok</p>")).toBe("A & B ’s ok");
    expect(strip("x".repeat(5000), 400)).toHaveLength(400);
  });
  it("canonicalizes URLs (tracking params, www, fragment, trailing slash) and rejects non-http", () => {
    expect(canonicalUrl("https://www.Example.com/a/?utm_source=x&id=7&fbclid=z#frag")).toBe("https://example.com/a?id=7");
    expect(canonicalUrl("javascript:alert(1)")).toBeNull(); expect(canonicalUrl("not a url")).toBeNull();
  });
  it("stable ids and de-duplication by canonical URL and normalized headline", () => {
    const base = { source: "S", kind: "financial_rss", publishedAt: new Date() };
    const items: RawItem[] = [{ ...base, headline: "Stocks rally on Fed", url: "https://a.com/x?utm_campaign=1" }, { ...base, headline: "Different words here", url: "https://a.com/x" }, { ...base, headline: "Fed on stocks rally!", url: "https://b.com/y" }, { ...base, headline: "Unique story", url: "https://c.com/z" }];
    const out = dedupeItems(items); expect(out.map((i) => i.headline)).toEqual(["Stocks rally on Fed", "Unique story"]);
    expect(normalizeItem(items[0])!.externalId).toBe(normalizeItem({ ...items[0], url: "https://a.com/x" })!.externalId);
  });
});

describe("RSS / Atom parsing", () => {
  it("parses a realistic RSS feed, cleans text, drops unsafe links", async () => {
    fetchMock.mockResolvedValue(resp(RSS));
    const items = await fromRssFeed(feed); expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ headline: "Fed holds rates & signals patience", summary: "Policy & outlook" });
    expect(dedupeItems(items)).toHaveLength(1); // same story twice (URL + headline)
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
  it("EDGAR: keeps material 8-K items and sends SEC_USER_AGENT, falling back to a generic UA", async () => {
    fetchMock.mockResolvedValue(resp(ATOM));
    const items = await fromEdgar(); expect(items).toHaveLength(1); expect(items[0].source).toBe("SEC EDGAR");
    expect(fetchMock.mock.calls[0][1].headers["user-agent"]).toBe(secUserAgent()); expect(secUserAgent()).toMatch(/^AnchorlinePilot/);
    process.env.SEC_USER_AGENT = "TestCo research test@example.invalid"; fetchMock.mockResolvedValue(resp(ATOM));
    await fromEdgar(); expect(fetchMock.mock.calls[1][1].headers["user-agent"]).toBe("TestCo research test@example.invalid");
  });
  it("Finnhub: key goes in a header, never the URL; non-array JSON is rejected", async () => {
    process.env.FINNHUB_API_KEY = "fh_key_123456";
    fetchMock.mockResolvedValue(resp(JSON.stringify([{ id: 1, headline: "NVDA beats", url: "https://x.com/1", summary: "s", related: "NVDA,AMD", datetime: 1765700000 }])));
    const items = await fromFinnhub(); expect(items[0].tickers).toEqual(["NVDA", "AMD"]);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("fh_key"); expect(fetchMock.mock.calls[0][1].headers["X-Finnhub-Token"]).toBe("fh_key_123456");
    fetchMock.mockResolvedValue(resp(JSON.stringify({ error: "x" }))); await expect(fromFinnhub()).rejects.toThrow(/unexpected/);
  });
});

describe("source isolation and backoff", () => {
  const run = (f = feed) => runSource(`rss:${f.id}`, () => fromRssFeed(f));
  it("401, 429, 500, timeout, malformed XML, empty body: each returns [] and never throws", async () => {
    for (const st of [401, 403, 429, 503]) { fetchMock.mockResolvedValueOnce(resp("denied", st)); await expect(run({ ...feed, id: `s${st}` })).resolves.toEqual([]); }
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" })); await expect(run({ ...feed, id: "to" })).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(resp("<rss><channel><item>")); await expect(run({ ...feed, id: "bad" })).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(resp("")); await expect(run({ ...feed, id: "empty" })).resolves.toEqual([]);
    expect((await sourceHealth("rss:to")).lastError).toMatch(/timeout/); expect((await sourceHealth("rss:s401")).lastError).toMatch(/401/);
  });
  it("logs a warning without leaking secrets", async () => {
    process.env.FINNHUB_API_KEY = "supersecretkey99"; fetchMock.mockRejectedValueOnce(new Error("boom supersecretkey99"));
    await runSource("x", async () => { throw new Error("fail supersecretkey99"); });
    const logs = await q<{ msg: string }>("select msg from agent_logs where msg like '%source x failed%'"); expect(logs.length).toBe(1); expect(logs[0].msg).not.toContain("supersecretkey99");
  });
  it("one bad source does not block good ones", async () => {
    fetchMock.mockImplementation(async (u: string) => (String(u).includes("bad") ? resp("", 500) : resp(RSS)));
    const [a, b] = await Promise.all([run({ ...feed, id: "bad1", url: "https://bad.test/rss" }), run({ ...feed, id: "good" })]);
    expect(a).toEqual([]); expect(b.length).toBeGreaterThan(0);
  });
  it(`skips a source for 15 min after ${BACKOFF_AFTER} consecutive failures, then recovers`, async () => {
    fetchMock.mockResolvedValue(resp("", 500));
    for (let i = 0; i < BACKOFF_AFTER; i++) await run();
    const h = await sourceHealth("rss:t"); expect(h.fails).toBe(BACKOFF_AFTER); expect(h.skipUntil! - Date.now()).toBeGreaterThan(14 * 60e3);
    fetchMock.mockClear(); await run(); expect(fetchMock).not.toHaveBeenCalled(); // skipped
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(Date.now() + 16 * 60e3);
    fetchMock.mockResolvedValue(resp(RSS)); const items = await run(); vi.useRealTimers();
    expect(items.length).toBeGreaterThan(0); expect((await sourceHealth("rss:t")).fails).toBe(0);
  });
  it("caps items per source", async () => {
    const many = `<rss><channel>${Array.from({ length: 80 }, (_, i) => `<item><title>Story number ${i} word${i}</title><link>https://e.com/${i}</link></item>`).join("")}</channel></rss>`;
    fetchMock.mockResolvedValue(resp(many)); expect((await run()).length).toBe(25);
  });
});
