import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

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
  if (server) await server.close();
});

const CHART_IND = "/src/features/trading-plan/model/chart-indicators.ts";
const CORE_IND = "/src/core/engine/indicators.ts";
const MODEL = "/src/features/trading-plan/model/trade-setup-model.ts";

function makeHourlyCandles(closes, startTs = Date.UTC(2026, 9, 5, 0, 0, 0) / 1000) {
  return closes.map((close, i) => {
    const open = i === 0 ? close : closes[i - 1];
    const hi = Math.max(open, close) * 1.005;
    const lo = Math.min(open, close) * 0.995;
    return {
      open,
      high: hi,
      low: lo,
      close,
      volume: 1000 + i * 10,
      timestamp: startTs + i * 3600,
    };
  });
}

test("calculateFullRSISeries: 1:1 candle alignment and tail matches calculateRSI", async () => {
  const { calculateFullRSISeries } = await loadModule(CHART_IND);
  const { calculateRSI } = await loadModule(CORE_IND);

  assert.deepEqual(calculateFullRSISeries([]), []);
  const short = calculateFullRSISeries([10, 11, 12], 14);
  assert.equal(short.length, 3);
  assert.ok(short.every((v) => v === null));

  // Long series (> 300 bars): previously truncated to ~86 items in chart.
  const prices = Array.from(
    { length: 320 },
    (_, i) => 100 + i * 0.2 + Math.sin(i / 4) * 5,
  );
  const full = calculateFullRSISeries(prices, 14);
  assert.equal(full.length, prices.length);
  for (let i = 0; i < 14; i++) assert.equal(full[i], null);
  for (let i = 14; i < full.length; i++) {
    assert.ok(Number.isFinite(full[i]) && full[i] >= 0 && full[i] <= 100);
  }
  assert.ok(Math.abs(full.at(-1) - calculateRSI(prices, 14)) < 1e-12);
});

test("calculateStochRSISeries: 1:1 alignment, [0..100] bounds, flat guard", async () => {
  const { calculateStochRSISeries } = await loadModule(CHART_IND);

  const flat = Array(80).fill(50);
  const flatRes = calculateStochRSISeries(flat);
  assert.equal(flatRes.rsi.length, 80);
  assert.equal(flatRes.k.length, 80);
  assert.equal(flatRes.d.length, 80);
  assert.equal(flatRes.k.at(-1), 50);
  assert.equal(flatRes.d.at(-1), 50);

  const wave = Array.from(
    { length: 120 },
    (_, i) => 100 + Math.sin(i / 5) * 10 + i * 0.1,
  );
  const res = calculateStochRSISeries(wave, 14, 14, 3, 3);
  assert.equal(res.k.length, 120);
  assert.equal(res.d.length, 120);
  assert.equal(res.k[0], null);
  assert.equal(res.d[0], null);
  assert.ok(res.k.at(-1) !== null && res.k.at(-1) >= 0 && res.k.at(-1) <= 100);
  assert.ok(res.d.at(-1) !== null && res.d.at(-1) >= 0 && res.d.at(-1) <= 100);
});

test("computeEmaRibbon: masks warmup and detects exact Bull and Bear flips", async () => {
  const { computeEmaRibbon } = await loadModule(CHART_IND);

  // Start falling so EMA12 < EMA25, then rally strongly (Bull flip), then drop (Bear flip).
  const closes = [
    ...Array.from({ length: 35 }, (_, i) => 200 - i * 2),
    ...Array.from({ length: 45 }, (_, i) => 132 + i * 3),
    ...Array.from({ length: 45 }, (_, i) => 264 - i * 3.5),
  ];
  const candles = makeHourlyCandles(closes);
  const ribbon = computeEmaRibbon(candles, 12, 25);

  assert.equal(ribbon.fast.length, candles.length);
  assert.equal(ribbon.slow.length, candles.length);
  assert.equal(ribbon.fast[10], null);
  assert.ok(ribbon.fast[11] !== null);
  assert.equal(ribbon.slow[23], null);
  assert.ok(ribbon.slow[24] !== null);

  assert.ok(ribbon.flips.some((f) => f.side === "bull"), "emits bull crossover");
  assert.ok(ribbon.flips.some((f) => f.side === "bear"), "emits bear crossover");
  assert.ok(
    ribbon.flips.every((f) => f.index >= 25),
    "no flips emitted during EMA25 warmup",
  );
  assert.equal(ribbon.currentSide, "bear");
  assert.ok(
    ribbon.barsSinceLastFlip !== null && ribbon.barsSinceLastFlip >= 0,
  );
});

