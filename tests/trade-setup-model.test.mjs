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

const SRC = "/src/features/trading-plan/model/trade-setup-model.ts";

function makeCandles(prices) {
  return prices.map((close, i) => ({
    open: i === 0 ? close : prices[i - 1],
    high: close + 1,
    low: close - 1,
    close,
    volume: 1000,
    timestamp: i + 1,
  }));
}

const longPlan = {
  entry: 100,
  stopLoss: 90,
  takeProfit1: 110,
  takeProfit2: 120,
  takeProfit3: 130,
  riskRewardRatio: 1,
};

const shortPlan = {
  entry: 100,
  stopLoss: 110,
  takeProfit1: 90,
  takeProfit2: 80,
  takeProfit3: 70,
  riskRewardRatio: 1,
};

test("priceToRatio maps endpoints and clamps", async () => {
  const { priceToRatio } = await loadModule(SRC);
  assert.equal(priceToRatio(0, 0, 10), 0);
  assert.equal(priceToRatio(10, 0, 10), 1);
  assert.equal(priceToRatio(5, 0, 10), 0.5);
  assert.equal(priceToRatio(-5, 0, 10), 0); // clamped
  assert.equal(priceToRatio(15, 0, 10), 1); // clamped
  assert.equal(priceToRatio(5, 5, 5), 0.5); // degenerate domain
});

test("chart wheel intent preserves pan and lets the dialog own vertical scroll", async () => {
  const { isChartPriceAxisPoint, resolveChartWheelIntent } = await loadModule(SRC);

  assert.equal(resolveChartWheelIntent(40, 4, false), "pan");
  assert.equal(resolveChartWheelIntent(-40, 4, true), "pan");
  assert.equal(resolveChartWheelIntent(4, 40, false), "scroll");
  assert.equal(resolveChartWheelIntent(4, 40, true), "zoom");
  assert.equal(resolveChartWheelIntent(0, 0, true), "scroll");

  assert.equal(isChartPriceAxisPoint(700, 100, 650, 752, 12, 360), true);
  assert.equal(isChartPriceAxisPoint(649, 100, 650, 752, 12, 360), false);
  assert.equal(isChartPriceAxisPoint(700, 361, 650, 752, 12, 360), false);
});

test("long setup: domain covers all levels + candles, TP>entry>SL", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const m = buildTradeSetupModel(makeCandles([85, 100, 120, 135]), longPlan, "long", 100);

  assert.equal(m.signal, "long");
  // wide price action → no cap needed → domain encloses the extreme level (130)
  assert.ok(m.priceMax > 130, "max encloses TP3");
  assert.ok(m.priceMin < 90, "min encloses SL");

  const byKey = Object.fromEntries(m.levels.map((l) => [l.key, l]));
  assert.ok(byKey.tp1.price > byKey.entry.price);
  assert.ok(byKey.sl.price < byKey.entry.price);
  assert.equal(m.risk, 10);
  assert.equal(byKey.entry.kind, "entry");
  assert.equal(byKey.sl.kind, "risk");
  assert.equal(byKey.tp3.kind, "profit");
});

test("scale follows recent action + levels, ignoring old far-away candles", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const old = Array.from({ length: 120 }, (_, i) => ({
    open: 40, high: 42, low: 38, close: 41, volume: 1000, timestamp: i + 1,
  }));
  const recent = Array.from({ length: 120 }, (_, i) => ({
    open: 100, high: 102, low: 98, close: 101, volume: 1000, timestamp: i + 121,
  }));
  const plan = {
    entry: 100, stopLoss: 95, takeProfit1: 108,
    takeProfit2: 116, takeProfit3: 124, riskRewardRatio: 1.6,
  };
  const m = buildTradeSetupModel([...old, ...recent], plan, "long", 100);

  assert.ok(m.priceMin > 90, "old $40 candles do not drag the scale down");
  assert.ok(m.priceMax > 124, "domain still encloses the furthest TP");
});

