import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

let server, model, route;
const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;
const etfRoute = (search = "") =>
  route.onRequest({ request: new Request(`https://test.example/api/etf-flows${search}`), env: {}, waitUntil() {} });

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

test("ETF flows read the TFTC feed in date order, skip missing totals and summarize 1D and 5D", () => {
  const day = (offset, netFlowUsd) => ({ date: `2026-10-0${1 + offset}`, netFlowUsd, perEtfUsd: {} });
  const days = model.normalizeEtfFlows({ name: "US Spot Bitcoin ETF Daily Flows", days: [day(2, 30), day(0, -10), day(1, 20), day(3, 40), day(4, 50), day(5, 60), day(6, null)] });
  assert.deepEqual(days.map((d) => d.date), ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06"]);
  assert.deepEqual(model.summarizeEtfFlows(days), { date: "2026-10-06", day1Usd: 60, day5Usd: 200 });
  assert.throws(() => model.normalizeEtfFlows({ days: [{ date: "x", netFlowUsd: 1 }] }));
});

test("ETF route needs no key and only ever fetches the fixed TFTC feed", async () => {
  globalThis.caches = { default: { async match() {}, async put() {}, async delete() { return false; } } };
  let seen;
  globalThis.fetch = async (url) => {
    seen = String(url);
    return Response.json({ days: [{ date: "2026-10-22", netFlowUsd: -635_492_639 }] });
  };
  const response = await etfRoute("?asset=eth&url=https://evil.example");
  assert.equal(response.status, 200);
  assert.equal(seen, "https://www.tftc.io/bitcoin-etf-flows/data.json");
  assert.deepEqual((await response.json()).days, [{ date: "2026-10-22", netFlowUsd: -635_492_639 }]);
});
