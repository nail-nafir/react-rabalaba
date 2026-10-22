import type { AssetType, SignalDirection, SignalTier, TradingPlan } from "@/types/asset";
import type { MarketRegime } from "@/types/market";
import { computeSignal } from "./signals";
import type { Outlook } from "@/types/engine";
import { computeTradingPlan } from "./trading-plan";
import {
  buildSignalSeriesFromCandles,
  deriveCandleTrendState,
  deriveTrendAnchors,
  resampleCandles,
  intervalSeconds,
} from "@/core/market/candles";
import type { NormalizedYahooCandle } from "@/core/market/candles";
import { equityFlow, flowAtDecision, entryDiagnostics, sessionStartIndices, type ResearchFlow } from "./research";
import {
  TIMEFRAME_PRESETS,
  HIGHER_TIMEFRAME_FACTOR,
  type TimeframePresetKey,
} from "@/constants/timeframes";
import { SCALE_OUT_FRACTIONS, TRADE_COSTS } from "@/constants/signals";
import {
  ladderPrice,
  runnerStopRung,
  type ExitReason,
} from "@/core/trade/follow-trade-model";

/**
 * Exit model:
 * - "progressive" (default): full position; TP1 moves the stop to entry, each
 *   later TP moves it one target behind, the final target exits (pre-v7).
 * - "scaleOut": engine-v7 — SCALE_OUT_FRACTIONS fill at TP1/TP2/TP3 while the
 *   stop ratchets like "progressive".
 * - "runner": engine-v8 production — the first fraction fills at TP1, the rest
 *   rides the open-ended 1R ladder until its stop (`runnerStopRung`) exits.
 */
export type ExitMode = "progressive" | "scaleOut" | "runner";

export type BacktestExitReason = ExitReason | "end_of_data";

const SCALE_OUT_LEGS = SCALE_OUT_FRACTIONS.map((fraction, tpIndex) => ({
  tpIndex,
  fraction,
}));

export interface BacktestTrade {
  direction: Exclude<SignalDirection, "neutral">;
  decisionIndex: number;
  decisionTimestamp: number;
  entryIndex: number;
  entryTimestamp: number;
  entryPrice: number;
  exitIndex: number;
  exitTimestamp: number;
  /** Blended average exit price across partial fills. */
  exitPrice: number;
  exitReason: BacktestExitReason;
  /** Realized reward-to-risk multiple before fees + slippage. */
  grossR: number;
  /** Realized reward-to-risk multiple, NET of fees + slippage. */
  r: number;
  regime: MarketRegime;
  /** Signal tier at entry — enables per-tier calibration. */
  tier: SignalTier;
  research?: ReturnType<typeof entryDiagnostics>;
}

export interface RegimeStat {
  trades: number;
  winRate: number;
  expectancy: number;
}

export interface BacktestMetrics {
  trades: number;
  winRate: number;
  /** Average R per trade (net of costs). */
  expectancy: number;
  /** Gross profit / gross loss (in R). Infinity when there are no losses. */
  profitFactor: number;
  /** Worst peak-to-trough decline of the equity curve, in R. */
  maxDrawdownR: number;
  perRegime: Record<MarketRegime, RegimeStat>;
  /** Per-tier stats — the basis for confidence calibration. */
  perTier: Record<SignalTier, RegimeStat>;
}

export interface SignalDecision {
  barIndex: number;
  timestamp: number;
  outlook: Outlook;
  previousSignal: SignalDirection;
  research?: {
    close: number;
    ema2001h?: number;
    ema2004h?: number;
    ema50Daily?: number;
    decisionClosedAt: number;
    windowStart: number;
    candleCount: number;
    flow: ResearchFlow | null;
  };
}

export interface BacktestEntryFilterArgs {
  outlook: Outlook;
  barIndex: number;
  timestamp: number;
  decision: SignalDecision;
  /** Only the executable open and the already-known plan, never future high/low. */
  plan: TradingPlan;
}

export interface BacktestOptions {
  assetType?: AssetType;
  timeframe?: TimeframePresetKey;
  exitMode?: ExitMode;
  /** Stress fees + slippage without changing production constants. */
  costMultiplier?: number;
  /** Bound signal inputs to the same rolling history available in production. */
  lookbackSeconds?: number;
  /** Yahoo equity 60d contains trading sessions, not 60 calendar days. */
  lookbackSessions?: number;
  /** Yahoo groups its range by exchange date; FX may start the prior UTC day. */
  sessionTimeZone?: string;
  /** Derive research-only 1H/4H/daily EMA fields from the same candle payload. */
  includeResearchFeatures?: boolean;
  researchFlow?: (decisionClosedAt: number) => ResearchFlow | null;
  volumeReplacement?: 0.5 | 1;
  /** v5 default: a closed direction cannot re-enter before neutral/opposite. */
  signalEpisodes?: boolean;
  entryFilter?: (args: BacktestEntryFilterArgs) => boolean;
}

