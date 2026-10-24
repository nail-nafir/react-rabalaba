import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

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
    /* vite SSR teardown can reject; not a test failure */
  }
});

/** One close per month-end, so each month's return is exactly the given %. */
function monthlyCandles(returnsByYear) {
  const candles = [];
  let close = 100;
  for (const [year, octoberPct] of Object.entries(returnsByYear)) {
    for (let month = 0; month < 12; month++) {
      close *= month === 9 ? 1 + octoberPct / 100 : 1;
      candles.push({ timestamp: Date.UTC(Number(year), month, 28) / 1000, close });
    }
  }
  return candles;
}

test("seasonality counts completed years only and reports the sample size", async () => {
  const { deriveSeasonality } = await loadModule("/src/core/engine/seasonality.ts");
  const october = { 2016: 5, 2017: -2, 2018: 3, 2019: 4, 2020: -1, 2021: 6, 2022: 2, 2023: -3, 2024: 1, 2025: 7, 2026: -50 };
  const result = deriveSeasonality(monthlyCandles(october), 9, 2026);
  assert.equal(result.years, 10, "the running 2026 October never counts");
  assert.equal(result.up, 7);
  assert.equal(result.firstYear, 2016);
  assert.equal(result.lastYear, 2025);
  assert.ok(Math.abs(result.medianPct - 2.5) < 1e-9, "median of an even sample is the midpoint");
});

test("seasonality refuses a sample too small to mean anything", async () => {
  const { deriveSeasonality, MIN_SEASONALITY_YEARS } = await loadModule("/src/core/engine/seasonality.ts");
  const young = monthlyCandles({ 2022: 4, 2023: 4, 2024: 4, 2025: 4 });
  assert.equal(MIN_SEASONALITY_YEARS, 5);
  assert.equal(deriveSeasonality(young, 9, 2026), null);
});
