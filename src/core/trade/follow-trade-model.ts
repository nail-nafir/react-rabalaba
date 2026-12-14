import type { AssetType, UnifiedAsset } from "@/types/asset";
import { TRADEABLE_ASSET_TYPES } from "@/constants/taxonomy/asset";
import { SIGNAL_TIERS, type SignalTier } from "@/constants/taxonomy/tier";
import {
  FOLLOW_SIGNALS,
  LIFECYCLE_STATUSES,
  type FollowSignal,
  type FollowStatus,
  type LifecycleStatus,
  type ExitReason,
  type PnlFilter,
} from "@/constants/taxonomy/status";
import {
  ENGINE_REVISION,
  ENGINE_VERSION,
  RUNNER_TP1_FRACTION,
  SCALE_OUT_FRACTIONS,
} from "@/constants/signals";
import type { MarketRegime, TrendDirection } from "@/types/market";
import type { EvaluationCheckpoint } from "@/types/journal";

// Re-export the followed-trade status taxonomy so existing imports of these
// names from this module (UI + engine) keep resolving unchanged.
export {
  FOLLOW_SIGNALS,
  LIFECYCLE_STATUSES,
  type FollowSignal,
  type FollowStatus,
  type LifecycleStatus,
  type ExitReason,
};

export interface FollowedTrade {
  id: string;
  symbol: string;
  name: string;
  assetType: AssetType;
  signal: FollowSignal;
  timeframe: string;
  /** Fill price at the first executable candle open after the decision close. */
  entryPrice: number;
  stopLoss: number;
  /** [tp1, tp2, tp3?] — only finite levels from the plan. */
  takeProfits: number[];
  riskRewardRatio: number;
  strengthAtEntry: number;
  grade?: SignalTier;
  engineVersion?: string;
  decisionCandleOpenAt?: number;
  decisionCandleClosedAt?: number;
  regime?: MarketRegime;
  trendAtEntry?: TrendDirection;
  higherTimeframeTrend?: TrendDirection;
  directionScore?: number;
  followedAt: number;
  /** Monotonic milestone progress: 0 = none, 1..3 = highest TP touched. */
  highestTpReached: number;
  /** Where the last TP milestone was recorded; replays resume from it. */
  evaluationCheckpoint?: EvaluationCheckpoint;
  /** Hash of the engine source that opened the trade. */
  engineRevision?: string;
  status: FollowStatus;
  /** Exact terminal event. Undefined on open and pre-v4 historical rows. */
  exitReason?: ExitReason;
  /** Legacy audit flag retained for historical rows and DB compatibility. New
   *  v4 reversals also persist `exitReason: "reversal"`. */
  reversed?: boolean;
  closePrice?: number;
  closedAt?: number;
}

/** Entries are stamped at the execution bar open, or a few seconds after it
 *  when Yahoo's live point stood in for that bar. Replays start from the bar
 *  containing the entry; a mid-bar legacy entry still skips pre-entry wicks. */
export const ENTRY_BAR_TOLERANCE_MS = 5 * 60 * 1000;

type ScaleOutFields = Partial<
  Pick<FollowedTrade, "takeProfits" | "highestTpReached" | "engineVersion">
>;

function engineMajor(version?: string): number {
  return Number(/^engine-v(\d+)$/.exec(version ?? "")?.[1]) || 0;
}

/** engine-v8+ runner: TP1 banks the first scale-out fraction and the rest
 *  rides an open-ended ladder with no final target. */
export function isRunnerTrade(trade: Pick<FollowedTrade, "engineVersion">): boolean {
  return engineMajor(trade.engineVersion) >= 8;
}

/** Price of ladder rung `k` (1 = TP1). Past the stored targets the ladder keeps
 *  their own spacing (TP2 − TP1 = 1R), so no extra column is needed. NaN when
 *  the targets cannot define a step. */
export function ladderPrice(takeProfits: number[], k: number): number {
  const n = takeProfits.length;
  if (k <= n) return takeProfits[k - 1];
  const step = n >= 2 ? takeProfits[n - 1] - takeProfits[n - 2] : NaN;
  return Math.abs(step) > 0 ? takeProfits[n - 1] + step * (k - n) : NaN;
}