interface TradeLeg {
  price: number;
  fraction: number;
}

interface OpenTrade {
  direction: Exclude<SignalDirection, "neutral">;
  decisionIndex: number;
  decisionTimestamp: number;
  entryIndex: number;
  entryTimestamp: number;
  entryPrice: number;
  /** Current full-position stop. */
  stop: number;
  legs: TradeLeg[];
  /** TP milestone reached; in "runner" mode it keeps counting past TP3. */
  nextLeg: number;
  /** Targets the runner ladder extends (same helper as the journal). */
  ladder: number[];
  /** Initial risk magnitude (> 0). */
  risk: number;
  regime: MarketRegime;
  tier: SignalTier;
  /** Open fraction of the position (1 → 0). */
  remaining: number;
  /** Net R accumulated from partial exits so far. */
  realizedR: number;
  /** Gross R accumulated from partial exits so far. */
  grossRealizedR: number;
  /** Σ fraction × fill price, for reporting a blended exit price. */
  weightedExit: number;
  /** fee + slippage per side, as a fraction of price. */
  costRate: number;
  research?: ReturnType<typeof entryDiagnostics>;
}

const EMPTY_REGIME_STAT: RegimeStat = { trades: 0, winRate: 0, expectancy: 0 };

function emptyMetrics(): BacktestMetrics {
  return {
    trades: 0,
    winRate: 0,
    expectancy: 0,
    profitFactor: 0,
    maxDrawdownR: 0,
    perRegime: {
      trending: { ...EMPTY_REGIME_STAT },
      ranging: { ...EMPTY_REGIME_STAT },
      high_volatility: { ...EMPTY_REGIME_STAT },
      low_volatility: { ...EMPTY_REGIME_STAT },
    },
    perTier: {
      A: { ...EMPTY_REGIME_STAT },
      B: { ...EMPTY_REGIME_STAT },
      C: { ...EMPTY_REGIME_STAT },
    },
  };
}

function costRateFor(assetType?: AssetType): number {
  return TRADE_COSTS[assetType ?? "us-stock"];
}

/** Net R contributed by exiting `fraction` of the position at `exitPrice`,
 *  including entry + exit costs on that fraction's notional. */
function partialR(
  trade: OpenTrade,
  exitPrice: number,
  fraction: number,
): number {
  if (trade.risk <= 0 || fraction <= 0) return 0;
  const move =
    trade.direction === "long"
      ? exitPrice - trade.entryPrice
      : trade.entryPrice - exitPrice;
  const grossR = (move / trade.risk) * fraction;
  const costPrice = (trade.entryPrice + exitPrice) * trade.costRate * fraction;
  return grossR - costPrice / trade.risk;
}

function closeRemaining(trade: OpenTrade, exitPrice: number): void {
  const move =
    trade.direction === "long"
      ? exitPrice - trade.entryPrice
      : trade.entryPrice - exitPrice;
  trade.grossRealizedR += (move / trade.risk) * trade.remaining;
  trade.realizedR += partialR(trade, exitPrice, trade.remaining);
  trade.weightedExit += exitPrice * trade.remaining;
  trade.remaining = 0;
}

/** Bank `fraction` of the position at `price` (a TP fill). */
function bankLeg(trade: OpenTrade, price: number, fraction: number): void {
  const move =
    trade.direction === "long"
      ? price - trade.entryPrice
      : trade.entryPrice - price;
  trade.grossRealizedR += (move / trade.risk) * fraction;
  trade.realizedR += partialR(trade, price, fraction);
  trade.weightedExit += price * fraction;
  trade.remaining -= fraction;
}

/**
 * Advance an open position against one bar. Stop is checked before targets
 * (worst-case intrabar). Returns the exit reason when the position fully closes.
 */
