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
      server: { middlewareMode: true },
    });
  }

  return server.ssrLoadModule(path);
}

test.after(async () => {
  if (server) await server.close();
});

function makeTrendCandles({
  count,
  start = 100,
  step = 1,
  volume = 1_000,
  volumeSpikeAtEnd = false,
}) {
  return Array.from({ length: count }, (_, index) => {
    const close = start + step * index;
    const previousClose =
      index === 0 ? close - step : start + step * (index - 1);

    return {
      open: previousClose,
      high: Math.max(close, previousClose) + Math.abs(step || 1) * 0.8,
      low: Math.min(close, previousClose) - Math.abs(step || 1) * 0.8,
      close,
      volume: volumeSpikeAtEnd && index === count - 1 ? volume * 3 : volume,
      // Daily spacing gives backtest windows the 50 completed days the
      // engine-v8 history gate needs before any signal can trade.
      timestamp: (index + 1) * 86_400,
    };
  });
}

function makeRangingCandles(count) {
  return Array.from({ length: count }, (_, index) => {
    const close = 100 + (index % 2 === 0 ? 0.2 : -0.2);

    return {
      open: 100,
      high: close + 0.5,
      low: close - 0.5,
      close,
      volume: 1_000,
      timestamp: index + 1,
    };
  });
}

async function computeFromCandles(candles, options = {}) {
  const { computeSignal } = await loadModule("/src/core/engine/signals.ts");
  const { buildSignalSeriesFromCandles } = await loadModule(
    "/src/core/market/candles.ts",
  );

  return computeSignal({
    ...buildSignalSeriesFromCandles(candles),
    assetType: "us-stock",
    timeframe: "swing",
    // A daily anchor at the last close passes the history gate without
    // blocking either direction; gate tests override it.
    dailyEma50: candles.at(-1).close,
    ...options,
  });
}

test("normalizes Yahoo candles without breaking OHLCV alignment", async () => {
  const { normalizeYahooCandles, buildSignalSeriesFromCandles } =
    await loadModule("/src/core/market/candles.ts");

  const candles = normalizeYahooCandles(
    {
      open: [9, 10, 11, 12],
      high: [11, 12, 13, 14],
      low: [8, 9, 10, 11],
      close: [10, 11, null, 13],
      volume: [100, null, 300, 400],
    },
    [1, 2, 3, 4],
  );

  assert.equal(candles.length, 3);
  assert.deepEqual(
    candles.map((candle) => candle.timestamp),
    [1, 2, 4],
  );
  assert.equal(candles[1].close, 11);
  assert.equal(candles[1].volume, 0);

  const signalSeries = buildSignalSeriesFromCandles(candles);
  assert.deepEqual(signalSeries.prices, [10, 11, 13]);
  assert.deepEqual(signalSeries.highPrices, [11, 12, 14]);
  assert.deepEqual(signalSeries.lowPrices, [8, 9, 11]);
});

test("cron candle mode rejects impossible OHLC rows and missing timestamps", async () => {
  const { normalizeYahooCandles } = await loadModule(
    "/src/core/market/candles.ts",
  );
  const candles = normalizeYahooCandles(
    {
      open: [100, 100, 100],
      high: [99, 102, 102],
      low: [98, 98, 98],
      close: [99, 101, 101],
      volume: [-1, 10, 10],
    },
    [1, 2, null],
    { requireTimestamps: true, requirePhysical: true },
  );

  assert.equal(candles.length, 1);
  assert.equal(candles[0].timestamp, 2);
  assert.equal(candles[0].volume, 10);
});

test("resampling starts a new bucket across a session gap", async () => {
  const { resampleCandles } = await loadModule("/src/core/market/candles.ts");
  const candles = Array.from({ length: 5 }, (_, index) => ({
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
    timestamp: index < 3 ? index + 1 : index + 18,
  }));

  assert.deepEqual(
    resampleCandles(candles, 3).map((candle) => candle.volume),
    [3, 2],
  );
});

