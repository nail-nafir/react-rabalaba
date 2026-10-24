import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { aggregate, passesMetrics, windowTrades, pairedBlockBootstrap, selectCandidate, compare } from "../scripts/research-metrics.mjs";
import { journalTrades, claimHoldout, excursions, reconstructJournalEntries } from "../scripts/research-data.mjs";
import { dateBounds } from "../scripts/gate-compare.mjs";
import { v7Decision, tideByDay, tideFilter, pullbackDecisions, breakoutDecisions } from "../scripts/research-strategies.mjs";

let server;
async function load(path) {
  server ??= await createServer({ appType: "custom", configFile: "vite.config.ts", logLevel: "silent", server: { middlewareMode: true, watch: null } });
  return server.ssrLoadModule(path);
}
test.after(async () => { await server?.close(); });

function candles(count = 360) {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + 0.1 * i + Math.sin(i / 6) * 2;
    return { timestamp: 1735689600 + i * 3600, open: close - 0.1, high: close + 1, low: close - 1, close, volume: 1000 + i * 3 };
  });
}
const trade = (r, timestamp = 3600) => ({ grossR: r, r, decisionTimestamp: 0, decisionClosedAt: 3600, entryTimestamp: 3600, exitTimestamp: timestamp, exitReason: "initial_stop" });

test("research gate rejects the formerly accepted expectancy and PF regressions", () => {
  const baseline = { trades: 100, winRate: 70, expectancy: 0.3, profitFactor: 1.5, maxDrawdownR: 5 };
  assert.equal(passesMetrics({ trades: 60, winRate: 73, expectancy: 0.06, profitFactor: 1.2, maxDrawdownR: 4 }, baseline), false);
  const pass = { trades: 60, winRate: 73, expectancy: 0.36, profitFactor: 1.6, maxDrawdownR: 4 };
  assert.equal(passesMetrics(pass, baseline), true);
  assert.equal(passesMetrics({ ...pass, profitFactor: 1.4 }, baseline), false);
  assert.equal(passesMetrics({ ...pass, trades: 49 }, baseline), false);
  assert.equal(passesMetrics({ ...pass, maxDrawdownR: 6 }, baseline), false);
  assert.equal(passesMetrics({ ...pass, winRate: 60 }, baseline), true, "expectancy-first: a lower win rate can pass");
});

test("net win rate includes breakeven and costs are stressed per trade", () => {
  const rows = [trade(1), trade(0), { ...trade(-1), grossR: -0.8 }];
  assert.ok(Math.abs(aggregate(rows).winRate - 100 / 3) < 1e-12);
  assert.ok(Math.abs(aggregate(rows).expectancy) < 1e-12);
  assert.ok(aggregate(rows, { costMultiplier: 2 }).expectancy < 0);
  assert.equal(aggregate([trade(-1), trade(2)]).maxDrawdownR, aggregate([trade(2), trade(-1)]).maxDrawdownR);
});

test("common UTC folds purge cross-boundary and unfinished trades", () => {
  const { development, holdoutStart } = dateBounds("2025-01-01", "2026-01-01");
  assert.equal(development.at(-1)[1], holdoutStart);
  const rows = [
    { ...trade(1), decisionClosedAt: 80, entryTimestamp: 81, exitTimestamp: 84, exitClosedAt: 84 },
    { ...trade(1), decisionClosedAt: 84, entryTimestamp: 84, exitTimestamp: 92, exitClosedAt: 92 },
    { ...trade(1), decisionClosedAt: 80, entryTimestamp: 81, exitTimestamp: 84, exitClosedAt: 84, exitReason: "end_of_data" },
  ];
  assert.equal(windowTrades(rows, 70, 85).length, 1);
  assert.equal(windowTrades(rows, 85, 100).length, 0);
  assert.throws(() => dateBounds("2025-02-30", "2026-01-01"));
});

