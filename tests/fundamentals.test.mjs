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

const ADAPTER = "/src/services/adapters/yahoo-fundamentals.ts";

test("adaptYahooFundamentals: maps modules, computes analyst score, null when empty", async () => {
  const { adaptYahooFundamentals } = await loadModule(ADAPTER);
  const raw = {
    summaryDetail: { trailingPE: { raw: 24.5 } },
    defaultKeyStatistics: { priceToBook: { raw: 3.2 } },
    financialData: { debtToEquity: { raw: 45.6 }, recommendationKey: "buy" },
    recommendationTrend: {
      trend: [{ period: "0m", strongBuy: 5, buy: 5, hold: 0, sell: 0, strongSell: 0 }],
    },
    calendarEvents: { earnings: { earningsDate: [{ raw: 1800000000 }] } },
  };
  const f = adaptYahooFundamentals(raw);
  assert.equal(f.trailingPE, 24.5);
  assert.equal(f.priceToBook, 3.2);
  assert.equal(f.debtToEquity, 45.6);
  assert.equal(f.recommendationKey, "buy");
  assert.equal(f.analystCount, 10);
  // 5 strongBuy(+1) + 5 buy(+0.5) = 7.5 / 10 = 0.75
  assert.ok(Math.abs(f.analystScore - 0.75) < 1e-6);
  assert.equal(f.nextEarningsMs, 1800000000 * 1000);

  assert.equal(adaptYahooFundamentals(null), null);
  assert.equal(adaptYahooFundamentals({}), null, "no usable fields → null");
});