test("signal candles exclude the still-forming bar and HTF drops a trailing partial bucket", async () => {
  const { closedCandlesForSignal, resampleCandles, deriveCandleTrendState } =
    await loadModule("/src/core/market/candles.ts");
  const candles = Array.from({ length: 5 }, (_, index) => ({
    open: 100 + index,
    high: 102 + index,
    low: 99 + index,
    close: 101 + index,
    volume: 10,
    timestamp: 100 + index * 60,
  }));

  assert.equal(
    closedCandlesForSignal(candles, { interval: "1m", nowSeconds: 399 })
      .length,
    4,
  );
  assert.equal(
    closedCandlesForSignal(candles, { interval: "1m", nowSeconds: 400 })
      .length,
    5,
  );
  assert.deepEqual(
    resampleCandles(candles, 3, { includeTrailingPartial: false }).map(
      (candle) => candle.volume,
    ),
    [30],
  );
  assert.equal(deriveCandleTrendState(candles).ready, false);
});

test("signal candles drop Yahoo's pseudo bar and the hourly bar still behind it", async () => {
  const { closedCandlesForSignal } = await loadModule(
    "/src/core/market/candles.ts",
  );
  const hourly = [0, 3600, 7200, 10_740].map((timestamp) => ({
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
    timestamp,
  }));

  assert.deepEqual(
    closedCandlesForSignal(hourly, {
      interval: "1h",
      nowSeconds: 10_740,
    }).map((candle) => candle.timestamp),
    [0, 3600],
  );
});

test("an equity hourly candle starting at :30 closes validly at the next :30", async () => {
  const { closedCandlesForSignal } = await loadModule(
    "/src/core/market/candles.ts",
  );
  const candle = {
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
    timestamp: 9 * 3600 + 30 * 60,
  };

  assert.equal(
    closedCandlesForSignal([candle], {
      interval: "1h",
      nowSeconds: 10 * 3600 + 29 * 60 + 59,
    }).length,
    0,
  );
  assert.equal(
    closedCandlesForSignal([candle], {
      interval: "1h",
      nowSeconds: 10 * 3600 + 30 * 60,
    }).length,
    1,
  );
});

test("RSI stays neutral in a flat market and DMI exposes ADX direction", async () => {
  const { calculateRSI, calculateDMI } = await loadModule(
    "/src/core/engine/indicators.ts",
  );

  assert.equal(calculateRSI(Array(40).fill(100)), 50);

  const candles = makeTrendCandles({ count: 80, step: 1 });
  const highs = candles.map((candle) => candle.high);
  const lows = candles.map((candle) => candle.low);
  const closes = candles.map((candle) => candle.close);
  const dmi = calculateDMI(highs, lows, closes);

  assert.ok(dmi.plusDI > dmi.minusDI);
  assert.ok(dmi.adx > 25);
});

test("clean bullish trend returns LONG with ready data", async () => {
  const result = await computeFromCandles(
    makeTrendCandles({ count: 130, step: 1, volumeSpikeAtEnd: true }),
  );

  assert.equal(result.dataQuality.ready, true);
  assert.equal(result.trend, "bullish");
  assert.equal(result.signal, "long");
  assert.ok(result.directionScore >= 0.3);
  assert.ok(result.categoryScores.trend > 0);
  // De-correlated scoring must NOT produce fake near-certainty for a clean trend.
  assert.ok(result.strength < 90);
});

test("clean bearish trend returns SHORT with ready data", async () => {
  const result = await computeFromCandles(
    makeTrendCandles({
      count: 130,
      start: 280,
      step: -1,
      volumeSpikeAtEnd: true,
    }),
  );

  assert.equal(result.dataQuality.ready, true);
  assert.equal(result.trend, "bearish");
  assert.equal(result.signal, "short");
  assert.ok(result.directionScore <= -0.3);
  assert.ok(result.categoryScores.trend < 0);
});

