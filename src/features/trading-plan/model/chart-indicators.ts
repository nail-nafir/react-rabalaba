import {
  calculateATR,
  calculateDMI,
  calculateEMA,
  calculateEMASeries,
  calculateRSI,
} from "@/core/engine/indicators";
import {
  resampleCandles,
  resampleCandlesToDaily,
  type NormalizedYahooCandle,
} from "@/core/market/candles";

export type ChartTimeframe = "1h" | "4h" | "1d";

export interface ChartShareSnapshot {
  timeframe: ChartTimeframe;
  start: number;
  span: number;
}

export type LocalTrendState =
  | "strong_bullish"
  | "bullish"
  | "neutral"
  | "bearish"
  | "strong_bearish";

export interface RibbonFlip {
  index: number;
  timestamp: number;
  side: "bull" | "bear";
  /** Candle anchor price (low for bull, high for bear). */
  price: number;
  close: number;
}

export interface EmaRibbonResult {
  fast: (number | null)[];
  slow: (number | null)[];
  flips: RibbonFlip[];
  currentSide: "bull" | "bear" | null;
  barsSinceLastFlip: number | null;
}

export interface LocalTrendResult {
  state: LocalTrendState;
  /** Signed trend conviction score in [-100..+100]. */
  score: number;
  adx: number;
  ribbonSide: "bull" | "bear" | null;
  barsSinceFlip: number | null;
}

export type KeyLevelId = "dmax" | "dmin" | "wmax" | "wmin";

export interface KeyPriceLevel {
  id: KeyLevelId;
  label: KeyLevelId;
  price: number;
  kind: "high" | "low";
  horizon: "day" | "week";
}

export interface StochRSISeries {
  rsi: (number | null)[];
  k: (number | null)[];
  d: (number | null)[];
}

export interface ChartStats {
  dayHigh: number | null;
  dayLow: number | null;
  /** Current price position inside today's range (0..100). */
  dayRangePct: number | null;
  atr14d: number | null;
  /** Today's high-low span as % of 14-day ATR. */
  atrUsagePct: number | null;
  return7d: number | null;
  return30d: number | null;
  ema200DistancePct: number | null;
}

function rsiFromAverages(avgGain: number, avgLoss: number): number {
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

/**
 * Full-length Wilder RSI series aligned 1:1 with `closes` (`null` before
 * warmup completes). Kept outside `src/core` so chart plotting fixes the
 * truncated `calculateRSISeries` bug without altering `ENGINE_REVISION`.
 */
export function calculateFullRSISeries(
  closes: number[],
  period = 14,
): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  if (period < 1 || closes.length < period + 1) return out;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses += Math.abs(change);
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = rsiFromAverages(avgGain, avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
    out[i] = rsiFromAverages(avgGain, avgLoss);
  }

  return out;
}

function smoothNullableSeries(
  values: (number | null)[],
  period: number,
): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1 || values.length === 0) return out;

  let sum = 0;
  let validRun = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || !Number.isFinite(v)) {
      sum = 0;
      validRun = 0;
      continue;
    }
    sum += v;
    validRun += 1;
    if (validRun > period) {
      sum -= values[i - period]!;
      validRun = period;
    }
    if (validRun === period) {
      out[i] = sum / period;
    }
  }
  return out;
}

/**
 * Full-length RSI(14) + StochRSI(14, 14, 3, 3) series aligned 1:1 with candles,
 * matching Tradoor Terminal's lower oscillator pane.
 */
export function calculateStochRSISeries(
  closes: number[],
  rsiPeriod = 14,
  stochPeriod = 14,
  smoothK = 3,
  smoothD = 3,
): StochRSISeries {
  const rsi = calculateFullRSISeries(closes, rsiPeriod);
  const rawStoch: (number | null)[] = new Array(closes.length).fill(null);
  const firstIdx = rsiPeriod + stochPeriod - 1;

  for (let i = firstIdx; i < closes.length; i++) {
    let min = Infinity;
    let max = -Infinity;
    let valid = true;
    for (let j = i - stochPeriod + 1; j <= i; j++) {
      const val = rsi[j];
      if (val === null) {
        valid = false;
        break;
      }
      if (val < min) min = val;
      if (val > max) max = val;
    }
    if (!valid) continue;
    const cur = rsi[i]!;
    rawStoch[i] = max === min ? 50 : ((cur - min) / (max - min)) * 100;
  }

  const k = smoothNullableSeries(rawStoch, smoothK);
  const d = smoothNullableSeries(k, smoothD);
  return { rsi, k, d };
}