test("buildRibbonSegments: splits cleanly at crossover with interpolated join", async () => {
  const { buildRibbonSegments } = await loadModule(MODEL);
  const fast = [null, 10, 12, 8, 6];
  const slow = [null, 11, 10, 10, 8];
  const segs = buildRibbonSegments(fast, slow);

  // 1->2 crosses from bear (-1) to bull (+2); 2->3 crosses from bull (+2) to bear (-2).
  assert.equal(segs.length, 3);
  assert.equal(segs[0].side, "bear");
  assert.equal(segs[1].side, "bull");
  assert.equal(segs[2].side, "bear");
  // End of segment 0 equals start of segment 1 (exact crossover join, no gap).
  assert.deepEqual(segs[0].points.at(-1), segs[1].points[0]);
  assert.deepEqual(segs[1].points.at(-1), segs[2].points[0]);
});

test("computeLocalTrend: classifies strong bullish, strong bearish, chop guard, and scale invariance", async () => {
  const { computeLocalTrend } = await loadModule(CHART_IND);

  // Strong sustained uptrend
  const bullCandles = makeHourlyCandles(
    Array.from({ length: 80 }, (_, i) => 100 * Math.pow(1.006, i)),
  );
  const bull = computeLocalTrend(bullCandles);
  assert.equal(bull.state, "strong_bullish");
  assert.ok(bull.score >= 70);

  // Scale invariance: BTC-scale ($60,000) vs micro-cap ($0.0001) get identical TLOC score.
  const scaledCandles = bullCandles.map((c) => ({
    ...c,
    open: c.open * 600,
    high: c.high * 600,
    low: c.low * 600,
    close: c.close * 600,
  }));
  const scaled = computeLocalTrend(scaledCandles);
  assert.equal(scaled.state, bull.state);
  assert.equal(scaled.score, bull.score);

  // Strong sustained downtrend
  const bearCandles = makeHourlyCandles(
    Array.from({ length: 80 }, (_, i) => 200 * Math.pow(0.994, i)),
  );
  const bear = computeLocalTrend(bearCandles);
  assert.equal(bear.state, "strong_bearish");
  assert.ok(bear.score <= -70);

  // Flat chop cannot falsely report strong trend.
  const flatCandles = makeHourlyCandles(Array(80).fill(100));
  const flat = computeLocalTrend(flatCandles);
  assert.equal(flat.state, "neutral");
});

test("computeKeyLevels: derives non-repainting prior completed day & week extremes", async () => {
  const { computeKeyLevels } = await loadModule(CHART_IND);

  // 14 full days of hourly bars starting Monday 2026-10-05 00:00 UTC.
  const monday = Date.UTC(2026, 9, 5, 0, 0, 0) / 1000;
  const candles = [];
  for (let day = 0; day < 14; day++) {
    for (let h = 0; h < 24; h++) {
      const base = 100 + day * 5;
      candles.push({
        open: base,
        high: base + 3,
        low: base - 2,
        close: base + 1,
        volume: 1000,
        timestamp: monday + (day * 24 + h) * 3600,
      });
    }
  }
  const levels = computeKeyLevels(candles);
  const byId = Object.fromEntries(levels.map((l) => [l.id, l.price]));

  // Latest day is day 13 (Sunday of week 2); previous completed day is day 12.
  assert.equal(byId.dmax, 100 + 12 * 5 + 3);
  assert.equal(byId.dmin, 100 + 12 * 5 - 2);
  // Previous completed week is week 1 (days 0..6).
  assert.equal(byId.wmax, 100 + 6 * 5 + 3);
  assert.equal(byId.wmin, 100 + 0 * 5 - 2);

  // Mutating today's running bar does NOT repaint dmax/dmin/wmax/wmin.
  const mutated = [...candles];
  mutated[mutated.length - 1] = { ...mutated.at(-1), high: 9999, low: 1 };
  const afterMutate = Object.fromEntries(
    computeKeyLevels(mutated).map((l) => [l.id, l.price]),
  );
  assert.deepEqual(afterMutate, byId);
});

test("computeChartStats & resampleChartTimeframe: computes range, ATR usage, returns, and resamples cleanly", async () => {
  const { computeChartStats, resampleChartTimeframe } = await loadModule(CHART_IND);

  // 35 days of hourly candles (840 bars)
  const closes = Array.from({ length: 840 }, (_, i) => 100 + i * 0.05);
  const candles = makeHourlyCandles(closes);
  const latest = candles.at(-1).close;

  const stats = computeChartStats(candles, latest);
  assert.ok(stats.dayHigh !== null && stats.dayLow !== null);
  assert.ok(stats.dayRangePct !== null && stats.dayRangePct >= 0 && stats.dayRangePct <= 100);
  assert.ok(stats.atr14d !== null && stats.atr14d > 0);
  assert.ok(stats.atrUsagePct !== null && stats.atrUsagePct > 0);
  assert.ok(stats.return7d !== null && stats.return7d > 0);
  assert.ok(stats.return30d !== null && stats.return30d > 0);
  assert.ok(stats.ema200DistancePct !== null && stats.ema200DistancePct > 0);

  assert.equal(resampleChartTimeframe(candles, "1h"), candles);
  const h4 = resampleChartTimeframe(candles, "4h");
  const d1 = resampleChartTimeframe(candles, "1d");
  assert.equal(h4.length, 210);
  assert.equal(d1.length, 35);
});