test("trend gate holds a LONG under a long-horizon anchor (engine-v7)", async () => {
  // Clean uptrend ends at 229; an anchor above that price blocks the long.
  const candles = makeTrendCandles({ count: 130, step: 1, volumeSpikeAtEnd: true });
  for (const anchor of [{ dailyEma50: 300 }, { higherTimeframeEma200: 300 }]) {
    const held = await computeFromCandles(candles, anchor);
    assert.equal(held.signal, "neutral");
    assert.equal(held.suppressed, true);
    assert.equal(held.suppressedReason, "trend");
    assert.ok(held.reasons.warnings.some((w) => w.startsWith("Trend gate")));
  }
  const allowed = await computeFromCandles(candles, {
    dailyEma50: 150,
    higherTimeframeEma200: 200,
  });
  assert.equal(allowed.signal, "long", "anchors below price keep the long");
  assert.equal(allowed.suppressed, false);
});

test("trend gate holds a SHORT above a long-horizon anchor (engine-v7)", async () => {
  // Clean downtrend ends at 151; a daily anchor below that price blocks it.
  const candles = makeTrendCandles({ count: 130, start: 280, step: -1, volumeSpikeAtEnd: true });
  const held = await computeFromCandles(candles, { dailyEma50: 100 });
  assert.equal(held.signal, "neutral");
  assert.equal(held.suppressed, true);
  const allowed = await computeFromCandles(candles, { dailyEma50: 200 });
  assert.equal(allowed.signal, "short");
});

test("history gate holds a lean until the daily trend anchor exists (engine-v8)", async () => {
  const candles = makeTrendCandles({ count: 130, step: 1, volumeSpikeAtEnd: true });
  const young = await computeFromCandles(candles, { dailyEma50: undefined });
  assert.equal(young.signal, "neutral");
  assert.equal(young.suppressed, true);
  assert.equal(young.suppressedReason, "history");
  assert.ok(young.reasons.warnings.some((w) => w.startsWith("History gate")));
  assert.ok(young.strength >= 30, "the held lean keeps its conviction");
});

test("cost gate holds a stop that costs would eat (engine-v8)", async () => {
  // The structural stop sits ~0.6% below a ~10,129 close: wide enough for the
  // 0.4% US floor, too tight for crypto (0.1% per side must stay ≤ 10% of risk).
  const candles = makeTrendCandles({ count: 130, start: 10_000, step: 1, volumeSpikeAtEnd: true });
  const stock = await computeFromCandles(candles);
  assert.equal(stock.signal, "long");
  assert.equal("suppressedReason" in stock, false, "no undefined keys on a clean outlook");
  const crypto = await computeFromCandles(candles, { assetType: "crypto" });
  assert.equal(crypto.signal, "neutral");
  assert.equal(crypto.suppressedReason, "cost");
  assert.ok(crypto.reasons.warnings.some((w) => w.startsWith("Cost gate")));
});

test("deriveTrendAnchors skips anchors the window is too short for", async () => {
  const { deriveTrendAnchors } = await loadModule("/src/core/market/candles.ts");
  const hour = 3600;
  const hourly = (count) =>
    Array.from({ length: count }, (_, i) => ({
      open: 100 + i,
      high: 101 + i,
      low: 99 + i,
      close: 100 + i,
      volume: 1_000,
      timestamp: 1_700_000_000 + i * hour,
    }));
  const short = deriveTrendAnchors(hourly(300), 4);
  assert.equal(short.higherTimeframeEma200, undefined, "75 HTF bars < 200");
  assert.equal(short.dailyEma50, undefined, "12 days < 50");
  const long = deriveTrendAnchors(hourly(24 * 60), 4);
  assert.ok(long.higherTimeframeEma200 > 0, "360 HTF bars");
  assert.ok(long.dailyEma50 > 0, "60 days of hours → 50+ finished days");
});

