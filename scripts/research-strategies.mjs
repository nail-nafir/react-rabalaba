/**
 * Engine arena strategies, pre-registered 2026-10-24 before any replay
 * (docs/03-testing/07-engine-arena-2026-10.md). Each one maps the engine-v8
 * decision series (plus its candles) to its own decisions and replay options,
 * so production code never carries a research switch. Parameters are fixed
 * here, not tuned on results. Engine helpers are injected as `deps`.
 */
export const ARENA = { tideRunAtr: 2, runBars: 24, pullbackAdx: 30, pullbackLookback: 5, breakoutBars: 55 };

/** Class benchmark for the C1 tide; commodity and forex use their own series. */
export const BENCHMARKS = { crypto: "BTC-USD", "id-stock": "^JKSE", "us-stock": "^GSPC" };

/** BEI short-selling list effective 2026-10-01 (Kep-00135/BEI/09-2026). */
export const BEI_SHORTABLE = new Set(["ASII.JK", "BBCA.JK", "BRPT.JK", "BUMI.JK", "INDF.JK"]);

const withSignal = (decision, signal) =>
  signal === decision.outlook.signal ? decision : { ...decision, outlook: { ...decision.outlook, signal } };

const againstAnchors = (signal, close, anchors) =>
  anchors.some((anchor) => anchor != null && anchor > 0 && (signal === "long" ? close < anchor : close > anchor));

const dayOf = (decision) => Math.floor(decision.research.decisionClosedAt / 86400);

/** engine-v7 rebuilt from v8 decisions: undo only the v8 history and cost holds. */
export function v7Decision(decision) {
  const { outlook, research } = decision;
  const reason = outlook.suppressedReason;
  if (outlook.signal !== "neutral" || (reason !== "cost" && reason !== "history") || !outlook.directionScore) return decision;
  const signal = outlook.directionScore > 0 ? "long" : "short";
  // A history hold fires before the trend gate, so apply v7's gate with the anchors it had.
  if (reason === "history" && againstAnchors(signal, research.close, [research.ema2001h, research.ema2004h])) return decision;
  return withSignal(decision, signal);
}

/** The v8 holds every challenger must also pass: data, chop, history, trend and cost. */
export function passesV8Holds(decision, signal, assetType, { computeTradingPlan, TRADE_COSTS, MAX_COST_TO_RISK }) {
  const { outlook, research } = decision;
  if (signal === "neutral" || !outlook.dataQuality.ready || outlook.regime === "low_volatility" || research.ema50Daily == null) return false;
  if (againstAnchors(signal, research.close, [research.ema2001h, research.ema2004h, research.ema50Daily])) return false;
  const plan = computeTradingPlan({ signal, indicators: outlook.indicators }, research.close, assetType);
  const risk = plan ? Math.abs(plan.entry - plan.stopLoss) : 0;
  return risk > 0 && (2 * TRADE_COSTS[assetType] * research.close) / risk <= MAX_COST_TO_RISK;
}

/** Daily tide per UTC day from completed days of the same 60-session window production sees. */
export function tideByDay(candles, timeZone, { sessionStartIndices, resampleCandlesToDaily, calculateEMA }) {
  const tides = new Map();
  if (!candles.length) return tides;
  const starts = sessionStartIndices(candles, timeZone);
  let end = 0, session = -1;
  const last = Math.floor(candles.at(-1).timestamp / 86400) + 1;
  for (let day = Math.floor(candles[0].timestamp / 86400); day <= last; day++) {
    while (end < candles.length && candles[end].timestamp < day * 86400) end++;
    while (session + 1 < starts.length && starts[session + 1] < end) session++;
    if (session < 0) continue;
    const closes = resampleCandlesToDaily(candles.slice(starts[Math.max(0, session - 59)], end)).map((c) => c.close);
    if (closes.length < 50) continue;
    const ema20 = calculateEMA(closes, 20), ema50 = calculateEMA(closes, 50), close = closes.at(-1);
    tides.set(day, { up: close > ema50 && ema20 > ema50, down: close < ema50 && ema20 < ema50 });
  }
  return tides;
}

/** Move over the prior `bars` candles in trade direction, in ATR units (null when unknown). */
export function runAtr(candles, index, direction, atr, bars = ARENA.runBars) {
  const back = candles[index - bars];
  return back && atr > 0 ? (direction * (candles[index].close - back.close)) / atr : null;
}

export function tideOf(tides, decision, direction) {
  const tide = tides?.get(dayOf(decision));
  return !tide ? "unknown" : (direction > 0 ? tide.up : tide.down) ? "with" : "against";
}

/** C1: against the class tide, wait while the 24-bar run is ≥ 2 ATR (Daniel & Moskowitz 2016). */
export function tideFilter({ candles, tides }) {
  return ({ decision, outlook }) => {
    const direction = outlook.signal === "long" ? 1 : -1;
    if (tideOf(tides, decision, direction) !== "against") return true;
    return !(runAtr(candles, decision.barIndex, direction, outlook.indicators.atr) >= ARENA.tideRunAtr);
  };
}

/** C2: ADX ≥ 30 trend, a pullback touching EMA20 within 5 bars, then a close beyond that bar (Raschke & Connors 1995). */
export function pullbackDecisions({ candles, decisions, assetType, deps }) {
  const byBar = new Map(decisions.map((d) => [d.barIndex, d]));
  return decisions.map((decision) => {
    const { adx, plusDI, minusDI } = decision.outlook.indicators;
    let signal = "neutral";
    if (adx >= ARENA.pullbackAdx && plusDI !== minusDI) {
      const long = plusDI > minusDI;
      const close = candles[decision.barIndex].close;
      for (let j = decision.barIndex - 1; j >= decision.barIndex - ARENA.pullbackLookback; j--) {
        const touch = byBar.get(j);
        if (!touch) break;
        const bar = candles[j], ema20 = touch.outlook.indicators.ema20;
        if (!(long ? bar.low <= ema20 : bar.high >= ema20)) continue;
        if (long ? close > bar.high : close < bar.low) signal = long ? "long" : "short";
        break;
      }
    }
    return withSignal(decision, passesV8Holds(decision, signal, assetType, deps) ? signal : "neutral");
  });
}

/** C3: 55-bar Donchian breakout with the asset's own daily tide (Faith 2007; Clenow 2013). */
export function breakoutDecisions({ candles, decisions, assetType, ownTides, deps }) {
  return decisions.map((decision) => {
    const i = decision.barIndex;
    let signal = "neutral";
    if (i >= ARENA.breakoutBars) {
      let high = -Infinity, low = Infinity;
      for (let k = i - ARENA.breakoutBars; k < i; k++) {
        high = Math.max(high, candles[k].high);
        low = Math.min(low, candles[k].low);
      }
      const tide = ownTides.get(dayOf(decision));
      if (candles[i].close > high && tide?.up) signal = "long";
      else if (candles[i].close < low && tide?.down) signal = "short";
    }
    return withSignal(decision, passesV8Holds(decision, signal, assetType, deps) ? signal : "neutral");
  });
}

/** name → (context) => { decisions?, ...replay options }. `v7` is a reference, never selectable. */
export const STRATEGIES = {
  v7: ({ decisions }) => ({ decisions: decisions.map(v7Decision), exitMode: "scaleOut" }),
  "c1-tide": (context) => ({ entryFilter: tideFilter(context) }),
  "c2-pullback": (context) => ({ decisions: pullbackDecisions(context) }),
  "c3-breakout": (context) => ({ decisions: breakoutDecisions(context) }),
};
export const CANDIDATES = ["c1-tide", "c2-pullback", "c3-breakout"];