/**
 * Tradoor-style EMA 12/25 ribbon with exact Bull/Bear crossover markers.
 * Warmup bars before `slowPeriod - 1` stay null to prevent fake early flips.
 */
export function computeEmaRibbon(
  candles: NormalizedYahooCandle[],
  fastPeriod = 12,
  slowPeriod = 25,
): EmaRibbonResult {
  const n = candles.length;
  if (n === 0) {
    return { fast: [], slow: [], flips: [], currentSide: null, barsSinceLastFlip: null };
  }

  const closes = candles.map((c) => c.close);
  const rawFast = calculateEMASeries(closes, fastPeriod);
  const rawSlow = calculateEMASeries(closes, slowPeriod);

  const fast: (number | null)[] = rawFast.map((v, i) =>
    i >= fastPeriod - 1 ? v : null,
  );
  const slow: (number | null)[] = rawSlow.map((v, i) =>
    i >= slowPeriod - 1 ? v : null,
  );

  const flips: RibbonFlip[] = [];
  let lastSign: 1 | -1 | 0 = 0;
  if (n >= slowPeriod) {
    const seedDiff = rawFast[slowPeriod - 1] - rawSlow[slowPeriod - 1];
    lastSign = seedDiff > 0 ? 1 : seedDiff < 0 ? -1 : 0;
  }

  for (let i = slowPeriod; i < n; i++) {
    const diff = rawFast[i] - rawSlow[i];
    if (diff > 0) {
      if (lastSign === -1) {
        flips.push({
          index: i,
          timestamp: candles[i].timestamp,
          side: "bull",
          price: candles[i].low,
          close: candles[i].close,
        });
      }
      lastSign = 1;
    } else if (diff < 0) {
      if (lastSign === 1) {
        flips.push({
          index: i,
          timestamp: candles[i].timestamp,
          side: "bear",
          price: candles[i].high,
          close: candles[i].close,
        });
      }
      lastSign = -1;
    }
  }

  const currentSide: "bull" | "bear" | null =
    n >= slowPeriod ? (rawFast[n - 1] >= rawSlow[n - 1] ? "bull" : "bear") : null;
  const lastFlip = flips.at(-1);
  const barsSinceLastFlip = lastFlip ? n - 1 - lastFlip.index : null;

  return { fast, slow, flips, currentSide, barsSinceLastFlip };
}

/**
 * Osiris-style Local Trend (`TLOC`) 5-state classifier.
 * ATR-normalized so it reads consistently across Crypto, US/ID stocks,
 * Commodities, and Forex without extra network calls.
 */