test("paired bootstrap keeps correlated assets and strategies in the same time block", () => {
  const rows = Array.from({ length: 16 }, (_, week) => [trade(2, week * 604800 + 3600), trade(-1, week * 604800 + 3600)]).flat();
  const result = pairedBlockBootstrap(rows, rows, 0, 16 * 604800, { iterations: 100 });
  assert.deepEqual(result.winRateDelta95, [0, 0]);
  assert.deepEqual(result.expectancyDelta95, [0, 0]);
  assert.equal(result.sufficient, false);
  assert.equal(selectCandidate({ a: { status: "unproven" } }), null);
  const passing = (expectancy) => ({ status: "passed", normal: { candidate: { expectancy }, baseline: { expectancy: 0.1 } } });
  assert.equal(selectCandidate({ a: passing(0.3), b: passing(0.4), ignored: { ...passing(1), status: "failed" } }), "b");
});

test("aggregate improvement cannot hide damage to one asset class", () => {
  const baseline = [], candidate = [];
  for (let week = 0; week < 14; week++) {
    for (const assetType of ["us-stock", "crypto"]) {
      for (let i = 0; i < 20; i++) {
        const timestamp = week * 604800 + 3600;
        baseline.push({ ...trade(i < 10 ? 1.5 : -1, timestamp), assetType });
        candidate.push({ ...trade(i < (assetType === "us-stock" ? 18 : 6) ? 1.5 : -1, timestamp), assetType });
      }
    }
  }
  assert.equal(passesMetrics(aggregate(candidate), aggregate(baseline)), true);
  const result = compare(candidate, baseline, 0, 14 * 604800, ["us-stock", "crypto"]);
  assert.equal(result.byClass.crypto.costs[0].nonDegrading, false);
  assert.equal(result.status, "failed");
});

test("a consumed holdout rejects another candidate and overlapping date ranges", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rabalaba-holdout-"));
  try {
    const ledger = join(dir, "ledger.json");
    await claimHoldout(ledger, { start: 100, end: 200, candidate: "extension" });
    await assert.rejects(claimHoldout(ledger, { start: 150, end: 250, candidate: "setup-room" }), /already opened/);
    await claimHoldout(ledger, { start: 200, end: 300, candidate: "extension" });
  } finally { await rm(dir, { recursive: true }); }
});

test("session window and research anchors match the exact production input", async () => {
  const { buildDecisionSeries } = await load("/src/core/engine/backtest.ts");
  const { computeSignal } = await load("/src/core/engine/signals.ts");
  const { buildSignalSeriesFromCandles, deriveCandleTrendState, resampleCandles, deriveTrendAnchors } = await load("/src/core/market/candles.ts");
  const bars = [];
  for (let day = 0; day < 110; day++) {
    const at = 1735689600 + day * 86400;
    if ([0, 6].includes(new Date(at * 1000).getUTCDay())) continue;
    for (let hour = 0; hour < 7; hour++) {
      const price = 100 + bars.length / 10;
      bars.push({ timestamp: at + (14 + hour) * 3600, open: price, high: price + 1, low: price - 1, close: price + 0.5, volume: 1000 });
    }
  }
  const decisions = buildDecisionSeries(bars, { assetType: "us-stock", lookbackSessions: 60, includeResearchFeatures: true });
  const last = decisions.at(-1);
  const input = bars.filter((c) => c.timestamp >= last.research.windowStart && c.timestamp <= last.timestamp);
  assert.equal(new Set(input.map((c) => Math.floor(c.timestamp / 86400))).size, 60);
  assert.ok(last.timestamp - input[0].timestamp > 60 * 86400);
  const anchors = deriveTrendAnchors(input, 4);
  const htf = deriveCandleTrendState(resampleCandles(input, 4, { includeTrailingPartial: false }));
  assert.deepEqual(last.outlook, computeSignal({ ...buildSignalSeriesFromCandles(input), assetType: "us-stock", timeframe: "swing", higherTimeframeTrend: htf.trend, higherTimeframeReady: htf.ready, ...anchors }));
  assert.equal(last.research.ema50Daily, anchors.dailyEma50);
  const calendarWindow = buildDecisionSeries(bars, { assetType: "us-stock", lookbackSeconds: 60 * 86400, includeResearchFeatures: true }).at(-1);
  assert.equal(calendarWindow.research.ema50Daily, undefined);
  assert.equal(calendarWindow.research.ema2004h, undefined);
});

test("forex session dates follow the exchange timezone across a UTC midnight", async () => {
  const { sessionStartIndices } = await load("/src/core/engine/research.ts");
  const bars = candles(2).map((c, i) => ({ ...c, timestamp: Date.parse("2026-07-19T23:00:00Z") / 1000 + i * 3600 }));
  assert.deepEqual(sessionStartIndices(bars), [0, 1]);
  assert.deepEqual(sessionStartIndices(bars, "Europe/London"), [0]);
});