/** The runner stop trails two rungs behind the highest rung reached
 *  (0 = entry): entry through TP2, TP1 from TP3, TP2 from TP4, … */
export function runnerStopRung(milestone: number): number {
  return Math.max(0, milestone - 2);
}

/** Rung the active stop sits on once a TP was reached (0 = entry). */
export function activeStopRung(
  trade: Pick<FollowedTrade, "engineVersion">,
  milestone: number,
): number {
  return isRunnerTrade(trade)
    ? runnerStopRung(milestone)
    : Math.max(0, milestone - 1);
}

/** TP legs already banked: engine-v8+ rows bank the first fraction at TP1,
 *  engine-v7 rows scale out at TP1/TP2 (the last fraction is the remainder),
 *  older rows always exit the whole position. */
export function scaleOutLegs(trade: ScaleOutFields): number {
  const version = engineMajor(trade.engineVersion);
  const reached = trade.highestTpReached ?? 0;
  if (version >= 8) return Math.min(reached, 1);
  if (version < 7) return 0;
  return Math.max(
    0,
    Math.min(
      reached,
      (trade.takeProfits?.length ?? 0) - 1,
      SCALE_OUT_FRACTIONS.length - 1,
    ),
  );
}

/** Fractions banked at TP1, TP2, …: the runner banks only TP1, engine-v7 its
 *  three scale-out legs. */
export function scaleOutFractions(runner: boolean): readonly number[] {
  return runner ? [RUNNER_TP1_FRACTION] : SCALE_OUT_FRACTIONS;
}

/** Direction-aware floating/realized P&L. risk = |entry - initial stop|.
 *  engine-v7+ blends the banked TP legs with the remainder at `price`. Float
 *  noise below 1e-9 of entry snaps to 0 so breakeven stays breakeven. */
export function computePnl(
  trade: Pick<FollowedTrade, "signal" | "entryPrice" | "stopLoss"> &
    ScaleOutFields,
  price: number,
): { pct: number; r: number } {
  const { signal, entryPrice, stopLoss } = trade;
  const direction = signal === "long" ? 1 : -1;
  const risk = Math.abs(entryPrice - stopLoss);
  const legs = scaleOutLegs(trade);
  const fractions = scaleOutFractions(isRunnerTrade(trade));
  let move = 0;
  let remaining = 1;
  for (let i = 0; i < legs; i++) {
    move += fractions[i] * direction * (trade.takeProfits![i] - entryPrice);
    remaining -= fractions[i];
  }
  move += remaining * direction * (price - entryPrice);
  if (Math.abs(move) <= entryPrice * 1e-9) move = 0;
  return {
    pct: entryPrice > 0 ? (move / entryPrice) * 100 : 0,
    r: risk > 0 ? move / risk : 0,
  };
}

/** Number of ordered TP levels at or beyond `price`, mirrored for shorts. */
export function countTakeProfitsAtPrice(
  trade: Pick<FollowedTrade, "signal" | "takeProfits">,
  price: number | undefined,
  /** A runner passes its highest rung to keep counting past TP3. */
  max = trade.takeProfits.length,
): number {
  if (price == null || !Number.isFinite(price)) return 0;
  let reached = 0;
  while (reached < max) {
    const level = ladderPrice(trade.takeProfits, reached + 1);
    if (!(trade.signal === "long" ? price >= level : price <= level)) break;
    reached++;
  }
  return reached;
}

/** Resolve old rows into the explicit v4 outcome contract without rewriting
 *  closed history. New rows always carry `exitReason`; the rest is fallback. */
export function resolveExitReason(
  trade: Pick<
    FollowedTrade,
    | "status"
    | "exitReason"
    | "reversed"
    | "engineVersion"
    | "highestTpReached"
    | "takeProfits"
  >,
): ExitReason | undefined {
  if (trade.exitReason) return trade.exitReason;
  if (trade.reversed || trade.status === "reversed") return "reversal";
  if (trade.status === "sl") return "initial_stop";

  const tp = /^tp([123])$/.exec(trade.status);
  if (!tp) return undefined;
  if (
    trade.engineVersion === "engine-v3" &&
    Number(tp[1]) < trade.takeProfits.length
  ) {
    return "progressive_stop";
  }
  return "final_take_profit";
}