function stepBar(
  trade: OpenTrade,
  bar: NormalizedYahooCandle,
  exitMode: ExitMode,
): Exclude<ExitReason, "reversal"> | null {
  const long = trade.direction === "long";
  const reached = (price: number) =>
    long ? bar.high >= price : bar.low <= price;
  const gapThroughStop = long ? bar.open <= trade.stop : bar.open >= trade.stop;
  if (gapThroughStop || (long ? bar.low <= trade.stop : bar.high >= trade.stop)) {
    closeRemaining(trade, gapThroughStop ? bar.open : trade.stop);
    if (trade.nextLeg === 0) return "initial_stop";
    return trade.stop === trade.entryPrice
      ? "breakeven_stop"
      : "progressive_stop";
  }

  const previousLeg = trade.nextLeg;
  if (exitMode === "runner") {
    while (reached(ladderPrice(trade.ladder, trade.nextLeg + 1))) {
      trade.nextLeg += 1;
      if (trade.nextLeg === 1) {
        bankLeg(trade, trade.legs[0].price, SCALE_OUT_FRACTIONS[0]);
      }
    }
    if (trade.nextLeg > previousLeg) {
      const rung = runnerStopRung(trade.nextLeg);
      trade.stop =
        rung === 0 ? trade.entryPrice : ladderPrice(trade.ladder, rung);
    }
  } else if (exitMode === "progressive") {
    while (trade.nextLeg < trade.legs.length) {
      const target = trade.legs[trade.nextLeg].price;
      if (!reached(target)) break;
      trade.nextLeg += 1;
      if (trade.nextLeg === trade.legs.length) {
        closeRemaining(trade, target);
        return "final_take_profit";
      }
      trade.stop =
        trade.nextLeg === 1
          ? trade.entryPrice
          : trade.legs[trade.nextLeg - 2].price;
    }
  } else {
    while (trade.nextLeg < trade.legs.length) {
      const leg = trade.legs[trade.nextLeg];
      if (!reached(leg.price)) break;
      bankLeg(trade, leg.price, Math.min(leg.fraction, trade.remaining));
      // Ratchet like production: TP1 → entry, TP2 → TP1.
      trade.stop =
        trade.nextLeg === 0
          ? trade.entryPrice
          : trade.legs[trade.nextLeg - 1].price;
      trade.nextLeg += 1;
      if (trade.remaining <= 1e-9) {
        trade.remaining = 0;
        return "final_take_profit";
      }
    }
  }

  // A stop raised inside this bar applies from the next bar, unless the
  // finished bar already closed through it (same rule as the journal).
  if (
    trade.nextLeg > previousLeg &&
    (long ? bar.close <= trade.stop : bar.close >= trade.stop)
  ) {
    closeRemaining(trade, trade.stop);
    return trade.stop === trade.entryPrice
      ? "breakeven_stop"
      : "progressive_stop";
  }
  return null;
}

function finalize(
  trade: OpenTrade,
  exitReason: BacktestTrade["exitReason"],
  exitIndex: number,
  exitTimestamp: number,
): BacktestTrade {
  return {
    direction: trade.direction,
    decisionIndex: trade.decisionIndex,
    decisionTimestamp: trade.decisionTimestamp,
    entryIndex: trade.entryIndex,
    entryTimestamp: trade.entryTimestamp,
    entryPrice: trade.entryPrice,
    exitIndex,
    exitTimestamp,
    exitPrice: trade.weightedExit, // already fraction-weighted; sums to full size
    exitReason,
    grossR: trade.grossRealizedR,
    r: trade.realizedR,
    regime: trade.regime,
    tier: trade.tier,
    ...(trade.research ? { research: trade.research } : {}),
  };
}

/**
 * Build each signal decision once with no lookahead. Research replays can then
 * compare gates/exits without recomputing or subtly changing the signal path.
 */