test("future candles cannot rewrite past decisions", async () => {
  const { buildDecisionSeries } = await load("/src/core/engine/backtest.ts");
  const input = candles(1000);
  const options = { assetType: "us-stock", lookbackSessions: 60, includeResearchFeatures: true };
  const original = buildDecisionSeries(input, options);
  const changed = input.map((c, i) => i > 700 ? { ...c, close: c.close * 2, high: c.high * 3, volume: 1e8 } : c);
  assert.deepEqual(buildDecisionSeries(changed, options).filter((d) => d.barIndex <= 700), original.filter((d) => d.barIndex <= 700));
});

test("flow validation rejects stale and future publications", async () => {
  const { flowAtDecision } = await load("/src/core/engine/research.ts");
  const at = 1736000000;
  const flow = { source: "etf", score: 0.5, observedAt: at, availableAt: at + 60, expiresAt: at + 3600 };
  assert.equal(flowAtDecision(flow, at), null);
  assert.equal(flowAtDecision(flow, at + 3601), null);
  assert.equal(flowAtDecision({ ...flow, score: NaN }, at + 100), null);
  assert.equal(flowAtDecision(flow, at + 100), flow);
});

test("entry diagnostics measure structure room and extension for the journal audit", async () => {
  const { entryDiagnostics } = await load("/src/core/engine/research.ts");
  const { computeTradingPlan } = await load("/src/core/engine/trading-plan.ts");
  const outlook = { signal: "long", indicators: { atr: 1, ema20: 97, support: 95, resistance: 101, recentSwingLow: 95, recentSwingHigh: 101, adx: 20 } };
  const plan = computeTradingPlan(outlook, 100, "us-stock");
  assert.equal(plan.stopLoss, 94.75);
  const diagnostics = entryDiagnostics(outlook, plan);
  assert.ok(diagnostics.structureRoomR < 0.2);
  assert.equal(diagnostics.extensionAtr, 3);
  const clear = entryDiagnostics({ ...outlook, indicators: { ...outlook.indicators, resistance: 90, recentSwingHigh: 90 } }, plan);
  assert.equal(clear.structureRoomR, null, "structure already passed is not a barrier");
});

test("scale-out replay equals Journal on same-bar stop ratchet, for long and short", async () => {
  const { replayDecisionSeries } = await load("/src/core/engine/backtest.ts");
  const { evaluateFollow, computePnl } = await load("/src/core/trade/follow-trade-model.ts");
  for (const signal of ["long", "short"]) {
    const reflect = (p) => signal === "long" ? p : 200 - p;
    const bar = { timestamp: 3600, open: 100, high: signal === "long" ? 116 : 101, low: signal === "long" ? 99 : 84, close: reflect(108), volume: 1000 };
    const input = [{ ...bar, timestamp: 0 }, bar, { ...bar, timestamp: 7200 }];
    const outlook = { signal, regime: "trending", tier: "B", indicators: { atr: 4, support: 0, resistance: 0, recentSwingHigh: 0, recentSwingLow: 0, adx: 0 } };
    const decisions = [{ barIndex: 0, timestamp: 0, outlook, previousSignal: "neutral" }];
    const followed = { signal, entryPrice: 100, stopLoss: reflect(94), takeProfits: [109, 115, 121].map(reflect), highestTpReached: 0, engineVersion: "engine-v7" };
    const outcome = evaluateFollow(followed, bar.close, [bar]);
    const result = replayDecisionSeries(input, decisions, { assetType: "crypto", exitMode: "scaleOut" }).trades[0];
    assert.equal(result.exitReason, outcome.exitReason);
    assert.equal(result.exitTimestamp, outcome.closedAt);
    const gross = computePnl({ ...followed, highestTpReached: outcome.highestTpReached }, outcome.closePrice).r;
    assert.ok(Math.abs(result.grossR - gross) < 1e-12);
    assert.ok(Math.abs(gross - 1.8) < 1e-12);
  }
});