export type TradeOutcomeBucket = Exclude<PnlFilter, "all">;

/** Single bucketing rule shared by the journal table and outcome chart. */
export function tradeOutcomeBucket(
  trade: FollowedTrade,
): TradeOutcomeBucket {
  const reason = resolveExitReason(trade);
  const { r } = computePnl(trade, trade.closePrice ?? trade.entryPrice);
  if (r === 0) return "breakeven";
  if (reason === "final_take_profit") return "tp";
  if (reason === "breakeven_stop" || reason === "progressive_stop") {
    return r > 0 ? "tp" : "sl";
  }
  if (reason === "reversal") {
    return r > 0 ? "reversal_profit" : "reversal_loss";
  }
  return "sl";
}

export interface TradeWinrateSnapshot {
  wins: number;
  total: number;
}

const tradeResolvedAt = (trade: FollowedTrade) =>
  trade.closedAt ?? trade.followedAt;

const compareTradeTimeline = (a: FollowedTrade, b: FollowedTrade) => {
  const resolvedDiff = tradeResolvedAt(a) - tradeResolvedAt(b);
  if (resolvedDiff !== 0) return resolvedDiff;
  const openedDiff = a.followedAt - b.followedAt;
  if (openedDiff !== 0) return openedDiff;
  return a.id.localeCompare(b.id);
};

/**
 * Per-row journal win-rate snapshots. Closed rows include their own result;
 * open rows show only the closed track record that existed before entry.
 */
export function buildTradeWinrateSnapshots(
  trades: FollowedTrade[],
): Record<string, TradeWinrateSnapshot> {
  const snapshots: Record<string, TradeWinrateSnapshot> = {};
  const closedBySymbol = new Map<string, FollowedTrade[]>();

  for (const trade of trades) {
    if (trade.status === "open") continue;
    const list = closedBySymbol.get(trade.symbol);
    if (list) list.push(trade);
    else closedBySymbol.set(trade.symbol, [trade]);
  }

  const cumulativeBySymbol = new Map<
    string,
    (TradeWinrateSnapshot & { at: number })[]
  >();

  for (const [symbol, closedTrades] of closedBySymbol) {
    const ordered = [...closedTrades].sort(compareTradeTimeline);
    const cumulative: (TradeWinrateSnapshot & { at: number })[] = [];
    let wins = 0;
    let total = 0;

    for (const trade of ordered) {
      const { r } = computePnl(trade, trade.closePrice ?? trade.entryPrice);
      if (r > 0) {
        wins += 1;
        total += 1;
      } else if (r < 0) {
        total += 1;
      }
      const snapshot = { wins, total };
      snapshots[trade.id] = snapshot;
      cumulative.push({ ...snapshot, at: tradeResolvedAt(trade) });
    }

    cumulativeBySymbol.set(symbol, cumulative);
  }

  for (const trade of trades) {
    if (trade.status !== "open") continue;
    let snapshot: TradeWinrateSnapshot = { wins: 0, total: 0 };
    for (const point of cumulativeBySymbol.get(trade.symbol) ?? []) {
      if (point.at >= trade.followedAt) break;
      snapshot = { wins: point.wins, total: point.total };
    }
    snapshots[trade.id] = snapshot;
  }

  return snapshots;
}

export interface FollowEvaluation {
  status: FollowStatus;
  highestTpReached: number;
  exitReason?: ExitReason;
  closePrice?: number;
  closed: boolean;
  /** Timestamp of the candle containing the close (ms), rather than scan time.
   *  Undefined when closed off a live snapshot (caller falls back to Date.now). */
  closedAt?: number;
  /** Open trades evaluated off candles: the state to persist with a new
   *  milestone so the next run resumes from it. */
  checkpoint?: EvaluationCheckpoint;
}

function usableCheckpoint(cp?: EvaluationCheckpoint | null): EvaluationCheckpoint | undefined {
  return cp &&
    Number.isFinite(cp.candleAt) &&
    Number.isFinite(cp.high) &&
    Number.isFinite(cp.low) &&
    cp.high >= cp.low &&
    Number.isInteger(cp.milestone) &&
    cp.milestone >= 0
    ? cp
    : undefined;
}