export function buildDecisionSeries(
  candles: NormalizedYahooCandle[],
  options: Pick<
    BacktestOptions,
    | "assetType"
    | "timeframe"
    | "lookbackSeconds"
    | "lookbackSessions"
    | "sessionTimeZone"
    | "includeResearchFeatures"
    | "researchFlow"
    | "volumeReplacement"
  > = {},
): SignalDecision[] {
  const {
    assetType,
    timeframe = "swing",
    lookbackSeconds,
    lookbackSessions,
    sessionTimeZone = "UTC",
    includeResearchFeatures = false,
    researchFlow,
    volumeReplacement,
  } = options;
  const warmup = TIMEFRAME_PRESETS[timeframe].signalProfile.minCandles;
  if (lookbackSessions != null && (!Number.isInteger(lookbackSessions) || lookbackSessions < 1 || lookbackSeconds != null)) {
    throw new Error("Choose one positive history window: sessions or seconds");
  }
  const sessionStarts = lookbackSessions == null ? [] : sessionStartIndices(candles, sessionTimeZone);
  let sessionIndex = 0;
  let windowStart = 0;
  let previousSignal: SignalDirection = "neutral";
  const decisions: SignalDecision[] = [];

  for (let i = warmup; i < candles.length - 1; i++) {
    if (lookbackSessions != null) {
      while (sessionIndex + 1 < sessionStarts.length && sessionStarts[sessionIndex + 1] <= i) sessionIndex++;
      windowStart = sessionStarts[Math.max(0, sessionIndex - lookbackSessions + 1)];
    }
    if (lookbackSeconds != null) {
      const cutoff = candles[i].timestamp - lookbackSeconds;
      while (
        windowStart < i &&
        candles[windowStart].timestamp < cutoff
      ) {
        windowStart += 1;
      }
    }
    const decisionCandles = candles.slice(windowStart, i + 1);
    if (decisionCandles.length < warmup) continue;
    const series = buildSignalSeriesFromCandles(decisionCandles);
    const higherTimeframe = deriveCandleTrendState(
      resampleCandles(decisionCandles, HIGHER_TIMEFRAME_FACTOR[timeframe], {
        includeTrailingPartial: false,
      }),
    );
    const anchors = deriveTrendAnchors(decisionCandles, HIGHER_TIMEFRAME_FACTOR[timeframe]);
    const decisionClosedAt = candles[i].timestamp + (intervalSeconds(TIMEFRAME_PRESETS[timeframe].interval) ?? 3600);
    const flow = includeResearchFeatures || volumeReplacement != null
      ? flowAtDecision(researchFlow ? researchFlow(decisionClosedAt) : equityFlow(decisionCandles, assetType), decisionClosedAt)
      : null;
    const outlook = computeSignal({
      ...series,
      assetType,
      timeframe,
      higherTimeframeTrend: higherTimeframe.trend,
      higherTimeframeReady: higherTimeframe.ready,
      ...anchors,
    }, flow && volumeReplacement != null ? { volumeScore: flow.score, volumeReplacement } : undefined);
    const decision: SignalDecision = {
      barIndex: i,
      timestamp: candles[i].timestamp,
      outlook,
      previousSignal,
    };
    if (includeResearchFeatures) {
      decision.research = {
        close: candles[i].close,
        ema2001h:
          decisionCandles.length >= 200
            ? outlook.indicators.ema200
            : undefined,
        ema2004h: anchors.higherTimeframeEma200,
        ema50Daily: anchors.dailyEma50,
        decisionClosedAt,
        windowStart: decisionCandles[0].timestamp,
        candleCount: decisionCandles.length,
        flow,
      };
    }
    decisions.push(decision);
    previousSignal = outlook.signal;
  }

  return decisions;
}