test("strong uptrend overbought RSI does not auto-short", async () => {
  const result = await computeFromCandles(
    makeTrendCandles({ count: 80, step: 1 }),
  );

  assert.notEqual(result.signal, "short");
  assert.ok(result.directionScore > 0);
  assert.ok(
    result.reasons.bullish.some((reason) =>
      reason.includes("momentum can stay extended"),
    ),
  );
});

test("insufficient candle depth forces neutral and caps confidence", async () => {
  const result = await computeFromCandles(
    makeTrendCandles({ count: 40, step: 1 }),
  );

  assert.equal(result.dataQuality.ready, false);
  assert.equal(result.signal, "neutral");
  assert.ok(result.strength <= 25);
  assert.ok(
    result.reasons.warnings.some((warning) => warning.includes("requires 120")),
  );
});

test("ranging market stays neutral", async () => {
  const result = await computeFromCandles(makeRangingCandles(80));

  assert.equal(result.trend, "sideways");
  assert.equal(result.signal, "neutral");
});

test("zero-heavy volume marks data unreliable and disables OBV/spike", async () => {
  // Bullish trend but ~half the recent candles report zero volume (crypto-like).
  const candles = makeTrendCandles({ count: 130, step: 1 }).map(
    (candle, i) => ({
      ...candle,
      volume: i % 2 === 0 ? 0 : 1_000,
    }),
  );
  // Force a fake "spike" on the last candle that should be ignored.
  candles[candles.length - 1].volume = 50_000;

  const result = await computeFromCandles(candles);

  assert.equal(result.dataQuality.volumeReliable, false);
  assert.equal(result.indicators.volumeSpike, false);
  assert.equal(result.indicators.obvTrend, "flat");
  assert.ok(
    result.reasons.warnings.some((w) => w.includes("Volume data unreliable")),
  );
  assert.ok(
    [...result.reasons.bullish, ...result.reasons.bearish].every(
      (r) => !r.includes("Volume spike") && !r.includes("OBV"),
    ),
  );
});

test("healthy volume keeps reliability flag on", async () => {
  const result = await computeFromCandles(
    makeTrendCandles({ count: 130, step: 1, volume: 1_000 }),
  );

  assert.equal(result.dataQuality.volumeReliable, true);
});

test("classifyRegime distinguishes the four regimes", async () => {
  const { classifyRegime } = await loadModule("/src/core/engine/regime.ts");

  const base = {
    strongAdx: 25,
    highVolAtrPercent: 5,
    squeezeBandwidthPercent: 3,
    squeezeMaxAdx: 20,
  };

  assert.equal(
    classifyRegime({ adx: 30, atrPercent: 2, bbBandwidthPercent: 8, ...base }),
    "trending",
  );
  assert.equal(
    classifyRegime({ adx: 15, atrPercent: 2, bbBandwidthPercent: 8, ...base }),
    "ranging",
  );
  assert.equal(
    classifyRegime({ adx: 15, atrPercent: 7, bbBandwidthPercent: 8, ...base }),
    "high_volatility",
  );
  assert.equal(
    classifyRegime({
      adx: 12,
      atrPercent: 1,
      bbBandwidthPercent: 1.5,
      ...base,
    }),
    "low_volatility",
  );
});

test("engine exposes a regime on the outlook", async () => {
  const result = await computeFromCandles(
    makeTrendCandles({ count: 130, step: 1 }),
  );

  assert.equal(result.regime, "trending");
});

test("chop/no-trade filter keeps low-volatility squeeze neutral", async () => {
  const result = await computeFromCandles(makeRangingCandles(130));

  assert.equal(result.dataQuality.ready, true);
  assert.equal(result.regime, "low_volatility");
  assert.equal(result.signal, "neutral");
  assert.ok(
    result.reasons.warnings.some((w) => w.includes("Chop/no-trade filter")),
  );
});