/** Minimal candle for follow evaluation. `timestamp` in ms, ascending order. */
export interface FollowCandle {
  open?: number;
  high: number;
  low: number;
  close?: number;
  timestamp: number;
  /** False only for Yahoo's still-forming/live candle. */
  isClosed?: boolean;
}

/** Stop ladder: the initial stop until TP1, then the rung `activeStopRung`
 *  names (0 = entry), one rung behind for pre-v8 rows and two for the runner. */
export function activeStopFor(
  trade: Pick<
    FollowedTrade,
    "stopLoss" | "entryPrice" | "takeProfits" | "engineVersion"
  >,
  milestone: number,
): number {
  if (milestone <= 0) return trade.stopLoss;
  const rung = activeStopRung(trade, milestone);
  const price = rung > 0 ? ladderPrice(trade.takeProfits, rung) : NaN;
  return Number.isFinite(price) ? price : trade.entryPrice;
}

/** Ladder rungs at or beyond `price`, continuing past the stored targets. */
function ladderRungsAt(
  trade: Pick<FollowedTrade, "signal" | "takeProfits">,
  price: number,
): number {
  const hit = (level: number) =>
    trade.signal === "long" ? price >= level : price <= level;
  let rungs = 0;
  while (hit(ladderPrice(trade.takeProfits, rungs + 1))) rungs += 1;
  return rungs;
}

/**
 * Evaluate a trade against the candle history since it was followed (+ the live
 * price), REPLAYED IN ORDER so the outcome respects sequence:
 * - within each bar the stop is checked first — OHLC cannot prove intrabar
 *   ordering, so the engine takes the conservative outcome;
 * - TP1 moves the stop to entry; later rungs raise it per `activeStopFor`
 *   (one rung behind before engine-v8, two rungs behind for the runner);
 * - a newly raised stop normally starts on the next step; a finalized candle
 *   may close at that stop when its close confirms the retrace;
 * - the trade closes on the first active-stop or final-TP event; the engine-v8
 *   runner has no final TP and keeps climbing in 1R rungs past TP3;
 * - a gap through the active stop fills at its open rather than assuming a
 *   perfect fill;
 * - otherwise it stays open with the milestone the candles actually show.
 *
 * Why ordered: aggregate highs/lows can't tell whether the stop or a target came
 * first, which produces phantom outcomes. When candles are supplied they are
 * the authoritative ordered record since follow and `closedAt` identifies its
 * containing candle, so they must reach back to the entry bar (the cron fetches
 * the full history for positions older than its 60d window).
 */