export function computeLocalTrend(
  candles: NormalizedYahooCandle[],
  precomputedRibbon?: EmaRibbonResult,
): LocalTrendResult {
  const n = candles.length;
  if (n < 30) {
    return {
      state: "neutral",
      score: 0,
      adx: 0,
      ribbonSide: null,
      barsSinceFlip: null,
    };
  }

  const ribbon = precomputedRibbon ?? computeEmaRibbon(candles);
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);

  const last = n - 1;
  const close = closes[last];
  const f = ribbon.fast[last];
  const s = ribbon.slow[last];
  if (f === null || s === null) {
    return {
      state: "neutral",
      score: 0,
      adx: 0,
      ribbonSide: null,
      barsSinceFlip: null,
    };
  }

  const dmi = calculateDMI(highs, lows, closes, 14);
  const atr = calculateATR(highs, lows, closes, 14);
  const rsi = calculateRSI(closes, 14);

  let score = 0;

  // 1. Price & EMA 12/25 structure (±40)
  if (close > f && f > s) score += 40;
  else if (close < f && f < s) score -= 40;
  else if (f > s) score += 15;
  else if (f < s) score -= 15;

  // 2. ATR-normalized ribbon expansion & 3-bar fast slope (±20)
  const effectiveAtr = atr > 0 ? atr : close * 0.01;
  const spreadAtr = effectiveAtr > 0 ? (f - s) / effectiveAtr : 0;
  const prevFast = ribbon.fast[Math.max(0, last - 3)] ?? f;
  const slopeSign = f > prevFast ? 1 : f < prevFast ? -1 : 0;
  if (spreadAtr >= 0.4 && slopeSign > 0) score += 20;
  else if (spreadAtr > 0 && slopeSign > 0) score += 10;
  else if (spreadAtr <= -0.4 && slopeSign < 0) score -= 20;
  else if (spreadAtr < 0 && slopeSign < 0) score -= 10;

  // 3. ADX + DMI directional power (±25)
  const diSign =
    dmi.plusDI > dmi.minusDI ? 1 : dmi.minusDI > dmi.plusDI ? -1 : 0;
  if (dmi.adx >= 25) score += diSign * 25;
  else if (dmi.adx >= 18) score += diSign * 12;

  // 4. RSI momentum confirmation (±15)
  if (rsi >= 58) score += 15;
  else if (rsi >= 52) score += 7;
  else if (rsi <= 42) score -= 15;
  else if (rsi <= 48) score -= 7;

  // Chop guard: weak ADX can never claim STRONG trend.
  if (dmi.adx < 16) {
    score = Math.max(-55, Math.min(55, score));
  }
  score = Math.round(Math.max(-100, Math.min(100, score)));

  let state: LocalTrendState;
  if (score >= 70) state = "strong_bullish";
  else if (score >= 30) state = "bullish";
  else if (score <= -70) state = "strong_bearish";
  else if (score <= -30) state = "bearish";
  else state = "neutral";

  return {
    state,
    score,
    adx: dmi.adx,
    ribbonSide: ribbon.currentSide,
    barsSinceFlip: ribbon.barsSinceLastFlip,
  };
}

function utcWeekStartMs(timestampSec: number): number {
  const d = new Date(timestampSec * 1000);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? 6 : day - 1;
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() - diffToMonday,
  );
}

/**
 * Osiris Levels Engine: previous completed UTC day high/low (`dmax`/`dmin`)
 * and previous completed ISO week high/low (`wmax`/`wmin`). Never repaints
 * intraday because only completed prior sessions are used.
 */
export function computeKeyLevels(
  candles: NormalizedYahooCandle[],
): KeyPriceLevel[] {
  const daily = resampleCandlesToDaily(candles);
  if (daily.length < 2) return [];

  const levels: KeyPriceLevel[] = [];
  const prevDay = daily[daily.length - 2];
  if (Number.isFinite(prevDay.high) && prevDay.high > 0) {
    levels.push({
      id: "dmax",
      label: "dmax",
      price: prevDay.high,
      kind: "high",
      horizon: "day",
    });
  }
  if (Number.isFinite(prevDay.low) && prevDay.low > 0) {
    levels.push({
      id: "dmin",
      label: "dmin",
      price: prevDay.low,
      kind: "low",
      horizon: "day",
    });
  }

  // Group daily candles by ISO UTC week (Monday start).
  const weeks: { key: number; high: number; low: number }[] = [];
  for (const bar of daily) {
    const key = utcWeekStartMs(bar.timestamp);
    const lastWeek = weeks.at(-1);
    if (lastWeek && lastWeek.key === key) {
      lastWeek.high = Math.max(lastWeek.high, bar.high);
      lastWeek.low = Math.min(lastWeek.low, bar.low);
    } else {
      weeks.push({ key, high: bar.high, low: bar.low });
    }
  }

  if (weeks.length >= 2) {
    const prevWeek = weeks[weeks.length - 2];
    if (Number.isFinite(prevWeek.high) && prevWeek.high > 0) {
      levels.push({
        id: "wmax",
        label: "wmax",
        price: prevWeek.high,
        kind: "high",
        horizon: "week",
      });
    }
    if (Number.isFinite(prevWeek.low) && prevWeek.low > 0) {
      levels.push({
        id: "wmin",
        label: "wmin",
        price: prevWeek.low,
        kind: "low",
        horizon: "week",
      });
    }
  }

  return levels;
}