test("recent run-up above the levels is enclosed, not clipped", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  // SHORT entered after a drop: levels sit BELOW a recent high plateau (mirrors
  // the SUI "kepotong" bug — entry 72.41, levels 67.8–73.89, price had run to ~81).
  const plan = {
    entry: 72.41, stopLoss: 73.89, takeProfit1: 70.77,
    takeProfit2: 69.29, takeProfit3: 67.8, riskRewardRatio: 2,
  };
  // Plateau near 80 (above every level) then drift down into the levels.
  const candles = makeCandles([78, 80, 80.5, 80.2, 79, 75, 73, 72]);
  const m = buildTradeSetupModel(candles, plan, "short", 71.49);

  const maxHigh = Math.max(...candles.map((c) => c.high));
  const minLow = Math.min(...candles.map((c) => c.low));
  assert.ok(m.priceMax >= maxHigh, "domain top encloses the recent high (no clip)");
  assert.ok(m.priceMin <= minLow, "domain bottom encloses the recent low (no clip)");
});

test("R multiples increase across take-profits", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const m = buildTradeSetupModel([], longPlan, "long", 100);
  const byKey = Object.fromEntries(m.levels.map((l) => [l.key, l]));
  assert.ok(byKey.tp1.rMultiple < byKey.tp2.rMultiple);
  assert.ok(byKey.tp2.rMultiple < byKey.tp3.rMultiple);
  assert.equal(byKey.tp1.rMultiple, 1); // 10/10
  assert.equal(byKey.entry.rMultiple, 0);
});

test("pctFromCurrent signs follow direction", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const long = buildTradeSetupModel([], longPlan, "long", 100);
  const lk = Object.fromEntries(long.levels.map((l) => [l.key, l]));
  assert.ok(lk.tp1.pctFromCurrent > 0, "long TP above current");
  assert.ok(lk.sl.pctFromCurrent < 0, "long SL below current");

  const short = buildTradeSetupModel([], shortPlan, "short", 100);
  const sk = Object.fromEntries(short.levels.map((l) => [l.key, l]));
  assert.equal(short.signal, "short");
  assert.ok(sk.tp1.pctFromCurrent < 0, "short TP below current");
  assert.ok(sk.sl.pctFromCurrent > 0, "short SL above current");
});

test("robust with empty candles (domain from levels only)", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const m = buildTradeSetupModel([], longPlan, "long", 100);
  assert.ok(Number.isFinite(m.priceMin));
  assert.ok(Number.isFinite(m.priceMax));
  assert.ok(m.priceMax > m.priceMin);
  assert.equal(m.levels.length, 5);
});

test("handles missing takeProfit3", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const m = buildTradeSetupModel([], { ...longPlan, takeProfit3: undefined }, "long", 100);
  assert.equal(m.levels.filter((l) => l.kind === "profit").length, 2);
  assert.equal(m.profitZone.to, 120);
});

test("focusPriceDomain: candles + nearest level per side, farther levels pinned", async () => {
  const { focusPriceDomain } = await loadModule(SRC);
  // BMRI.JK short (user screenshot): candles 3,190..4,286, SL and entry inside,
  // TP3 22.6% away used to squash the candles into the top band.
  const d = focusPriceDomain([3190, 4286, 3250], [3679, 3470, 3104, 2896, 2687], 0.05);
  assert.equal(d.lo, 3104, "the nearest target below joins the range");
  assert.equal(d.hi, 4286);
  assert.deepEqual(d.pinnedBelow, [2896, 2687], "nearest first");
  assert.deepEqual(d.pinnedAbove, []);
  assert.ok(d.min < d.lo && d.max > d.hi);

  const far = focusPriceDomain([90, 100], [110, 120, 130, 140], 0.05);
  assert.equal(far.hi, 100, "110 is a full span away: pinned, not in range");
  assert.deepEqual(far.pinnedAbove, [110, 120, 130, 140], "every level stays pinned");
  assert.ok(Math.abs(far.max - 100 - 0.05 * (10 / 0.9)) < 1e-9, "no label at that edge: the stack takes no height");

  // A label at that edge (the last price) keeps its own price: the stack
  // reserves just enough room above it.
  const tagged = focusPriceDomain([90, 100], [110, 120], 0.05, 99.5);
  assert.ok((tagged.max - 99.5) / (tagged.max - tagged.min) >= 2.7 * 0.05 - 1e-9);

  // ATOM-USD long panned ~45 days back (user screenshot): candles 1.44..1.53,
  // every level and the last price above them. All pin in price order; the
  // candles keep the height.
  const atom = focusPriceDomain([1.44, 1.53], [1.76, 1.73, 1.82, 1.85, 1.88], 0.05, 1.75);
  assert.deepEqual(atom.pinnedAbove, [1.73, 1.75, 1.76, 1.82, 1.85, 1.88]);
  assert.ok(Math.abs(atom.max - 1.53 - 0.05 * (0.09 / 0.9)) < 1e-9);

  // The last price follows the level rules: just past the candles it joins
  // the range; at a level's price it stacks after that level.
  const justAbove = focusPriceDomain([90, 100], [130], 0.05, 101);
  assert.equal(justAbove.hi, 101);
  assert.deepEqual(justAbove.pinnedAbove, [130]);
  assert.deepEqual(focusPriceDomain([1, 2], [3], 0.05, 3).pinnedAbove, [3, 3]);

  // NCKL.JK short: TP1 sits 25% of the candle span below them, past the 15%
  // reach, so all three TPs pin and the entry chip still clears the stack.
  const nckl = focusPriceDomain([650, 905], [707, 655, 587, 534, 482], 0.05);
  assert.equal(nckl.lo, 650);
  assert.deepEqual(nckl.pinnedBelow, [587, 534, 482]);
  assert.ok((655 - nckl.min) / (nckl.max - nckl.min) >= 3.7 * 0.05 - 1e-9);

  const inside = focusPriceDomain([90, 110], [95, 100, 105], 0.05);
  assert.deepEqual([inside.lo, inside.hi], [90, 110]);
  assert.ok(Math.abs(inside.max - 110 - 0.05 * (20 / 0.9)) < 1e-9, "plain 5% room");

  assert.ok(focusPriceDomain([0.8, 2], [0.5, 0.2, 0.1], 0.3).min >= 0, "never below 0");

  // NEAR (closed): TP1 sits 112% of the candle span above them, so it is
  // pinned instead of squashing the candles into the bottom band.
  const near = focusPriceDomain([4.45, 5.45], [5.3, 4.67, 6.57, 7.21, 7.85], 0.05);
  assert.deepEqual([near.lo, near.hi], [4.45, 5.45]);
  assert.deepEqual(near.pinnedAbove, [6.57, 7.21, 7.85]);
});