export function evaluateFollow(
  trade: FollowedTrade,
  price: number,
  candles?: FollowCandle[],
): FollowEvaluation {
  const { signal, takeProfits } = trade;
  const runner = isRunnerTrade(trade);
  const finalIndex = takeProfits.length;
  const hasCandles = !!candles && candles.length > 0;
  const isLong = signal === "long";
  const stopReason = (stop: number): ExitReason =>
    stop === trade.entryPrice ? "breakeven_stop" : "progressive_stop";

  // A timestamped range is replayed from scratch so a persisted milestone does
  // not activate its raised stop before the TP was actually reached, unless a
  // checkpoint recorded where that milestone was reached: then the replay
  // resumes there and a TP already seen can no longer be lost.
  const cp = hasCandles ? usableCheckpoint(trade.evaluationCheckpoint) : undefined;
  let highestTpReached = hasCandles ? (cp?.milestone ?? 0) : trade.highestTpReached;

  // Steps in chronological order: each candle (favorable extreme for TP, adverse
  // for SL), then the latest live tick (no timestamp -> caller stamps "now").
  const steps: {
    tpProbe: number;
    slProbe: number;
    open?: number;
    close?: number;
    isClosed: boolean;
    at?: number;
    /** The checkpoint candle: only extremes beyond those already seen act. */
    resumed?: boolean;
  }[] = [];
  if (hasCandles) {
    for (const c of candles!) {
      if (cp && c.timestamp < cp.candleAt) continue;
      if (cp && c.timestamp === cp.candleAt) {
        const newHigh = c.high > cp.high;
        const newLow = c.low < cp.low;
        steps.push({
          tpProbe: isLong ? (newHigh ? c.high : -Infinity) : (newLow ? c.low : Infinity),
          slProbe: isLong ? (newLow ? c.low : Infinity) : (newHigh ? c.high : -Infinity),
          close: c.close,
          isClosed: c.isClosed !== false,
          at: c.timestamp,
          resumed: true,
        });
        continue;
      }
      steps.push({
        tpProbe: isLong ? c.high : c.low,
        slProbe: isLong ? c.low : c.high,
        open: c.open,
        close: c.close,
        isClosed: c.isClosed !== false,
        at: c.timestamp,
      });
    }
  }
  const lastClose = candles?.[candles.length - 1]?.close;
  // The cron passes the latest candle close as `price`; do not replay that same
  // observation as a fake next step after raising the stop inside the candle.
  if (!hasCandles || lastClose == null || lastClose !== price) {
    steps.push({ tpProbe: price, slProbe: price, isClosed: false });
  }

  for (const step of steps) {
    const activeStop = activeStopFor(trade, highestTpReached);
    const gapThroughStop =
      typeof step.open === "number" &&
      Number.isFinite(step.open) &&
      (isLong ? step.open <= activeStop : step.open >= activeStop);
    const stopHit =
      gapThroughStop ||
      (isLong ? step.slProbe <= activeStop : step.slProbe >= activeStop);
    // Stop first: an OHLC bar cannot tell whether its high or low happened
    // first, so same-bar TP+SL is treated as the safer stop outcome.
    if (stopHit) {
      return {
        status: "sl",
        highestTpReached,
        exitReason:
          highestTpReached === 0 ? "initial_stop" : stopReason(activeStop),
        closePrice: gapThroughStop ? step.open : activeStop,
        closed: true,
        closedAt: step.at,
      };
    }

    // Targets are evaluated only when the stop was not touched.
    const previousMilestone = highestTpReached;
    const reachedNow = runner
      ? ladderRungsAt(trade, step.tpProbe)
      : countTakeProfitsAtPrice(trade, step.tpProbe);
    if (reachedNow > highestTpReached) highestTpReached = reachedNow;
    if (!runner && finalIndex > 0 && highestTpReached >= finalIndex) {
      return {
        status: `tp${finalIndex}` as FollowStatus,
        highestTpReached: finalIndex,
        exitReason: "final_take_profit",
        closePrice: takeProfits[finalIndex - 1],
        closed: true,
        closedAt: step.at,
      };
    }

    if (
      highestTpReached > previousMilestone &&
      step.isClosed &&
      typeof step.close === "number" &&
      Number.isFinite(step.close)
    ) {
      const raisedStop = activeStopFor(trade, highestTpReached);
      const closeConfirmed = isLong
        ? step.close <= raisedStop
        : step.close >= raisedStop;
      if (closeConfirmed) {
        return {
          status: "sl",
          highestTpReached,
          exitReason: stopReason(raisedStop),
          closePrice: raisedStop,
          closed: true,
          closedAt: step.at,
        };
      }
    }

    // ponytail: a dip after the checkpoint that stays inside the range already
    // seen cannot be located from OHLC, so the finished candle's close decides.
    if (step.resumed && step.isClosed && typeof step.close === "number") {
      const stop = activeStopFor(trade, highestTpReached);
      if (highestTpReached > 0 && (isLong ? step.close <= stop : step.close >= stop)) {
        return {
          status: "sl",
          highestTpReached,
          exitReason: stopReason(stop),
          closePrice: stop,
          closed: true,
          closedAt: step.at,
        };
      }
    }
  }

  const milestone = Math.max(trade.highestTpReached, highestTpReached);
  const last = hasCandles ? candles![candles!.length - 1] : undefined;
  const sameCandle = cp != null && last != null && last.timestamp === cp.candleAt;
  return {
    status: "open",
    highestTpReached: milestone,
    closed: false,
    checkpoint:
      last == null
        ? undefined
        : cp && last.timestamp < cp.candleAt
          ? { ...cp, milestone }
          : {
              candleAt: last.timestamp,
              high: sameCandle ? Math.max(cp!.high, last.high) : last.high,
              low: sameCandle ? Math.min(cp!.low, last.low) : last.low,
              milestone,
            },
  };
}

