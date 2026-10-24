import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

let server, model, route;
const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;
const etfRoute = (search, env = { COINGLASS_API_KEY: "test-key" }) =>
  route.onRequest({ request: new Request(`https://test.example/api/etf-flows${search}`), env, waitUntil() {} });

test.before(async () => {
  server = await createServer({ appType: "custom", configFile: "vite.config.ts", logLevel: "silent", server: { middlewareMode: true, watch: null } });
  model = await server.ssrLoadModule("/src/features/market/model/etf-flows.ts");
  route = await server.ssrLoadModule("/functions/api/etf-flows.ts");
});
test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalCaches === undefined) delete globalThis.caches;
  else globalThis.caches = originalCaches;
});
test.after(async () => { try { await server?.close(); } catch { /* Vite SSR teardown */ } });

test("ETF flows accept both documented CoinGlass schemas and summarize 1D and 5D", () => {
  const day = (offset, flow, field = "flow_usd") => ({ timestamp: Date.UTC(2026, 9, 1 + offset), [field]: flow, etf_flows: [] });
  const days = model.normalizeEtfFlows({ code: "0", msg: "success", data: [day(2, 30), day(0, -10, "change_usd"), day(1, 20), day(3, 40), day(4, 50), day(5, 60)] });
  assert.deepEqual(days.map((d) => d.date), ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06"]);
  assert.deepEqual(model.summarizeEtfFlows(days), { date: "2026-10-06", day1Usd: 60, day5Usd: 200 });
  assert.throws(() => model.normalizeEtfFlows({ code: "40001", data: [] }), /code 40001/);
  assert.throws(() => model.normalizeEtfFlows({ code: "0", data: [{ timestamp: "x" }] }), /unreadable/);
});

test("ETF route needs a known asset and a key, and never forwards user input upstream", async () => {
  globalThis.caches = { default: { async match() {}, async put() {}, async delete() { return false; } } };
  globalThis.fetch = async () => assert.fail("rejected requests must not reach CoinGlass");
  assert.equal((await etfRoute("?asset=sol")).status, 400);
  assert.equal((await etfRoute("?asset=btc&url=https://evil.example")).status, 400);
  assert.equal((await etfRoute("?asset=btc", {})).status, 503, "no key reads as unavailable, not as an empty market");

  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), key: init.headers["CG-API-KEY"] };
    return Response.json({ code: "0", data: [{ timestamp: Date.UTC(2026, 9, 23), flow_usd: 221_700_000 }] });
  };
  const response = await etfRoute("?asset=eth");
  assert.equal(response.status, 200);
  assert.deepEqual(seen, { url: "https://open-api-v4.coinglass.com/api/etf/ethereum/flow-history", key: "test-key" });
  assert.deepEqual((await response.json()).days, [{ date: "2026-10-23", netFlowUsd: 221_700_000 }]);
});