/** Replay production lifecycle against a precomputed decision series. */
export function replayDecisionSeries(
  candles: NormalizedYahooCandle[],
  decisions: SignalDecision[],
  options: Pick<
    BacktestOptions,
    | "assetType"
    | "exitMode"
    | "costMultiplier"
    | "entryFilter"
    | "signalEpisodes"
  > = {},
): { metrics: BacktestMetrics; trades: BacktestTrade[] } {
  const {
    assetType,
    exitMode = "progressive",
    costMultiplier = 1,
    entryFilter,
    signalEpisodes = true,
  } = options;
  const costRate = costRateFor(assetType) * Math.max(0, costMultiplier);

  const trades: BacktestTrade[] = [];
  let open: OpenTrade | null = null;
  let blockedSignal: Exclude<SignalDirection, "neutral"> | null = null;

  for (const decision of decisions) {
    const { barIndex: i, outlook } = decision;
    const nextBar = candles[i + 1];
    if (!nextBar) continue;
    const nextIndex = i + 1;
    if (signalEpisodes && outlook.signal === "neutral") blockedSignal = null;

    // The new decision is known before the next open, so a reversal exits at
    // that open before any high/low from the new bar can affect the old trade.
    if (
      open &&
      outlook.signal !== "neutral" &&
      outlook.signal !== open.direction
    ) {
      closeRemaining(open, nextBar.open);
      trades.push(
        finalize(open, "reversal", nextIndex, nextBar.timestamp),
      );
      if (signalEpisodes) blockedSignal = open.direction;
      open = null;
    }

    // Enter while flat at the next open. A reversal can therefore flip at the
    // same executable price; an intrabar exit cannot retroactively re-enter.
    if (
      !open &&
      outlook.signal !== "neutral" &&
      (!signalEpisodes || blockedSignal !== outlook.signal)
    ) {
      const plan = computeTradingPlan(
        outlook,
        nextBar.open,
        assetType ?? "us-stock",
      );
      if (plan && (!entryFilter || entryFilter({ outlook, barIndex: i, timestamp: candles[i].timestamp, decision, plan }))) {
        const risk = Math.abs(nextBar.open - plan.stopLoss);
        if (risk <= 0) continue;
        const tps = [
          plan.takeProfit1,
          plan.takeProfit2,
          plan.takeProfit3,
        ].filter(
          (v): v is number => typeof v === "number" && Number.isFinite(v),
        );
        if (tps.length === 0) continue;
        const legPlan: { tpIndex: number; fraction: number }[] =
          exitMode === "scaleOut"
            ? tps.length === 1
              ? [{ tpIndex: 0, fraction: 1 }]
              : tps.length === 2
                ? [
                    { tpIndex: 0, fraction: 0.5 },
                    { tpIndex: 1, fraction: 0.5 },
                  ]
                : SCALE_OUT_LEGS
            : tps.map((_: number, tpIndex: number) => ({
                tpIndex,
                fraction: 1,
              }));
        open = {
          direction: outlook.signal,
          decisionIndex: i,
          decisionTimestamp: candles[i].timestamp,
          entryIndex: nextIndex,
          entryTimestamp: nextBar.timestamp,
          entryPrice: nextBar.open,
          stop: plan.stopLoss,
          legs: legPlan.map((l: { tpIndex: number; fraction: number }) => ({
            price: tps[l.tpIndex],
            fraction: l.fraction,
          })),
          nextLeg: 0,
          ladder: tps,
          risk,
          regime: outlook.regime,
          tier: outlook.tier,
          remaining: 1,
          realizedR: 0,
          grossRealizedR: 0,
          weightedExit: 0,
          costRate,
          ...(decision.research ? { research: entryDiagnostics(outlook, plan) } : {}),
        };
      }
    }

    if (open) {
      const reason = stepBar(open, nextBar, exitMode);
      if (reason) {
        const closedDirection: Exclude<SignalDirection, "neutral"> =
          open.direction;
        trades.push(finalize(open, reason, nextIndex, nextBar.timestamp));
        open = null;
        if (signalEpisodes) {
          blockedSignal =
            outlook.signal === "neutral" ? null : closedDirection;
        }
      }
    }
  }

  // Close any position still open at the final close.
  if (open && candles.length > 0) {
    const finalIndex = candles.length - 1;
    closeRemaining(open, candles[finalIndex].close);
    trades.push(
      finalize(open, "end_of_data", finalIndex, candles[finalIndex].timestamp),
    );
  }

  return { metrics: summarize(trades), trades };
}

/** Convenience API used by the app; research runners build once and replay. */
export function runBacktest(
  candles: NormalizedYahooCandle[],
  options: BacktestOptions = {},
): { metrics: BacktestMetrics; trades: BacktestTrade[] } {
  const decisions = buildDecisionSeries(candles, options);
  return replayDecisionSeries(candles, decisions, options);
}

function statFrom(rs: number[]): RegimeStat {
  if (rs.length === 0) return { ...EMPTY_REGIME_STAT };
  const wins = rs.filter((r) => r > 0).length;
  return {
    trades: rs.length,
    winRate: wins / rs.length,
    expectancy: rs.reduce((s, r) => s + r, 0) / rs.length,
  };
}

function summarize(trades: BacktestTrade[]): BacktestMetrics {
  if (trades.length === 0) return emptyMetrics();

  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let equity = 0;
  let peak = 0;
  let maxDrawdownR = 0;

  const metrics = emptyMetrics();
  const regimeR: Record<MarketRegime, number[]> = {
    trending: [],
    ranging: [],
    high_volatility: [],
    low_volatility: [],
  };
  const tierR: Record<SignalTier, number[]> = { A: [], B: [], C: [] };

  for (const t of trades) {
    if (t.r > 0) {
      wins += 1;
      grossProfit += t.r;
    } else {
      grossLoss += Math.abs(t.r);
    }
    equity += t.r;
    peak = Math.max(peak, equity);
    maxDrawdownR = Math.max(maxDrawdownR, peak - equity);
    regimeR[t.regime].push(t.r);
    tierR[t.tier].push(t.r);
  }

  (Object.keys(regimeR) as MarketRegime[]).forEach((regime) => {
    metrics.perRegime[regime] = statFrom(regimeR[regime]);
  });
  (Object.keys(tierR) as SignalTier[]).forEach((tier) => {
    metrics.perTier[tier] = statFrom(tierR[tier]);
  });

  metrics.trades = trades.length;
  metrics.winRate = wins / trades.length;
  metrics.expectancy = trades.reduce((s, t) => s + t.r, 0) / trades.length;
  metrics.profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
  metrics.maxDrawdownR = maxDrawdownR;
  return metrics;
}