/** Display-facing split of a followed trade: LIFECYCLE vs OUTCOME. */
export interface FollowProgress {
  /** Position state — open vs done. Always the server's source of truth. */
  lifecycle: LifecycleStatus;
  /** TP levels touched (0..tpTotal, past it for a runner); live-tracked for
   *  running trades. */
  tpReached: number;
  /** Highest ladder rung touched, unclamped: an engine-v8 runner keeps
   *  counting past the stored targets (TP4, TP5, …). */
  rungReached: number;
  /** TP levels secured at the close: reached by the close price, or banked
   *  as engine-v7 scale-out legs, whichever is higher. */
  tpSecured: number;
  tpTotal: number;
  /** engine-v8+ runner: no final TP, so labels read "TP n", not "TP n/total". */
  runner: boolean;
  /** Closed via a price stop (initial, entry, or progressive). */
  slHit: boolean;
  /** Authoritative v4 reason, or a legacy fallback derived from old fields. */
  exitReason?: ExitReason;
}

/**
 * Split a trade into the two independent things the UI shows: its LIFECYCLE
 * (open/closed) and its OUTCOME (TP milestone + SL). Lifecycle is the stored
 * status (server truth). The milestone is recomputed LIVE for running trades and
 * kept above the stored floor. The cron also persists that floor while a trade
 * remains open. `rawCandles` are Yahoo-normalized (timestamp in SECONDS); they're
 * filtered to since-follow and ms-stamped here, mirroring the cron's prep.
 */
export function deriveFollowProgress(
  trade: FollowedTrade,
  price: number,
  rawCandles?: {
    open?: number;
    high: number;
    low: number;
    close?: number;
    timestamp: number;
  }[],
): FollowProgress {
  const tpTotal = trade.takeProfits.length;
  const runner = isRunnerTrade(trade);
  if (trade.status !== "open") {
    const closedTp = /^tp([123])$/.exec(trade.status);
    const exitReason = resolveExitReason(trade);
    const fallbackSecured =
      exitReason === "final_take_profit"
        ? Number(closedTp?.[1] ?? trade.highestTpReached)
        : exitReason === "progressive_stop"
          ? Math.max(0, trade.highestTpReached - 1)
          : 0;
    const tpSecured = Math.max(
      typeof trade.closePrice === "number" && Number.isFinite(trade.closePrice)
        ? countTakeProfitsAtPrice(
            trade,
            trade.closePrice,
            runner ? trade.highestTpReached : undefined,
          )
        : fallbackSecured,
      scaleOutLegs(trade),
    );
    return {
      lifecycle: "closed",
      tpReached: trade.highestTpReached,
      rungReached: trade.highestTpReached,
      tpSecured,
      tpTotal,
      runner,
      slHit:
        exitReason === "initial_stop" ||
        exitReason === "breakeven_stop" ||
        exitReason === "progressive_stop",
      exitReason,
    };
  }
  const since = rawCandles
    ?.filter(
      (c) => c.timestamp * 1000 >= trade.followedAt - ENTRY_BAR_TOLERANCE_MS,
    )
    .map<FollowCandle>((c) => ({
      high: c.high,
      low: c.low,
      open: c.open,
      close: c.close,
      timestamp: c.timestamp * 1000,
    }));
  const live = evaluateFollow(trade, price, since);
  const rungReached = Math.max(trade.highestTpReached, live.highestTpReached);
  return {
    lifecycle: "open",
    tpReached: runner ? rungReached : Math.min(tpTotal, rungReached),
    rungReached,
    tpSecured: 0,
    tpTotal,
    runner,
    slHit: false,
    exitReason: undefined,
  };
}

/**
 * Apply a price snapshot to all open trades, partitioning into open/closed.
 * `candlesBySymbol` (optional) carries each symbol's candles since the trade was
 * followed so TP/SL touches by an intraday wick are caught — and the close is
 * stamped with the containing candle rather than scan time.
 */
