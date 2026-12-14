import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

let server;
let model;
let usConstants;
let idxConstants;

const DAY_SEC = 86_400;
const BASE_TS = 1_765_000_000;

function makeDailySeries(spanDays, startClose, stepPerDay = 0, skipRange = null) {
  const candles = [];
  for (let day = 0; day <= spanDays; day += 1) {
    if (skipRange && day >= skipRange[0] && day <= skipRange[1]) continue;
    candles.push({
      timestamp: BASE_TS + day * DAY_SEC,
      close: startClose + day * stepPerDay,
    });
  }
  return candles;
}

test.before(async () => {
  server = await createServer({
    appType: "custom",
    configFile: "vite.config.ts",
    logLevel: "silent",
    server: { middlewareMode: true, watch: null },
  });
  model = await server.ssrLoadModule(
    "/src/features/market/model/sector-rotation.ts",
  );
  usConstants = await server.ssrLoadModule("/src/constants/us.ts");
  idxConstants = await server.ssrLoadModule("/src/constants/idx.ts");
});

test.after(async () => {
  try {
    await server?.close();
  } catch {
    /* Vite SSR teardown */
  }
});

test("computeSymbolHorizonReturns computes exact 1m, 3m, and 1y calendar returns", () => {
  const candles = makeDailySeries(365, 100, 1);
  // Latest close at day 365 = 465.
  // 1m lookback: day 335 close = 435 -> (465-435)/435 * 100 = 6.89655...%
  // 3m lookback: day 274 close = 374 -> (465-374)/374 * 100 = 24.33155...%
  // 1y lookback: day 0 close = 100 -> (465-100)/100 * 100 = 365%
  const res = model.computeSymbolHorizonReturns(candles);
  assert.ok(res["1m"] !== null);
  assert.ok(res["3m"] !== null);
  assert.ok(res["1y"] !== null);
  assert.ok(Math.abs(res["1m"] - ((465 - 435) / 435) * 100) < 1e-6);
  assert.ok(Math.abs(res["3m"] - ((465 - 374) / 374) * 100) < 1e-6);
  assert.ok(Math.abs(res["1y"] - 365) < 1e-6);
});

test("computeSymbolHorizonReturns tolerates weekend/holiday boundary gaps and rejects short histories", () => {
  // Yahoo 1y starting 363 days back + an 11-day Lebaran exchange holiday before day 335
  const candles = makeDailySeries(363, 100, 1, [326, 336]);
  const res = model.computeSymbolHorizonReturns(candles);
  // 1m falls back to day 325 (age 38 days <= 45 maxAgeDays), 1y falls back to day 0 (span 363 >= 340 minSpanDays)
  assert.ok(res["1m"] !== null);
  assert.ok(res["3m"] !== null);
  assert.ok(res["1y"] !== null);

  // Short-history IPO (60 days): only 1m is valid; 3m and 1y must stay null (never faked)
  const ipo = makeDailySeries(60, 100, 0.5);
  const ipoRes = model.computeSymbolHorizonReturns(ipo);
  assert.ok(ipoRes["1m"] !== null);
  assert.equal(ipoRes["3m"], null);
  assert.equal(ipoRes["1y"], null);
});

test("buildSectorRotation aggregates equal-weight constituents cleanly and sortSectorRows orders descending", () => {
  const definitions = [
    {
      id: "SEC_A",
      labelKey: "intelligence.sector_tech",
      symbols: ["A1.JK", "A2.JK"],
    },
    {
      id: "SEC_B",
      labelKey: "intelligence.sector_energy",
      symbols: ["B1.JK", "B2.JK"],
    },
    {
      id: "SEC_EMPTY",
      labelKey: "intelligence.sector_utilities",
      symbols: ["Z1.JK", "Z2.JK"],
    },
  ];

  // A1: +10% 1m, A2 missing -> SEC_A averages valid constituent (+10%, never diluted to +5% or 0%)
  const a1 = [
    { timestamp: BASE_TS, close: 100 },
    { timestamp: BASE_TS + 30 * DAY_SEC, close: 110 },
  ];
  // B1: -20% 1m, B2: +10% 1m -> SEC_B average = -5%
  const b1 = [
    { timestamp: BASE_TS, close: 100 },
    { timestamp: BASE_TS + 30 * DAY_SEC, close: 80 },
  ];
  const b2 = [
    { timestamp: BASE_TS, close: 100 },
    { timestamp: BASE_TS + 30 * DAY_SEC, close: 110 },
  ];

  const seriesMap = new Map([
    ["A1.JK", a1],
    ["B1.JK", b1],
    ["B2.JK", b2],
  ]);

  const rows = model.buildSectorRotation(definitions, seriesMap);
  const secA = rows.find((r) => r.id === "SEC_A");
  const secB = rows.find((r) => r.id === "SEC_B");
  const secEmpty = rows.find((r) => r.id === "SEC_EMPTY");

  assert.equal(secA.validConstituents, 1);
  assert.equal(secA.totalConstituents, 2);
  assert.ok(Math.abs(secA.returns["1m"] - 10) < 1e-6);

  assert.equal(secB.validConstituents, 2);
  assert.ok(Math.abs(secB.returns["1m"] - -5) < 1e-6);

  assert.equal(secEmpty.validConstituents, 0);
  assert.equal(secEmpty.returns["1m"], null);

  // Shuffled input -> sorted descending by 1m, with null rows last
  const sorted = model.sortSectorRows([secEmpty, secB, secA], "1m");
  assert.deepEqual(
    sorted.map((r) => r.id),
    ["SEC_A", "SEC_B", "SEC_EMPTY"],
  );
});

test("US_SECTOR_ETFS and IDX_SECTOR_PROXIES cover all 11 GICS / IDX-IC sectors without duplicate tickers", () => {
  assert.equal(usConstants.US_SECTOR_ETFS.length, 11);
  const usTickers = usConstants.US_SECTOR_ETFS.map((s) => s.symbol);
  assert.equal(new Set(usTickers).size, 11);

  assert.equal(idxConstants.IDX_SECTOR_PROXIES.length, 11);
  const idxIds = idxConstants.IDX_SECTOR_PROXIES.map((s) => s.id);
  assert.equal(new Set(idxIds).size, 11);
  for (const sector of idxConstants.IDX_SECTOR_PROXIES) {
    assert.equal(sector.constituents.length, 2);
    for (const sym of sector.constituents) {
      assert.match(sym, /\.JK$/);
    }
  }
});