test("category scoring still signals when volume is unreliable (weights redistribute)", async () => {
  // Clean bullish trend but every candle has zero volume -> volume category off.
  const candles = makeTrendCandles({ count: 130, step: 1 }).map((c) => ({
    ...c,
    volume: 0,
  }));
  const result = await computeFromCandles(candles);

  assert.equal(result.dataQuality.volumeReliable, false);
  assert.equal(result.categoryScores.volume, 0);
  assert.equal(result.signal, "long");
  assert.ok(result.directionScore >= 0.3);
});

test("conflicting higher timeframe downgrades conviction", async () => {
  const candles = makeTrendCandles({ count: 130, step: 1 });
  const base = await computeFromCandles(candles);
  const conflicted = await computeFromCandles(candles, {
    higherTimeframeTrend: "bearish",
  });

  assert.ok(conflicted.directionScore < base.directionScore);
  assert.ok(
    conflicted.reasons.warnings.some((w) =>
      w.includes("Higher-timeframe trend is bearish"),
    ),
  );
});

test("aligned higher timeframe boosts conviction", async () => {
  const candles = makeTrendCandles({ count: 130, step: 1 });
  const base = await computeFromCandles(candles);
  const aligned = await computeFromCandles(candles, {
    higherTimeframeTrend: "bullish",
  });

  assert.ok(aligned.directionScore >= base.directionScore);
  assert.equal(aligned.signal, "long");
});

test("detectSwingLevels finds fractal pivots", async () => {
  const { detectSwingLevels } = await loadModule(
    "/src/core/engine/indicators.ts",
  );

  const highs = [1, 2, 3, 2, 1];
  const lows = [5, 4, 3, 4, 5];
  const { swingHigh, swingLow } = detectSwingLevels(highs, lows);

  assert.equal(swingHigh, 3);
  assert.equal(swingLow, 3);
});

test("trading plan derives RR from structure distance and clamps it", async () => {
  const { computeTradingPlan } = await loadModule(
    "/src/core/engine/trading-plan.ts",
  );
  const longOutlook = (recentSwingHigh) => ({
    signal: "long",
    indicators: {
      atr: 1,
      support: 0,
      resistance: 0,
      adx: 20,
      recentSwingHigh,
      recentSwingLow: 95,
    },
  });

  const mid = computeTradingPlan(longOutlook(110), 100, "us-stock");
  const far = computeTradingPlan(longOutlook(200), 100, "us-stock");

  assert.ok(mid.stopLoss < 100 && mid.takeProfit1 > 100);
  assert.ok(mid.riskRewardRatio > 1 && mid.riskRewardRatio <= 4);
  // A farther structural target implies a larger reward-to-risk.
  assert.ok(far.riskRewardRatio > mid.riskRewardRatio);
  assert.ok(far.riskRewardRatio <= 4);
});

test("trading plan falls back cleanly with thin data", async () => {
  const { computeTradingPlan } = await loadModule(
    "/src/core/engine/trading-plan.ts",
  );
  const plan = computeTradingPlan(
    {
      signal: "long",
      indicators: {
        atr: 0,
        support: 0,
        resistance: 0,
        adx: 20,
        recentSwingHigh: 0,
        recentSwingLow: 0,
      },
    },
    100,
    "crypto",
  );

  assert.ok(plan !== null);
  assert.ok(plan.stopLoss < 100 && plan.takeProfit1 > 100);
  assert.ok(plan.riskRewardRatio >= 1);
});

async function runBacktestOn(candles, options = {}) {
  const { runBacktest } = await loadModule("/src/core/engine/backtest.ts");
  return runBacktest(candles, {
    assetType: "us-stock",
    timeframe: "swing",
    ...options,
  });
}

