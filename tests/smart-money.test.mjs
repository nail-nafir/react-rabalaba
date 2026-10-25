import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

// Swallow stray async rejections emitted while Vite's SSR server tears down at
// end-of-file. Real test failures surface synchronously as assertion errors.
process.on("unhandledRejection", () => {});

let server;

async function loadModule(path) {
  if (!server) {
    server = await createServer({
      appType: "custom",
      configFile: "vite.config.ts",
      logLevel: "silent",
      server: { middlewareMode: true, watch: null },
    });
  }
  return server.ssrLoadModule(path);
}

test.after(async () => {
  try {
    if (server) await server.close();
  } catch {
    // Vite's SSR server can reject on teardown; not a test failure.
  }
});

test("yahooToHyperliquidCoin maps USD crypto, handles k-contracts, rejects non-crypto", async () => {
  const { yahooToHyperliquidCoin } = await loadModule("/src/services/api/hyperliquid.ts");
  assert.equal(yahooToHyperliquidCoin("BTC-USD"), "BTC");
  assert.equal(yahooToHyperliquidCoin("SOL-USD"), "SOL");
  assert.equal(yahooToHyperliquidCoin("PEPE-USD"), "kPEPE");
  // Yahoo's numeric collision suffix is dropped; short real digits stay.
  assert.equal(yahooToHyperliquidCoin("PEPE24478-USD"), "kPEPE");
  assert.equal(yahooToHyperliquidCoin("HYPE32196-USD"), "HYPE");
  assert.equal(yahooToHyperliquidCoin("S32684-USD"), "S");
  assert.equal(yahooToHyperliquidCoin("C98-USD"), "C98");
  assert.equal(yahooToHyperliquidCoin("AAPL"), null);
  assert.equal(yahooToHyperliquidCoin("EURUSD=X"), null);
});

test("fetchHyperliquidContexts keys perps by name, skips delisted, reports 8h funding", async () => {
  const { fetchHyperliquidContexts } = await loadModule("/src/services/api/hyperliquid.ts");
  const original = globalThis.fetch;
  let body;
  globalThis.fetch = async (url, init) => {
    body = { url: String(url), payload: JSON.parse(init.body) };
    return Response.json([
      { universe: [{ name: "BTC" }, { name: "MATIC", isDelisted: true }, { name: "kPEPE" }] },
      [{ funding: "0.0000125", openInterest: "43011.9" }, { funding: "0.01", openInterest: "1" }, { funding: "x" }],
    ]);
  };
  try {
    const contexts = await fetchHyperliquidContexts();
    assert.deepEqual(body, { url: "https://api.hyperliquid.xyz/info", payload: { type: "metaAndAssetCtxs" } });
    assert.deepEqual(Object.keys(contexts), ["BTC", "kPEPE"]);
    assert.ok(Math.abs(contexts.BTC.fundingRate - 0.0001) < 1e-12, "hourly 0.00125% reads as 0.01% per 8h");
    assert.equal(contexts.BTC.openInterest, 43011.9);
    assert.deepEqual(contexts.kPEPE, {}, "unreadable numbers stay absent, never zero");
  } finally {
    globalThis.fetch = original;
  }
});

test("derivePositioning: OI↑price↑ = new longs (bullish positioning)", async () => {
  const { derivePositioning } = await loadModule(
    "/src/core/engine/smart-money.ts",
  );
  const sm = derivePositioning({
    openInterest: 1000,
    openInterestDelta: 0.1,
    fundingRate: 0.0001,
    priceChangePercent: 5,
  });
  assert.ok(sm.positioningScore > 0);
  assert.match(sm.label, /New longs/);
});

test("derivePositioning: extreme positive funding is CONTRARIAN bearish", async () => {
  const { derivePositioning } = await loadModule(
    "/src/core/engine/smart-money.ts",
  );
  const sm = derivePositioning({
    openInterest: 1000,
    openInterestDelta: 0,
    fundingRate: 0.001, // well above the extreme threshold
    priceChangePercent: 0,
  });
  assert.ok(sm.positioningScore < 0, "crowded longs → negative (squeeze risk)");
  assert.match(sm.label, /Crowded longs/);
});

