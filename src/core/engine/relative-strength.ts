/**
 * Relative strength vs the asset's OWN benchmark (id-stock → IHSG, us-stock →
 * S&P 500, crypto → BTC). computeWindowReturns is the asset-agnostic returns
 * helper (shared with the context hooks); deriveRelativeStrength turns an
 * asset's returns + its benchmark's returns into display-only excess
 * performance + a label. All functions pure.
 */
import type { RelativeStrength } from "@/types/asset";
import type { RelativeStrengthLabel } from "@/constants/taxonomy/indicator";
import { RELATIVE_STRENGTH } from "@/constants/signals";

/** Window lengths in TRADING days — universal across exchanges (a trading
 *  week ≈ 5 sessions, a month ≈ 21), not IDX-specific. */
const TRADING_DAYS_1W = 5;
const TRADING_DAYS_1M = 21;

export interface WindowReturns {
  /** Percent return over the last ~1 trading week (5 sessions). */
  r1w?: number;
  /** Percent return over the last ~1 trading month (21 sessions). */
  r1m?: number;
}

/**
 * Percent returns over fixed trading-day windows from a DAILY close series.
 * A window is undefined when history is too short for it (needs N+1 closes),
 * so callers degrade gracefully instead of comparing different horizons.
 */
export function computeWindowReturns(dailyCloses: number[]): WindowReturns {
  return {
    r1w: windowReturn(dailyCloses, TRADING_DAYS_1W),
    r1m: windowReturn(dailyCloses, TRADING_DAYS_1M),
  };
}

function windowReturn(closes: number[], days: number): number | undefined {
  if (closes.length < days + 1) return undefined;
  const last = closes[closes.length - 1];
  const base = closes[closes.length - 1 - days];
  if (!Number.isFinite(last) || !Number.isFinite(base) || base <= 0) {
    return undefined;
  }
  return ((last - base) / base) * 100;
}

/** Excess return over a window = asset return − benchmark return, or undefined
 *  when either side lacks the window. */
function excess(
  assetR?: number,
  benchR?: number,
): number | undefined {
  if (typeof assetR !== "number" || typeof benchR !== "number") return undefined;
  return assetR - benchR;
}

function labelFor(primaryExcess: number): RelativeStrengthLabel {
  const { INLINE_BAND_PCT } = RELATIVE_STRENGTH;
  if (primaryExcess > INLINE_BAND_PCT) return "outperform";
  if (primaryExcess < -INLINE_BAND_PCT) return "underperform";
  return "inline";
}

/**
 * Compare an asset's daily closes against its benchmark's window returns,
 * producing excess performance (1w & 1m) + a leadership label + the benchmark
 * name for display. Returns null when no overlapping window can be measured
 * (caller degrades gracefully). The 1-month excess is the primary read (more
 * stable), falling back to 1-week.
 */
export function deriveRelativeStrength(
  assetDailyCloses: number[],
  benchmarkReturns: WindowReturns,
  benchmark: string,
): RelativeStrength | null {
  const assetReturns = computeWindowReturns(assetDailyCloses);
  const r1w = excess(assetReturns.r1w, benchmarkReturns.r1w);
  const r1m = excess(assetReturns.r1m, benchmarkReturns.r1m);
  const primary = r1m ?? r1w;
  if (typeof primary !== "number") return null;
  return { r1w, r1m, label: labelFor(primary), benchmark };
}