export function applyPriceSync(
  openTrades: FollowedTrade[],
  prices: Record<string, number>,
  candlesBySymbol?: Record<string, FollowCandle[]>,
): {
  stillOpen: FollowedTrade[];
  justClosed: FollowedTrade[];
  progressed: FollowedTrade[];
} {
  const stillOpen: FollowedTrade[] = [];
  const justClosed: FollowedTrade[] = [];
  const progressed: FollowedTrade[] = [];
  for (const trade of openTrades) {
    const price = prices[trade.symbol];
    if (typeof price !== "number" || !Number.isFinite(price)) {
      stillOpen.push(trade);
      continue;
    }
    const ev = evaluateFollow(trade, price, candlesBySymbol?.[trade.symbol]);
    if (ev.closed) {
      justClosed.push({
        ...trade,
        status: ev.status,
        highestTpReached: ev.highestTpReached,
        exitReason: ev.exitReason,
        closePrice: ev.closePrice,
        closedAt: ev.closedAt ?? Date.now(),
      });
    } else if (ev.highestTpReached !== trade.highestTpReached) {
      const updated = {
        ...trade,
        highestTpReached: ev.highestTpReached,
        evaluationCheckpoint: ev.checkpoint ?? trade.evaluationCheckpoint,
      };
      stillOpen.push(updated);
      progressed.push(updated);
    } else {
      stillOpen.push(trade);
    }
  }
  return { stillOpen, justClosed, progressed };
}

/** Snapshot a followable asset into a FollowedTrade, or null if not followable. */
export function buildFollowedTrade(
  asset: UnifiedAsset,
  now = Date.now(),
): FollowedTrade | null {
  const { outlook, tradingPlan } = asset;
  if (!outlook || !tradingPlan) return null;
  if (outlook.signal !== "long" && outlook.signal !== "short") return null;
  if (
    typeof asset.executionCandleOpenAt !== "number" ||
    !Number.isFinite(asset.executionCandleOpenAt)
  ) {
    return null;
  }

  const takeProfits = [
    tradingPlan.takeProfit1,
    tradingPlan.takeProfit2,
    tradingPlan.takeProfit3,
  ].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  // Reject an impossible plan before it is journaled: stop, entry and targets
  // must step strictly in the trade's direction (stop < entry < TP1 < TP2...).
  const direction = outlook.signal === "long" ? 1 : -1;
  const levels = [tradingPlan.stopLoss, tradingPlan.entry, ...takeProfits];
  if (
    takeProfits.length < 2 ||
    !levels.every((v) => Number.isFinite(v) && v > 0) ||
    levels.some((v, i) => i > 0 && direction * (v - levels[i - 1]) <= 0)
  ) {
    return null;
  }

  return {
    id: `${asset.symbol}-${now}`,
    symbol: asset.symbol,
    name: asset.name,
    assetType: asset.assetType,
    signal: outlook.signal,
    timeframe: asset.timeframe,
    entryPrice: tradingPlan.entry,
    stopLoss: tradingPlan.stopLoss,
    takeProfits,
    riskRewardRatio: tradingPlan.riskRewardRatio,
    strengthAtEntry: outlook.strength,
    grade: outlook.tier,
    engineVersion: ENGINE_VERSION,
    engineRevision: ENGINE_REVISION ?? undefined,
    decisionCandleOpenAt: asset.decisionCandleOpenAt,
    decisionCandleClosedAt: asset.decisionCandleClosedAt,
    regime: outlook.regime,
    trendAtEntry: outlook.trend,
    higherTimeframeTrend: outlook.higherTimeframeReady
      ? outlook.higherTimeframeTrend
      : undefined,
    directionScore: outlook.directionScore,
    followedAt: asset.executionCandleOpenAt,
    highestTpReached: 0,
    status: "open",
  };
}

export interface TrackerStats {
  totalFollowed: number;
  open: number;
  closed: number;
  /** Win rate over closed trades, 0..100. */
  winRate: number;
  avgR: number;
  totalR: number;
  equitySeries: {
    index: number;
    date: number;
    r: number;
    cumR: number;
    symbol: string;
  }[];
  /** Realized R summed per calendar day (local), with running cumulative R. */
  dailySeries: { date: string; dayR: number; cumR: number }[];
  statusDistribution: { status: LifecycleStatus; count: number }[];
  perAsset: { symbol: string; r: number }[];
  /** Realized R summed per asset type (crypto / stock / forex …). */
  byAssetType: { assetType: string; r: number }[];
  longVsShort: { signal: FollowSignal; count: number; r: number }[];
  /** Closed-trade outcome tally. Breakeven is excluded from win rate. */
  winLoss: { wins: number; losses: number; breakevens: number };
  /** Avg R per signal grade (A/B/C) — validates the engine's tiering. */
  byGrade: { grade: SignalTier; count: number; avgR: number }[];
}

