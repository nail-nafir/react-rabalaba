/**
 * Month-of-year statistics from daily closes: how often a calendar month
 * closed above the prior month's close, and its median return. Display-only
 * context with its sample size, never an engine input; a handful of years is
 * weak evidence and the UI says so.
 */
export interface Seasonality {
  /** UTC calendar month, 0 = January. */
  month: number;
  /** Completed years with both this month's and the prior month's close. */
  years: number;
  /** Years in which the month closed higher. */
  up: number;
  /** Median monthly return, percent. */
  medianPct: number;
  firstYear: number;
  lastYear: number;
}

/** Below this many years the statistic is noise, so none is returned. */
export const MIN_SEASONALITY_YEARS = 5;

/** Daily candles carry their session date in UTC, so the UTC month is the exchange month. */
export function deriveSeasonality(
  candles: { timestamp: number; close: number }[],
  month: number,
  currentYear: number,
): Seasonality | null {
  const monthClose = new Map<string, number>();
  for (const candle of candles) {
    if (!(candle.close > 0)) continue;
    const date = new Date(candle.timestamp * 1000);
    monthClose.set(`${date.getUTCFullYear()}-${date.getUTCMonth()}`, candle.close);
  }
  const rows: { year: number; pct: number }[] = [];
  for (const key of monthClose.keys()) {
    const [year, keyMonth] = key.split("-").map(Number);
    // The running year's month is still open, so it never counts.
    if (keyMonth !== month || year >= currentYear) continue;
    const previous = monthClose.get(month === 0 ? `${year - 1}-11` : `${year}-${month - 1}`);
    if (previous != null) rows.push({ year, pct: (monthClose.get(key)! / previous - 1) * 100 });
  }
  if (rows.length < MIN_SEASONALITY_YEARS) return null;
  const sorted = rows.map((row) => row.pct).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return {
    month,
    years: rows.length,
    up: rows.filter((row) => row.pct > 0).length,
    medianPct: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    firstYear: Math.min(...rows.map((row) => row.year)),
    lastYear: Math.max(...rows.map((row) => row.year)),
  };
}