test("backtest reports a profitable uptrend with valid metrics", async () => {
  const { metrics, trades } = await runBacktestOn(
    makeTrendCandles({ count: 300, step: 2 }),
  );

  assert.ok(metrics.trades > 0);
  assert.ok(metrics.winRate >= 0 && metrics.winRate <= 1);
  assert.ok(metrics.expectancy > 0);
  assert.ok(metrics.maxDrawdownR >= 0);
  // No lookahead: every entry fills at the entry bar's open.
  assert.ok(trades.every((t) => t.entryIndex >= 120));
  assert.ok(trades.every((t) => t.decisionIndex < t.entryIndex));
  assert.ok(trades.every((t) => t.decisionTimestamp < t.entryTimestamp));
  assert.ok(trades.every((t) => t.exitTimestamp >= t.entryTimestamp));
  assert.ok(trades.every((t) => t.grossR >= t.r));
});

test("backtest defaults to progressive exits while the runner stays explicit", async () => {
  const candles = makeTrendCandles({ count: 300, step: 2 });
  const implicit = await runBacktestOn(candles);
  const progressive = await runBacktestOn(candles, { exitMode: "progressive" });
  const runner = await runBacktestOn(candles, { exitMode: "runner" });

  assert.deepEqual(implicit, progressive);
  assert.equal(progressive.trades[0].exitReason, "final_take_profit");
  // The runner has no final target: the clean trend keeps it open longer.
  assert.notEqual(runner.trades[0].exitReason, "final_take_profit");
  assert.ok(runner.trades[0].exitIndex > progressive.trades[0].exitIndex);
  assert.ok(runner.trades[0].grossR > progressive.trades[0].grossR);
});

test("backtest scaleOut ratchets the stop to TP1 after the second leg like production", async () => {
  const { replayDecisionSeries } = await loadModule("/src/core/engine/backtest.ts");
  const bar = (open, high, low, close, i) => ({ open, high, low, close, volume: 1_000, timestamp: 1_000 + i });
  // Entry 100, ATR 4 → stop 94 (6 risk), fallback RR 1.5 → TP 109 / 115 / 121.
  const candles = [
    bar(99, 100, 98, 100, 0),
    bar(100, 116, 99.5, 114, 1), // TP1 + TP2 fill in the entry bar
    bar(113, 113.5, 108, 108.5, 2), // dips through TP1 → ratcheted stop
    bar(108.5, 109, 108, 108.5, 3),
  ];
  const outlook = (signal) => ({
    signal,
    regime: "trending",
    tier: "B",
    indicators: { atr: 4, support: 0, resistance: 0, adx: 0, recentSwingHigh: 0, recentSwingLow: 0 },
  });
  const decisions = [
    { barIndex: 0, timestamp: 1_000, outlook: outlook("long"), previousSignal: "neutral" },
    { barIndex: 1, timestamp: 1_001, outlook: outlook("neutral"), previousSignal: "long" },
    { barIndex: 2, timestamp: 1_002, outlook: outlook("neutral"), previousSignal: "neutral" },
  ];
  const { trades } = replayDecisionSeries(candles, decisions, {
    assetType: "crypto",
    exitMode: "scaleOut",
  });
  assert.equal(trades.length, 1);
  assert.equal(trades[0].exitReason, "progressive_stop");
  assert.equal(trades[0].exitIndex, 2);
  // 50% @109 + 30% @115 + 20% @109 → 0.75R + 0.75R + 0.3R
  assert.ok(Math.abs(trades[0].grossR - 1.8) < 1e-9, `grossR ${trades[0].grossR}`);
});

test("backtest has no lookahead: future candles do not change past entries", async () => {
  const candles = makeTrendCandles({ count: 300, step: 2 });
  const { trades } = await runBacktestOn(candles);
  assert.ok(trades.length > 0);
  const first = trades[0];

  // Corrupt everything AFTER the first trade's entry bar, then re-run.
  const corrupted = candles.map((c, i) =>
    i > first.entryIndex ? { ...c, open: 1, high: 1, low: 1, close: 1 } : c,
  );
  const { trades: after } = await runBacktestOn(corrupted);

  assert.ok(after.length > 0);
  assert.equal(after[0].entryIndex, first.entryIndex);
  assert.equal(after[0].entryPrice, first.entryPrice);
  assert.equal(after[0].direction, first.direction);
});