/** Aggregate closed-trade history (+ current open count) into dashboard stats. */
export function buildTrackerStats(
  history: FollowedTrade[],
  openCount = 0,
): TrackerStats {
  const closed = history.length;
  const ordered = [...history].sort(
    (a, b) => (a.closedAt ?? 0) - (b.closedAt ?? 0),
  );

  const dayKey = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const perAssetMap = new Map<string, number>();
  const assetTypeMap = new Map<string, number>();
  const dirMap = new Map<FollowSignal, { count: number; r: number }>();
  const gradeMap = new Map<SignalTier, { count: number; r: number }>();
  const dateToR = new Map<string, number>();
  const equitySeries: TrackerStats["equitySeries"] = [];
  let totalR = 0;
  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let cumR = 0;

  ordered.forEach((t, i) => {
    const { r } = computePnl(t, t.closePrice ?? t.entryPrice);
    totalR += r;
    cumR += r;
    if (r > 0) wins++;
    else if (r < 0) losses++;
    else breakevens++;
    equitySeries.push({
      index: i + 1,
      date: t.closedAt ?? t.followedAt,
      r,
      cumR,
      symbol: t.symbol,
    });
    perAssetMap.set(t.symbol, (perAssetMap.get(t.symbol) ?? 0) + r);
    assetTypeMap.set(t.assetType, (assetTypeMap.get(t.assetType) ?? 0) + r);
    const d = dirMap.get(t.signal) ?? { count: 0, r: 0 };
    dirMap.set(t.signal, { count: d.count + 1, r: d.r + r });
    if (t.grade) {
      const g = gradeMap.get(t.grade) ?? { count: 0, r: 0 };
      gradeMap.set(t.grade, { count: g.count + 1, r: g.r + r });
    }
    const day = dayKey(t.closedAt ?? t.followedAt);
    dateToR.set(day, (dateToR.get(day) ?? 0) + r);
  });

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();

  const daysInMonth: string[] = [];
  for (let d = 1; d <= lastDay; d++) {
    daysInMonth.push(
      `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    );
  }
  const minDayStr = daysInMonth[0];

  let initialCumR = 0;
  for (const [date, r] of dateToR.entries()) {
    if (date < minDayStr) {
      initialCumR += r;
    }
  }

  let dayCum = initialCumR;
  const dailySeries = daysInMonth.map((date) => {
    const dayR = dateToR.get(date) ?? 0;
    dayCum += dayR;
    return { date, dayR, cumR: dayCum };
  });

  return {
    totalFollowed: closed + openCount,
    open: openCount,
    closed,
    winRate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : 0,
    avgR: closed > 0 ? totalR / closed : 0,
    totalR,
    equitySeries,
    dailySeries,
    // Matches the table's Status column (open vs closed lifecycle). Uses the shared LIFECYCLE_STATUSES array.
    statusDistribution: LIFECYCLE_STATUSES.map((status) => ({
      status,
      count: status === "open" ? openCount : closed,
    })),
    perAsset: [...perAssetMap.entries()].map(([symbol, r]) => ({
      symbol,
      r,
    })),
    byAssetType: TRADEABLE_ASSET_TYPES.map((assetType) => ({
      assetType,
      r: assetTypeMap.get(assetType) ?? 0,
    })),
    // Fixed order (long → short) to match the signal filter dropdown. Uses the shared FOLLOW_SIGNALS array.
    longVsShort: FOLLOW_SIGNALS.map((signal) => {
      const v = dirMap.get(signal) ?? { count: 0, r: 0 };
      return { signal, count: v.count, r: v.r };
    }),
    winLoss: { wins, losses, breakevens },
    byGrade: SIGNAL_TIERS.filter((g) => gradeMap.has(g)).map((g) => {
      const v = gradeMap.get(g)!;
      return {
        grade: g,
        count: v.count,
        avgR: v.count > 0 ? v.r / v.count : 0,
      };
    }),
  };
}