test("niceTicks: round exchange-style steps inside the range", async () => {
  const { niceTicks } = await loadModule(SRC);
  assert.deepEqual(niceTicks(2908, 4319, 5), [3000, 3250, 3500, 3750, 4000, 4250], "Rupiah: 250 steps, not 3.966");
  assert.deepEqual(niceTicks(1.0712, 1.0798, 4), [1.072, 1.074, 1.076, 1.078], "forex decimals stay clean");
  assert.deepEqual(niceTicks(73142.78, 81671.99, 5), [74000, 76000, 78000, 80000]);
  assert.deepEqual(niceTicks(5, 5), [5], "flat range");
});

test("spreadLabels: overlapping axis labels separate, order kept, inside bounds", async () => {
  const { spreadLabels } = await loadModule(SRC);
  // ADMR: last price (1.085) sat on the TP3 pill (1.088).
  assert.deepEqual(spreadLabels([300, 302, 100], 20, 0, 400), [300, 320, 100]);
  assert.deepEqual(spreadLabels([395, 398], 20, 0, 400), [380, 400], "pulled back above the bottom");
  assert.deepEqual(spreadLabels([5, 50], 20, 10, 400), [10, 50], "clamped to the top");
});

test("defaultFrameSpan uses Terminal candle spacing within its zoom limits", async () => {
  const { defaultFrameSpan } = await loadModule(SRC);
  assert.equal(defaultFrameSpan(50), 12);
  assert.equal(defaultFrameSpan(220), 40);
  assert.equal(defaultFrameSpan(1355), 246);
  assert.equal(defaultFrameSpan(2400), 360);
});

test("defaultFrame: same span everywhere; long closed trades open at the close", async () => {
  const { defaultFrame } = await loadModule(SRC);
  assert.deepEqual(defaultFrame(500, 120), { start: 380, span: 120 }, "no trade: latest bars");
  assert.deepEqual(defaultFrame(50, 120), { start: 0, span: 50 }, "short series");
  // 40-bar trade fits 80% of 120: centered on it.
  assert.deepEqual(defaultFrame(500, 120, { entryIdx: 200, closeIdx: 239 }), { start: 160, span: 120 });
  // ADMR-like 230-bar trade: the frame ends at close + 10%, entry off-screen.
  const long = defaultFrame(600, 120, { entryIdx: 150, closeIdx: 379 });
  assert.deepEqual(long, { start: 271, span: 120 });
  assert.ok(long.start > 150 && long.start + long.span > 379);
  assert.deepEqual(defaultFrame(400, 120, { entryIdx: 100, closeIdx: 399 }), { start: 280, span: 120 }, "clamped to the data end");
});