test("journal audit uses v7 scale-out, validates rows and reports unavailable diagnostics", async () => {
  const { rowToFollowedTrade } = await load("/src/core/trade/journal-mapper.ts");
  const { computePnl, ENTRY_BAR_TOLERANCE_MS } = await load("/src/core/trade/follow-trade-model.ts");
  const row = { id: "one", symbol: "AAPL", asset_type: "us-stock", signal: "long", entry_price: 100, stop_loss: 94, close_price: 109, take_profits: [109, 115, 121], highest_tp_reached: 2, engine_version: "engine-v7", opened_at: "2026-01-01T01:00:00Z", closed_at: "2026-01-01T02:00:00Z", created_at: "2026-01-01T01:05:00Z", decision_candle_closed_at: "2026-01-01T01:00:00Z", status: "sl" };
  const costs = { "us-stock": 0.0005 };
  const result = journalTrades([row, { ...row, id: "bad", close_price: null }], { rowToFollowedTrade, computePnl, costs });
  assert.equal(result.rejected.length, 1);
  assert.ok(Math.abs(result.trades[0].grossR - 1.8) < 1e-12);
  assert.ok(result.trades[0].r < result.trades[0].grossR);
  assert.equal(result.trades[0].diagnostics.publicationLagSeconds, 300);
  assert.equal(result.trades[0].diagnostics.extensionAtr, null);
  assert.deepEqual(excursions(result.trades[0], []), { mfeRUpperBound: null, maeRUpperBound: null });
  const containingBar = journalTrades([{ ...row, opened_at: "2026-01-01T02:00:05Z" }], { rowToFollowedTrade, computePnl, costs, entryBarToleranceMs: ENTRY_BAR_TOLERANCE_MS });
  assert.equal(containingBar.rejected.length, 0);
  assert.equal(containingBar.trades[0].exitTimestamp, containingBar.trades[0].entryTimestamp);
});

test("journal entry reconstruction uses only the recorded decision's history", async () => {
  const { sessionStartIndices, entryDiagnostics } = await load("/src/core/engine/research.ts");
  const { adaptYahooChart } = await load("/src/services/adapters/yahoo-adapter.ts");
  const { ENGINE_VERSION } = await load("/src/constants/signals.ts");
  const input = candles(1500);
  const row = { engineVersion: ENGINE_VERSION, direction: "long", decisionTimestamp: input[1470].timestamp, entryTimestamp: input[1471].timestamp + 5,
    exitTimestamp: input[1474].timestamp, entryPrice: input[1471].open, initialStop: input[1471].open - 3, diagnostics: {} };
  const raw = { meta: { symbol: "AAPL", exchangeTimezoneName: "UTC" } };
  const one = structuredClone(row), two = structuredClone(row);
  const deps = { sessionStartIndices, entryDiagnostics, adaptYahooChart, engineVersion: ENGINE_VERSION };
  reconstructJournalEntries([one], raw, input, deps);
  reconstructJournalEntries([two], raw, input.map((c, i) => i > 1474 ? { ...c, close: 1000, high: 1001, volume: 1e9 } : c), deps);
  assert.equal(one.diagnostics.entrySource, "reconstructed-current-history");
  assert.ok(Number.isFinite(one.diagnostics.extensionAtr));
  assert.ok(Number.isFinite(one.diagnostics.mfeRUpperBound));
  assert.deepEqual(one.diagnostics, two.diagnostics);
});