test("backtest fills a stop gap at the next bar open", async () => {
  const candles = makeTrendCandles({ count: 300, step: 2 });
  const { trades } = await runBacktestOn(candles);
  const first = trades[0];
  assert.ok(first && first.exitIndex > first.entryIndex);

  const gapIndex = first.entryIndex + 1;
  const gapped = candles.map((candle, index) =>
    index === gapIndex
      ? { ...candle, open: 1, high: 1, low: 1, close: 1 }
      : candle,
  );
  const { trades: after } = await runBacktestOn(gapped);

  assert.equal(after[0].entryIndex, first.entryIndex);
  assert.equal(after[0].exitIndex, gapIndex);
  assert.equal(after[0].exitPrice, 1);
  assert.equal(after[0].exitReason, "initial_stop");
});

test("decision series is built once and replays exactly like runBacktest", async () => {
  const { buildDecisionSeries, replayDecisionSeries, runBacktest } =
    await loadModule("/src/core/engine/backtest.ts");
  const candles = makeTrendCandles({ count: 300, step: 2 });
  const options = { assetType: "us-stock", timeframe: "swing" };
  const decisions = buildDecisionSeries(candles, options);

  assert.deepEqual(
    replayDecisionSeries(candles, decisions, options),
    runBacktest(candles, options),
  );
});

test("backtest signal episodes require neutral before same-direction re-entry", async () => {
  const { replayDecisionSeries } = await loadModule(
    "/src/core/engine/backtest.ts",
  );
  // Every bar reaches TP3 (105.25 for ATR 1), so each trade closes in its
  // entry bar and only the episode rule decides re-entry.
  const candles = Array.from({ length: 5 }, (_, index) => ({
    open: 100,
    high: 106,
    low: 99,
    close: 101,
    volume: 100,
    timestamp: index * 3600,
  }));
  const outlook = (signal) => ({
    signal,
    strength: signal === "neutral" ? 0 : 70,
    tier: "B",
    regime: "trending",
    indicators: {
      atr: 1,
      support: 0,
      resistance: 0,
      adx: 20,
      recentSwingHigh: 0,
      recentSwingLow: 0,
    },
  });
  const decisions = [
    { barIndex: 0, timestamp: 0, outlook: outlook("long"), previousSignal: "neutral" },
    { barIndex: 1, timestamp: 3600, outlook: outlook("long"), previousSignal: "long" },
    { barIndex: 2, timestamp: 7200, outlook: outlook("neutral"), previousSignal: "long" },
    { barIndex: 3, timestamp: 10_800, outlook: outlook("long"), previousSignal: "neutral" },
  ];

  const v5 = replayDecisionSeries(candles, decisions, {
    assetType: "us-stock",
  });
  const repeat = replayDecisionSeries(candles, decisions, {
    assetType: "us-stock",
    signalEpisodes: false,
  });

  assert.equal(v5.trades.length, 2);
  assert.equal(repeat.trades.length, 3);
});