test("resolveNextViewport: normalizes pan/zoom back to Auto (null) when returning to default", async () => {
  const { resolveNextViewport } = await loadModule(SRC);
  const base = {
    len: 360,
    minSpan: 12,
    maxVisible: 360,
    defaultViewport: { start: 220, span: 140 },
  };

  // Panning left leaves Auto mode.
  assert.deepEqual(
    resolveNextViewport({ ...base, start: 190, span: 140, wasAuto: true, source: "pan" }),
    { start: 190, span: 140, presetId: undefined },
  );

  // Panning back right to the latest default edge restores Auto (null).
  assert.equal(
    resolveNextViewport({ ...base, start: 220, span: 140, wasAuto: false, source: "pan" }),
    null,
  );
  assert.equal(
    resolveNextViewport({ ...base, start: 260, span: 140, wasAuto: false, source: "pan" }),
    null,
  );

  // Swiping right while already at the latest default edge keeps Auto active (null).
  assert.equal(
    resolveNextViewport({ ...base, start: 225, span: 140, wasAuto: true, source: "pan" }),
    null,
  );

  // Zooming back from a custom view snaps to Auto within +-1 bar rounding tolerance.
  assert.equal(
    resolveNextViewport({ ...base, start: 219, span: 141, wasAuto: false, source: "zoom" }),
    null,
  );

  // First 1-bar zoom away from Auto does not get swallowed by tolerance.
  assert.deepEqual(
    resolveNextViewport({ ...base, start: 221, span: 139, wasAuto: true, source: "zoom" }),
    { start: 221, span: 139, presetId: undefined },
  );

  // Explicit range preset keeps its selection even if clamped range equals default.
  assert.deepEqual(
    resolveNextViewport({
      ...base,
      start: 220,
      span: 140,
      presetId: "all",
      wasAuto: true,
      source: "preset",
    }),
    { start: 220, span: 140, presetId: "all" },
  );

  // Empty series stays Auto (null).
  assert.equal(
    resolveNextViewport({ ...base, len: 0, start: 0, span: 10, wasAuto: false, source: "pan" }),
    null,
  );
});

test("priceTicks: endpoints, length and ascending order", async () => {
  const { priceTicks } = await loadModule(SRC);
  const t = priceTicks(10, 20, 5);
  assert.equal(t.length, 5);
  assert.equal(t[0], 10);
  assert.equal(t[t.length - 1], 20);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1]);

  assert.deepEqual(priceTicks(0, 12, 4), [0, 4, 8, 12]); // custom count
  assert.deepEqual(priceTicks(5, 5), [5]); // degenerate
  assert.deepEqual(priceTicks(20, 10), [20]); // max < min
});

test("dateTickIndices: unique, in range, edge cases", async () => {
  const { dateTickIndices } = await loadModule(SRC);
  const idx = dateTickIndices(100, 7);
  assert.equal(idx.length, 7);
  assert.equal(idx[0], 0);
  assert.equal(idx[idx.length - 1], 99);
  assert.equal(new Set(idx).size, idx.length); // unique
  idx.forEach((i) => assert.ok(i >= 0 && i <= 99));

  assert.deepEqual(dateTickIndices(0), []); // empty
  assert.deepEqual(dateTickIndices(4, 7), [0, 1, 2, 3]); // length < count
});

test("chart dates follow local day boundaries and keep a label within a single day", async () => {
  const { chartDateTicks } = await loadModule(SRC);
  const candles = Array.from({ length: 52 }, (_, hour) => ({
    timestamp: new Date(2025, 11, 31, 22 + hour).getTime() / 1000,
  }));
  const ticks = (start, end, locale = "id") =>
    chartDateTicks(
      candles.slice(start, end),
      candles[start - 1]?.timestamp,
      5.5,
      locale,
    );
  assert.deepEqual(ticks(1, 52), [
    { index: 1, label: "01-01" },
    { index: 25, label: "02-01" },
    { index: 49, label: "03-01" },
  ]);
  assert.deepEqual(ticks(3, 52, "en"), [
    { index: 23, label: "01-02" },
    { index: 47, label: "01-03" },
  ]);
  assert.deepEqual(ticks(4, 16), [{ index: 0, label: "01-01" }]);
  assert.deepEqual(ticks(0, 0), []);
});