test("arena strategies follow their pre-registered rules without look-ahead", async () => {
  const neutral = (reason, directionScore, research = {}) => ({ barIndex: 300, outlook: { signal: "neutral", suppressedReason: reason, directionScore }, research: { close: 100, ...research } });
  // v7 undoes only the v8 history and cost holds; a history hold still meets v7's own trend gate.
  assert.equal(v7Decision(neutral("cost", 0.4)).outlook.signal, "long");
  assert.equal(v7Decision(neutral("cost", -0.4)).outlook.signal, "short");
  assert.equal(v7Decision(neutral("history", 0.4, { ema2004h: 105 })).outlook.signal, "neutral");
  assert.equal(v7Decision(neutral("history", 0.4, { ema2004h: 95 })).outlook.signal, "long");
  for (const reason of ["trend", "chop", "countertrend"]) assert.equal(v7Decision(neutral(reason, 0.9)).outlook.signal, "neutral");

  const { sessionStartIndices } = await load("/src/core/engine/research.ts");
  const { resampleCandlesToDaily } = await load("/src/core/market/candles.ts");
  const { calculateEMA } = await load("/src/core/engine/indicators.ts");
  const tideDeps = { sessionStartIndices, resampleCandlesToDaily, calculateEMA };
  const bars = Array.from({ length: 24 * 120 }, (_, i) => {
    const close = 100 + i * 0.05;
    return { timestamp: 1735689600 + i * 3600, open: close, high: close + 0.5, low: close - 0.5, close, volume: 1 };
  });
  const tides = tideByDay(bars, "UTC", tideDeps);
  const day = Math.floor(bars[24 * 90].timestamp / 86400);
  assert.deepEqual(tides.get(day), { up: true, down: false });
  const crashed = bars.map((c, i) => i >= 24 * 90 ? { ...c, open: 1, high: 1, low: 1, close: 1 } : c);
  assert.deepEqual(tideByDay(crashed, "UTC", tideDeps).get(day), tides.get(day), "a day's tide ignores that day and later candles");

  // C1 waits against the tide only while the 24-bar run is at least 2 ATR.
  const decision = { barIndex: 24 * 90 + 30, research: { decisionClosedAt: bars[24 * 90 + 30].timestamp + 3600 } };
  const short = { signal: "short", indicators: { atr: 0.1 } };
  assert.equal(tideFilter({ candles: bars, tides })({ decision, outlook: short }), true, "short move against an uptrend is a fall, not a chase");
  const chased = bars.map((c, i) => i === decision.barIndex ? { ...c, close: bars[decision.barIndex - 24].close - 1 } : c);
  assert.equal(tideFilter({ candles: chased, tides })({ decision, outlook: short }), false);
  assert.equal(tideFilter({ candles: chased, tides })({ decision, outlook: { ...short, signal: "long" } }), true, "with the tide nothing waits");

  // C2 and C3 emit only on their trigger and only through the v8 holds.
  const deps = { computeTradingPlan: (_, entry) => ({ entry, stopLoss: entry * 0.95 }), TRADE_COSTS: { crypto: 0.001 }, MAX_COST_TO_RISK: 0.1 };
  const ready = (i, indicators) => ({ barIndex: i, outlook: { signal: "neutral", dataQuality: { ready: true }, regime: "trending", indicators },
    research: { close: bars[i].close, ema50Daily: 1, ema2001h: 1, ema2004h: 1, decisionClosedAt: bars[i].timestamp + 3600 } });
  const touchAt = 2000, fireAt = 2002;
  const pullback = bars.map((c, i) => i === touchAt ? { ...c, low: c.close - 5 } : i === fireAt ? { ...c, close: bars[touchAt].high + 1 } : c);
  const trend = { adx: 35, plusDI: 30, minusDI: 10, ema20: bars[touchAt].close - 1, atr: 1 };
  const series = [ready(touchAt, trend), ready(touchAt + 1, trend), { ...ready(fireAt, trend), research: { ...ready(fireAt, trend).research, close: pullback[fireAt].close } }];
  assert.deepEqual(pullbackDecisions({ candles: pullback, decisions: series, assetType: "crypto", deps }).map((d) => d.outlook.signal), ["neutral", "neutral", "long"]);
  const weak = series.map((d) => ({ ...d, outlook: { ...d.outlook, indicators: { ...trend, adx: 20 } } }));
  assert.equal(pullbackDecisions({ candles: pullback, decisions: weak, assetType: "crypto", deps }).at(-1).outlook.signal, "neutral");
  const breakout = bars.map((c, i) => i === fireAt ? { ...c, close: c.close + 10 } : c);
  const up = new Map([[Math.floor((bars[fireAt].timestamp + 3600) / 86400), { up: true, down: false }]]);
  const fired = breakoutDecisions({ candles: breakout, decisions: [{ ...ready(fireAt, trend), research: { ...ready(fireAt, trend).research, close: breakout[fireAt].close } }], assetType: "crypto", ownTides: up, deps });
  assert.equal(fired[0].outlook.signal, "long");
  assert.equal(breakoutDecisions({ candles: breakout, decisions: [ready(fireAt, trend)], assetType: "crypto", ownTides: new Map(), deps })[0].outlook.signal, "neutral", "no tide, no breakout");
});