test("production and backtest agree on a TP2 close-confirmed progressive stop", async () => {
  const { replayDecisionSeries } = await loadModule(
    "/src/core/engine/backtest.ts",
  );
  const { computeTradingPlan } = await loadModule(
    "/src/core/engine/trading-plan.ts",
  );
  const { evaluateFollow } = await loadModule(
    "/src/core/trade/follow-trade-model.ts",
  );
  const outlook = {
    signal: "long",
    strength: 70,
    tier: "B",
    regime: "trending",
    indicators: {
      atr: 2,
      support: 0,
      resistance: 0,
      adx: 20,
      recentSwingHigh: 0,
      recentSwingLow: 0,
    },
  };
  const candles = [
    { open: 99, high: 101, low: 98, close: 100, volume: 100, timestamp: 0 },
    {
      open: 100,
      high: 108,
      low: 98,
      close: 104.5,
      volume: 100,
      timestamp: 3600,
    },
  ];
  const result = replayDecisionSeries(
    candles,
    [{ barIndex: 0, timestamp: 0, outlook, previousSignal: "neutral" }],
    { assetType: "us-stock" },
  );
  const plan = computeTradingPlan(outlook, candles[1].open, "us-stock");
  const production = evaluateFollow(
    {
      ...longTradeFixture(plan),
    },
    candles[1].close,
    [{ ...candles[1], timestamp: candles[1].timestamp * 1000, isClosed: true }],
  );

  assert.equal(result.trades[0].entryPrice, plan.entry);
  assert.equal(result.trades[0].exitPrice, production.closePrice);
  assert.equal(result.trades[0].exitReason, production.exitReason);
  assert.equal(result.trades[0].exitReason, "progressive_stop");
});

test("production and backtest agree on an engine-v8 runner stopped behind a virtual rung", async () => {
  const { replayDecisionSeries } = await loadModule("/src/core/engine/backtest.ts");
  const { computeTradingPlan } = await loadModule("/src/core/engine/trading-plan.ts");
  const { evaluateFollow, computePnl } = await loadModule("/src/core/trade/follow-trade-model.ts");
  const outlook = (signal) => ({
    signal,
    strength: 70,
    tier: "B",
    regime: "trending",
    indicators: { atr: 2, support: 0, resistance: 0, adx: 20, recentSwingHigh: 0, recentSwingLow: 0 },
  });
  // Entry 100, stop 97 (1R = 3), TP 104.5 / 107.5 / 110.5, virtual TP4 113.5.
  const candles = [
    { open: 99, high: 101, low: 98, close: 100, volume: 100, timestamp: 0 },
    { open: 100, high: 114, low: 99, close: 112, volume: 100, timestamp: 3600 },
    { open: 112, high: 112.5, low: 107, close: 108, volume: 100, timestamp: 7200 },
  ];
  const decisions = [
    { barIndex: 0, timestamp: 0, outlook: outlook("long"), previousSignal: "neutral" },
    { barIndex: 1, timestamp: 3600, outlook: outlook("neutral"), previousSignal: "long" },
  ];
  const result = replayDecisionSeries(candles, decisions, { assetType: "us-stock", exitMode: "runner" }).trades[0];
  const plan = computeTradingPlan(outlook("long"), candles[1].open, "us-stock");
  const trade = { ...longTradeFixture(plan), engineVersion: "engine-v8" };
  const production = evaluateFollow(
    trade,
    candles[2].close,
    candles.slice(1).map((c) => ({ ...c, timestamp: c.timestamp * 1000, isClosed: true })),
  );

  assert.equal(production.highestTpReached, 4, "TP4 sits one 1R step past TP3");
  assert.equal(production.closePrice, 107.5, "two rungs behind TP4 is TP2");
  assert.equal(result.exitReason, production.exitReason);
  assert.equal(result.exitReason, "progressive_stop");
  const gross = computePnl({ ...trade, highestTpReached: production.highestTpReached }, production.closePrice).r;
  assert.ok(Math.abs(gross - 2.25) < 1e-9, `25% @104.5 + 75% @107.5 = 2.25R, got ${gross}`);
  assert.ok(Math.abs(result.grossR - gross) < 1e-9);
});

function longTradeFixture(plan) {
  return {
    id: "parity",
    symbol: "AAA",
    name: "AAA",
    assetType: "us-stock",
    signal: "long",
    timeframe: "swing",
    entryPrice: plan.entry,
    stopLoss: plan.stopLoss,
    takeProfits: [plan.takeProfit1, plan.takeProfit2, plan.takeProfit3],
    riskRewardRatio: plan.riskRewardRatio,
    strengthAtEntry: 70,
    followedAt: 3600 * 1000,
    highestTpReached: 0,
    status: "open",
  };
}