test("dense daily charts keep distinct dates, enough space and the newest label", async () => {
  const { chartDateTicks } = await loadModule(SRC);
  const candles = Array.from({ length: 360 }, (_, day) => ({
    timestamp: new Date(2026, 0, 1 + day).getTime() / 1000,
  }));
  const ticks = chartDateTicks(candles, undefined, 2, "id");
  assert.ok(ticks.length > 1);
  assert.equal(ticks.at(-1).index, candles.length - 1);
  for (let i = 1; i < ticks.length; i++) {
    assert.ok((ticks[i].index - ticks[i - 1].index) * 2 >= 80);
  }
  const newYears = [2025, 2026].map((year) => ({
    timestamp: new Date(year, 0, 1).getTime() / 1000,
  }));
  assert.deepEqual(chartDateTicks(newYears, undefined, 100, "id"), [
    { index: 1, label: "01-01" },
  ]);
});

test("the Terminal share card labels each simulated day once", async () => {
  const { buildTradeSetupModel } = await loadModule(SRC);
  const { buildShareCardSvg } = await loadModule(
    "/src/features/trading-plan/model/share-card.ts",
  );
  const candles = makeCandles(Array(72).fill(100)).map((candle, i) => ({
    ...candle,
    timestamp: new Date(2026, 0, 10, i).getTime() / 1000,
  }));
  const svg = buildShareCardSvg(
    buildTradeSetupModel(candles, longPlan, "long", 100),
    {
      candles,
      assetType: "crypto",
      currentPrice: 100,
      symbol: "TEST",
      strength: 80,
      locale: "id",
    },
    (key) => key,
  );
  const labels = [...svg.matchAll(/>(\d{2}-\d{2})<\/text>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["10-01", "11-01", "12-01"]);
});

test("mapMarkerToCandle: nearest index for in-range timestamps", async () => {
  const { mapMarkerToCandle } = await loadModule(SRC);
  // candles at t = 10, 20, 30, 40, 50
  const view = [10, 20, 30, 40, 50].map((timestamp) => ({ timestamp }));

  const mapped = mapMarkerToCandle(
    [
      { kind: "entry", timestamp: 22, price: 100 }, // nearest 20 → idx 1
      { kind: "close", timestamp: 38, price: 110, outcome: "profit" }, // nearest 40 → idx 3
    ],
    view,
  );
  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].candleIndex, 1);
  assert.equal(mapped[0].kind, "entry");
  assert.equal(mapped[1].candleIndex, 3);
  assert.equal(mapped[1].outcome, "profit");
});

test("mapMarkerToCandle: edge timestamps map to first/last", async () => {
  const { mapMarkerToCandle } = await loadModule(SRC);
  const view = [10, 20, 30].map((timestamp) => ({ timestamp }));
  const mapped = mapMarkerToCandle(
    [
      { kind: "entry", timestamp: 10, price: 1 },
      { kind: "close", timestamp: 30, price: 2 },
    ],
    view,
  );
  assert.equal(mapped[0].candleIndex, 0);
  assert.equal(mapped[1].candleIndex, 2);
});

test("mapMarkerToCandle: clamps out-of-range markers to the nearest edge", async () => {
  const { mapMarkerToCandle } = await loadModule(SRC);
  const view = [10, 20, 30].map((timestamp) => ({ timestamp }));
  const mapped = mapMarkerToCandle(
    [
      { kind: "entry", timestamp: 5, price: 1 }, // before first → start edge
      { kind: "close", timestamp: 35, price: 2 }, // after last → end edge
      { kind: "entry", timestamp: 20, price: 3 }, // in range → nearest
    ],
    view,
  );
  assert.equal(mapped.length, 3);

  assert.equal(mapped[0].candleIndex, 0);
  assert.equal(mapped[0].outOfRange, true);
  assert.equal(mapped[0].edge, "start");

  assert.equal(mapped[1].candleIndex, 2);
  assert.equal(mapped[1].outOfRange, true);
  assert.equal(mapped[1].edge, "end");

  assert.equal(mapped[2].candleIndex, 1);
  assert.ok(!mapped[2].outOfRange);
});

test("mapMarkerToCandle: empty view returns []", async () => {
  const { mapMarkerToCandle } = await loadModule(SRC);
  assert.deepEqual(
    mapMarkerToCandle([{ kind: "entry", timestamp: 1, price: 1 }], []),
    [],
  );
});
