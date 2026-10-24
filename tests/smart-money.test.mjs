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

test("yahooToBinancePerp maps USD crypto, handles 1000x, rejects non-crypto", async () => {
  const { yahooToBinancePerp } = await loadModule("/src/services/api/binance.ts");
  assert.equal(yahooToBinancePerp("BTC-USD"), "BTCUSDT");
  assert.equal(yahooToBinancePerp("SOL-USD"), "SOLUSDT");
  assert.equal(yahooToBinancePerp("PEPE-USD"), "1000PEPEUSDT");
  // Yahoo's numeric collision suffix is dropped; short real digits stay.
  assert.equal(yahooToBinancePerp("PEPE24478-USD"), "1000PEPEUSDT");
  assert.equal(yahooToBinancePerp("HYPE32196-USD"), "HYPEUSDT");
  assert.equal(yahooToBinancePerp("S32684-USD"), "SUSDT");
  assert.equal(yahooToBinancePerp("C98-USD"), "C98USDT");
  assert.equal(yahooToBinancePerp("AAPL"), null);
  assert.equal(yahooToBinancePerp("EURUSD=X"), null);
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