function lookbackReturn(
  candles: NormalizedYahooCandle[],
  currentPrice: number,
  days: number,
  minDaysCovered: number,
): number | null {
  if (candles.length < 2 || !(currentPrice > 0)) return null;
  const latestTs = candles[candles.length - 1].timestamp;
  const firstTs = candles[0].timestamp;
  if (latestTs - firstTs < minDaysCovered * 86_400) return null;

  const target = latestTs - days * 86_400;
  let refClose: number | null = null;
  for (let i = 0; i < candles.length; i++) {
    if (candles[i].timestamp > target) break;
    if (Number.isFinite(candles[i].close) && candles[i].close > 0) {
      refClose = candles[i].close;
    }
  }
  if (refClose === null) refClose = candles[0].close;
  if (!(refClose > 0)) return null;
  return ((currentPrice - refClose) / refClose) * 100;
}

/**
 * Tradoor-inspired Values strip: today's range position, % of 14-day ATR used,
 * 7D/30D returns, and distance to EMA 200 — all computed from existing candles.
 */
export function computeChartStats(
  candles: NormalizedYahooCandle[],
  currentPrice: number,
): ChartStats {
  if (candles.length === 0) {
    return {
      dayHigh: null,
      dayLow: null,
      dayRangePct: null,
      atr14d: null,
      atrUsagePct: null,
      return7d: null,
      return30d: null,
      ema200DistancePct: null,
    };
  }

  const refPrice =
    Number.isFinite(currentPrice) && currentPrice > 0
      ? currentPrice
      : candles[candles.length - 1].close;
  const daily = resampleCandlesToDaily(candles);
  const today = daily.at(-1);
  const dayHigh = today?.high ?? null;
  const dayLow = today?.low ?? null;
  const daySpan =
    dayHigh !== null && dayLow !== null ? dayHigh - dayLow : 0;
  const dayRangePct =
    dayHigh !== null && dayLow !== null && daySpan > 0
      ? Math.max(0, Math.min(100, ((refPrice - dayLow) / daySpan) * 100))
      : null;

  const atr14d =
    daily.length >= 15
      ? calculateATR(
          daily.map((c) => c.high),
          daily.map((c) => c.low),
          daily.map((c) => c.close),
          14,
        )
      : null;
  const atrUsagePct =
    atr14d !== null && atr14d > 0 && daySpan > 0
      ? Math.round((daySpan / atr14d) * 100)
      : null;

  const closes = candles.map((c) => c.close);
  const ema200DistancePct =
    closes.length >= 200
      ? (() => {
          const ema200 = calculateEMA(closes, 200);
          return ema200 > 0 ? ((refPrice - ema200) / ema200) * 100 : null;
        })()
      : null;

  return {
    dayHigh,
    dayLow,
    dayRangePct,
    atr14d,
    atrUsagePct,
    return7d: lookbackReturn(candles, refPrice, 7, 6),
    return30d: lookbackReturn(candles, refPrice, 30, 25),
    ema200DistancePct,
  };
}

/** Returns true when median bar spacing is <= 2 hours (1H intraday series). */
export function isHourlyCandleSeries(candles: NormalizedYahooCandle[]): boolean {
  if (candles.length < 10) return false;
  const diffs: number[] = [];
  const sampleEnd = Math.min(candles.length, 40);
  for (let i = 1; i < sampleEnd; i++) {
    const d = candles[i].timestamp - candles[i - 1].timestamp;
    if (d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return false;
  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)] <= 7200;
}

/**
 * Local zero-network timeframe resampling for interactive chart viewing.
 * Engine signals stay anchored to the fetched 1H series.
 */
export function resampleChartTimeframe(
  candles: NormalizedYahooCandle[],
  tf: ChartTimeframe,
): NormalizedYahooCandle[] {
  if (tf === "1h" || candles.length === 0) return candles;
  if (tf === "4h") {
    return resampleCandles(candles, 4, { includeTrailingPartial: true });
  }
  return resampleCandlesToDaily(candles);
}
