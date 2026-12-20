import { calculateTradingMetrics } from "@/core/trade/trading-metrics";

export type CalculatorCurrency = "USD" | "IDR";
export type PresetCategory = "stock" | "crypto" | "gold";
export type TradeDirection = "long" | "short";
export type RiskToleranceLevel = "safe" | "moderate" | "danger";

export interface PricePreset {
  entry: number;
  sl: number;
  tp: number;
}

export const CALCULATOR_PRESETS: Record<
  TradeDirection,
  Record<PresetCategory, Record<CalculatorCurrency, PricePreset>>
> = {
  long: {
    stock: {
      USD: { entry: 100, sl: 95, tp: 115 },
      IDR: { entry: 2500, sl: 2400, tp: 2800 },
    },
    crypto: {
      USD: { entry: 3000, sl: 2900, tp: 3300 },
      IDR: { entry: 50000000, sl: 48000000, tp: 56000000 },
    },
    gold: {
      USD: { entry: 2700, sl: 2680, tp: 2760 },
      IDR: { entry: 1500000, sl: 1480000, tp: 1560000 },
    },
  },
  short: {
    stock: {
      USD: { entry: 100, sl: 105, tp: 85 },
      IDR: { entry: 2500, sl: 2600, tp: 2200 },
    },
    crypto: {
      USD: { entry: 3000, sl: 3100, tp: 2700 },
      IDR: { entry: 50000000, sl: 52000000, tp: 44000000 },
    },
    gold: {
      USD: { entry: 2700, sl: 2720, tp: 2640 },
      IDR: { entry: 1500000, sl: 1520000, tp: 1440000 },
    },
  },
};

export const QUICK_CAPITAL_VALUES: Record<CalculatorCurrency, readonly number[]> = {
  USD: [5000, 10000, 25000, 50000],
  IDR: [50000000, 100000000, 250000000, 500000000],
};

export const QUICK_RISK_PERCENTS = [0.5, 1.0, 2.0, 3.0] as const;
export const SNAP_RR_RATIOS = [1.5, 2.0, 3.0, 4.0] as const;
export const STRESS_STREAK_COUNTS = [3, 5, 10] as const;

const CANVAS_EDGE_PAD_PCT = 8;
const CANVAS_SPAN_PCT = 100 - CANVAS_EDGE_PAD_PCT * 2; // 84%

export function defaultCapitalForCurrency(currency: CalculatorCurrency): number {
  return currency === "USD" ? 10000 : 100000000;
}

/**
 * IDR uses validated dot grouping and a decimal comma. USD retains its
 * existing decimal-input behavior. Invalid drafts resolve to zero.
 */
export function parseCalculatorNumber(
  raw: string,
  currency: CalculatorCurrency = "USD",
): number {
  const trimmed = raw.trim();
  if (currency === "IDR") {
    if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d*)?$/.test(trimmed)) {
      return 0;
    }
    const parsed = Number(trimmed.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  const compact = trimmed.replace(/\s+/g, "");
  if (!compact) return 0;
  const normalized = compact.includes(".")
    ? compact.replace(/,/g, "")
    : compact.replace(/,/g, ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function formatCalculatorCurrency(
  value: number,
  currency: CalculatorCurrency,
  maxDecimals = 2,
): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (currency === "USD") {
    return `$${safe.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })}`;
  }
  return `Rp ${Math.round(safe).toLocaleString("id-ID")}`;
}

export function formatCompactPrice(
  value: number,
  currency: CalculatorCurrency,
): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (currency === "USD") {
    const decimals = safe >= 100 ? 2 : 3;
    return `$${safe.toLocaleString("en-US", { maximumFractionDigits: decimals })}`;
  }
  return `Rp ${Math.round(safe).toLocaleString("id-ID")}`;
}

export function formatQuickCapitalChip(
  amount: number,
  currency: CalculatorCurrency,
): string {
  if (currency === "USD") {
    return `$${(amount / 1000).toLocaleString("en-US")}k`;
  }
  return `Rp ${(amount / 1_000_000).toLocaleString("id-ID")}jt`;
}

export function formatQuickCapitalShort(
  amount: number,
  currency: CalculatorCurrency,
): string {
  if (currency === "USD") {
    return `${(amount / 1000).toLocaleString("en-US")}k`;
  }
  return `${(amount / 1_000_000).toLocaleString("id-ID")}jt`;
}

export function roundCalculatorPrice(
  value: number,
  referenceEntry: number,
  currency: CalculatorCurrency,
): number {
  if (!Number.isFinite(value) || value <= 0) {
    return currency === "IDR" ? 1 : 0.01;
  }
  if (currency === "IDR") {
    return Math.max(1, Math.round(value));
  }
  const factor = referenceEntry >= 100 ? 10 : 100;
  return Math.max(0.01, Math.round(value * factor) / factor);
}

export function computeKeyboardPriceStep(
  entryPrice: number,
  currency: CalculatorCurrency,
): number {
  const safeEntry = Number.isFinite(entryPrice) && entryPrice > 0 ? entryPrice : 1;
  const raw = Math.max(safeEntry * 0.005, currency === "USD" ? 0.5 : 50);
  return roundCalculatorPrice(raw, safeEntry, currency);
}

export function clampDraggedPrice(
  target: "tp" | "sl",
  rawPrice: number,
  entryPrice: number,
  direction: TradeDirection,
  currency: CalculatorCurrency,
): number {
  const safeEntry = Number.isFinite(entryPrice) && entryPrice > 0 ? entryPrice : 1;
  const minStep = Math.max(safeEntry * 0.002, currency === "USD" ? 0.1 : 10);
  const rounded = roundCalculatorPrice(rawPrice, safeEntry, currency);

  if (target === "tp") {
    if (direction === "long") {
      const floorTp = roundCalculatorPrice(safeEntry + minStep, safeEntry, currency);
      return Math.max(floorTp, rounded);
    }
    const ceilTp = roundCalculatorPrice(
      Math.max(0.01, safeEntry - minStep),
      safeEntry,
      currency,
    );
    return Math.min(ceilTp, rounded);
  }

  // target === "sl"
  if (direction === "long") {
    const ceilSl = roundCalculatorPrice(
      Math.max(0.01, safeEntry - minStep),
      safeEntry,
      currency,
    );
    return Math.min(ceilSl, rounded);
  }
  const floorSl = roundCalculatorPrice(safeEntry + minStep, safeEntry, currency);
  return Math.max(floorSl, rounded);
}

export function computeSnappedTarget(
  entryPrice: number,
  stopLossPrice: number,
  ratio: number,
  currency: CalculatorCurrency,
): number | null {
  if (
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(stopLossPrice) ||
    entryPrice <= 0 ||
    stopLossPrice <= 0 ||
    entryPrice === stopLossPrice ||
    ratio <= 0
  ) {
    return null;
  }
  const isLong = entryPrice > stopLossPrice;
  const stopDistance = Math.abs(entryPrice - stopLossPrice);
  const targetDistance = stopDistance * ratio;
  const nextTarget = isLong
    ? entryPrice + targetDistance
    : entryPrice - targetDistance;
  if (!Number.isFinite(nextTarget) || nextTarget <= 0) return null;
  return currency === "USD"
    ? Math.round(nextTarget * 100) / 100
    : Math.round(nextTarget);
}

export interface PriceLadderGeometry {
  /** 12..75 percentage width of the risk segment (SL to Entry). */
  riskSharePct: number;
  /** Remaining percentage width of the reward segment (Entry to TP). */
  rewardSharePct: number;
}

export function computePriceLadderGeometry(
  riskRewardRatio: number,
): PriceLadderGeometry {
  if (!Number.isFinite(riskRewardRatio) || riskRewardRatio <= 0) {
    return { riskSharePct: 50, rewardSharePct: 50 };
  }
  const rawRiskPct = (1 / (1 + riskRewardRatio)) * 100;
  const riskSharePct = Math.max(12, Math.min(75, Math.round(rawRiskPct)));
  return {
    riskSharePct,
    rewardSharePct: 100 - riskSharePct,
  };
}

export interface CanvasDomain {
  min: number;
  max: number;
}

export function computeCanvasDomain(
  entryPrice: number,
  stopLossPrice: number,
  targetPrice: number,
): CanvasDomain {
  const positivePrices = [entryPrice, stopLossPrice, targetPrice].filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  if (positivePrices.length === 0) {
    return { min: 80, max: 120 };
  }
  const minVal = Math.min(...positivePrices);
  const maxVal = Math.max(...positivePrices);
  const refEntry =
    Number.isFinite(entryPrice) && entryPrice > 0 ? entryPrice : maxVal;
  const span = Math.max(maxVal - minVal, refEntry * 0.04, 1);
  const pad = span * 0.28;
  return {
    min: Math.max(0.01, minVal - pad),
    max: maxVal + pad,
  };
}

export function priceToCanvasPct(price: number, domain: CanvasDomain): number {
  const totalSpan = Math.max(domain.max - domain.min, 0.0001);
  const norm = (domain.max - price) / totalSpan;
  const pct = CANVAS_EDGE_PAD_PCT + norm * CANVAS_SPAN_PCT;
  return Math.max(CANVAS_EDGE_PAD_PCT, Math.min(100 - CANVAS_EDGE_PAD_PCT, pct));
}

export function canvasPctToPrice(pct: number, domain: CanvasDomain): number {
  const clamped = Math.max(
    CANVAS_EDGE_PAD_PCT,
    Math.min(100 - CANVAS_EDGE_PAD_PCT, pct),
  );
  const norm = (clamped - CANVAS_EDGE_PAD_PCT) / CANVAS_SPAN_PCT;
  return domain.max - norm * (domain.max - domain.min);
}

export interface RulerTick {
  multiple: number;
  label: string;
  yPct: number;
  price: number;
}

export function computeRulerTicks(
  entryPrice: number,
  stopDistance: number,
  isLong: boolean,
  domain: CanvasDomain,
): RulerTick[] {
  if (
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(stopDistance) ||
    stopDistance <= 0
  ) {
    return [];
  }
  const sign = isLong ? 1 : -1;
  const ticks: RulerTick[] = [];
  for (const multiple of [-1, 0, 1, 2, 3, 4]) {
    const price = entryPrice + sign * multiple * stopDistance;
    if (price >= domain.min && price <= domain.max) {
      ticks.push({
        multiple,
        label: multiple > 0 ? `+${multiple}R` : multiple === 0 ? "0R" : `${multiple}R`,
        yPct: priceToCanvasPct(price, domain),
        price,
      });
    }
  }
  return ticks;
}

export interface DrawdownStreakItem {
  losses: number;
  remainRatio: number;
  remainingCapital: number;
  drawdownPct: number;
  recoveryPct: number;
}

export function computeDrawdownStreaks(
  accountBalance: number,
  riskPercent: number,
  counts: readonly number[] = STRESS_STREAK_COUNTS,
): DrawdownStreakItem[] {
  const safeBalance =
    Number.isFinite(accountBalance) && accountBalance > 0 ? accountBalance : 0;
  const r = Math.min(0.99, Math.max(0, Number.isFinite(riskPercent) ? riskPercent / 100 : 0));

  return counts.map((losses) => {
    const remainRatio = Math.pow(1 - r, losses);
    const remainingCapital = safeBalance * remainRatio;
    const drawdownPct = (1 - remainRatio) * 100;
    const recoveryPct = remainRatio > 0 ? (1 / remainRatio - 1) * 100 : 0;
    return {
      losses,
      remainRatio,
      remainingCapital,
      drawdownPct,
      recoveryPct,
    };
  });
}

export interface CalculatorViewModel {
  maxRiskDollar: number;
  capitalSizingRatio: number;
  riskLevel: RiskToleranceLevel;
  potentialRewardDollar: number;
  ladder: PriceLadderGeometry;
  sliderProgressPct: number;
  drawdownStreaks: DrawdownStreakItem[];
  isLong: boolean;
  isShort: boolean;
  isValidSetup: boolean;
  hasValidCapital: boolean;
  canCalculate: boolean;
  stopDistance: number;
  targetDistance: number;
  stopPercentDistance: number;
  targetPercentDistance: number;
  riskRewardRatio: number;
  breakevenWinrate: number;
  positionUnits: number;
  totalPositionValue: number;
  potentialReward: number;
}

export function buildCalculatorViewModel(input: {
  accountBalance: number;
  riskPercent: number;
  entryPrice: number;
  stopLossPrice: number;
  targetPrice: number;
}): CalculatorViewModel {
  const safeBalance =
    Number.isFinite(input.accountBalance) && input.accountBalance > 0
      ? input.accountBalance
      : 0;
  const safeRiskPct =
    Number.isFinite(input.riskPercent) && input.riskPercent > 0
      ? input.riskPercent
      : 0;
  const maxRiskDollar = safeBalance * (safeRiskPct / 100);

  const metrics = calculateTradingMetrics({
    entry: input.entryPrice,
    stopLoss: input.stopLossPrice,
    target: input.targetPrice,
    riskBudget: maxRiskDollar,
  });

  const hasValidCapital = safeBalance > 0 && safeRiskPct > 0;
  const canCalculate = hasValidCapital && metrics.isValidSetup;

  const capitalSizingRatio =
    canCalculate && safeBalance > 0
      ? metrics.totalPositionValue / safeBalance
      : 0;

  let riskLevel: RiskToleranceLevel = "safe";
  if (safeRiskPct > 3.0) riskLevel = "danger";
  else if (safeRiskPct > 2.0) riskLevel = "moderate";

  const clampedRisk = Math.max(0.1, Math.min(5.0, safeRiskPct || 0.1));
  const sliderProgressPct =
    Math.round(((clampedRisk - 0.1) / (5.0 - 0.1)) * 1000) / 10;

  return {
    maxRiskDollar,
    capitalSizingRatio,
    riskLevel,
    potentialRewardDollar: canCalculate ? metrics.potentialReward : 0,
    ladder: computePriceLadderGeometry(canCalculate ? metrics.riskRewardRatio : 0),
    sliderProgressPct,
    drawdownStreaks: computeDrawdownStreaks(safeBalance, safeRiskPct),
    ...metrics,
    hasValidCapital,
    canCalculate,
    positionUnits: canCalculate ? metrics.positionUnits : 0,
    totalPositionValue: canCalculate ? metrics.totalPositionValue : 0,
  };
}

export function buildOrderPlanSummaryText(params: {
  directionLabel: string;
  currency: CalculatorCurrency;
  accountBalance: number;
  riskPercent: number;
  entryPrice: number;
  stopLossPrice: number;
  targetPrice: number;
  viewModel: CalculatorViewModel;
  labels: {
    entry: string;
    sl: string;
    tp: string;
    size: string;
    risk: string;
    reward: string;
    rr: string;
    breakeven: string;
  };
}): string {
  const {
    directionLabel,
    currency,
    accountBalance,
    riskPercent,
    entryPrice,
    stopLossPrice,
    targetPrice,
    viewModel,
    labels,
  } = params;
  const fmt = (val: number) => formatCalculatorCurrency(val, currency);
  const unitsText = viewModel.positionUnits.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  });

  return [
    `[${directionLabel}] ${currency} (${fmt(accountBalance)}, ${riskPercent.toFixed(1)}%)`,
    `${labels.entry}: ${fmt(entryPrice)}`,
    `${labels.sl}: ${fmt(stopLossPrice)} (-${viewModel.stopPercentDistance.toFixed(2)}%)`,
    `${labels.tp}: ${fmt(targetPrice)} (+${viewModel.targetPercentDistance.toFixed(2)}%)`,
    `${labels.size}: ${unitsText} (${fmt(viewModel.totalPositionValue)})`,
    `${labels.risk}: -${fmt(viewModel.maxRiskDollar)} | ${labels.reward}: +${fmt(viewModel.potentialRewardDollar)}`,
    `${labels.rr}: 1 : ${viewModel.riskRewardRatio.toFixed(2)} | ${labels.breakeven}: ${viewModel.breakevenWinrate.toFixed(1)}%`,
  ].join("\n");
}

export const QUICK_WIN_RATES = [30, 45, 55, 65] as const;

const VERNIER_EDGE_PAD_PCT = 2;
const VERNIER_SPAN_PCT = 100 - VERNIER_EDGE_PAD_PCT * 2; // 96%

/**
 * Computes horizontal ascending price bounds `{ min, max }` for the Vernier
 * Caliper track so SL, Entry, and TP stay framed with comfortable headroom.
 */
export function computeVernierDomain(
  entryPrice: number,
  stopLossPrice: number,
  targetPrice: number,
  currency: CalculatorCurrency,
): CanvasDomain {
  const positivePrices = [entryPrice, stopLossPrice, targetPrice].filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  if (positivePrices.length === 0) {
    return currency === "IDR" ? { min: 100, max: 3000 } : { min: 80, max: 120 };
  }
  const minVal = Math.min(...positivePrices);
  const maxVal = Math.max(...positivePrices);
  const refEntry =
    Number.isFinite(entryPrice) && entryPrice > 0 ? entryPrice : maxVal;
  const minUnitSpan = currency === "IDR" ? 100 : 1;
  const span = Math.max(maxVal - minVal, refEntry * 0.05, minUnitSpan);
  const pad = span * 0.35;
  const minFloor = currency === "IDR" ? 1 : 0.01;
  return {
    min: Math.max(minFloor, minVal - pad),
    max: maxVal + pad,
  };
}

export function priceToVernierPct(price: number, domain: CanvasDomain): number {
  const totalSpan = Math.max(domain.max - domain.min, 0.0001);
  const norm = (price - domain.min) / totalSpan;
  const pct = norm * 100;
  return Math.max(VERNIER_EDGE_PAD_PCT, Math.min(100 - VERNIER_EDGE_PAD_PCT, pct));
}

export function vernierPctToPrice(pct: number, domain: CanvasDomain): number {
  const clamped = Math.max(
    VERNIER_EDGE_PAD_PCT,
    Math.min(100 - VERNIER_EDGE_PAD_PCT, pct),
  );
  const norm = clamped / 100;
  return domain.min + norm * (domain.max - domain.min);
}

/**
 * Keeps horizontal Vernier pin drags cleanly ordered on the correct side of
 * Entry so SL and TP never cross over and Entry stays bounded between them.
 */
export function clampVernierPinPrice(
  target: "sl" | "entry" | "tp",
  rawPrice: number,
  entryPrice: number,
  stopLossPrice: number,
  targetPrice: number,
  direction: TradeDirection,
  currency: CalculatorCurrency,
): number {
  if (target === "tp" || target === "sl") {
    return clampDraggedPrice(target, rawPrice, entryPrice, direction, currency);
  }

  const refPrice =
    Number.isFinite(entryPrice) && entryPrice > 0
      ? entryPrice
      : Math.max(stopLossPrice, targetPrice, 1);
  const minStep = Math.max(refPrice * 0.002, currency === "USD" ? 0.1 : 10);
  const minFloor = currency === "IDR" ? 1 : 0.01;

  const lowBound =
    direction === "long"
      ? roundCalculatorPrice(stopLossPrice + minStep, refPrice, currency)
      : roundCalculatorPrice(targetPrice + minStep, refPrice, currency);
  const highBound =
    direction === "long"
      ? roundCalculatorPrice(Math.max(minFloor, targetPrice - minStep), refPrice, currency)
      : roundCalculatorPrice(Math.max(minFloor, stopLossPrice - minStep), refPrice, currency);

  const rounded = roundCalculatorPrice(rawPrice, refPrice, currency);
  if (lowBound > highBound) {
    return roundCalculatorPrice(refPrice, refPrice, currency);
  }
  return Math.max(lowBound, Math.min(highBound, rounded));
}

export type ExpectancyTone = "positive" | "neutral" | "negative";

export interface ExpectancyMetrics {
  winRatePct: number;
  expectancyR: number;
  expectancyPerTrade: number;
  projection100Trades: number;
  edgeTone: ExpectancyTone;
}

/**
 * Evaluates expectancy per trade in R and currency (`E = WR * RR - (1 - WR)`)
 * along with 100-trade projection for a given historical win rate.
 */
export function computeExpectancyMetrics(input: {
  winRatePct: number;
  riskRewardRatio: number;
  maxRiskDollar: number;
  canCalculate: boolean;
}): ExpectancyMetrics {
  const wr = Math.max(
    0,
    Math.min(100, Number.isFinite(input.winRatePct) ? input.winRatePct : 0),
  );
  if (!input.canCalculate || !Number.isFinite(input.riskRewardRatio)) {
    return {
      winRatePct: wr,
      expectancyR: 0,
      expectancyPerTrade: 0,
      projection100Trades: 0,
      edgeTone: "neutral",
    };
  }

  const w = wr / 100;
  const expectancyR = w * input.riskRewardRatio - (1 - w);
  const safeRisk = Number.isFinite(input.maxRiskDollar) ? input.maxRiskDollar : 0;
  const expectancyPerTrade = expectancyR * safeRisk;
  const projection100Trades = expectancyPerTrade * 100;

  let edgeTone: ExpectancyTone = "neutral";
  if (expectancyR > 0.05) edgeTone = "positive";
  else if (expectancyR < -0.05) edgeTone = "negative";

  return {
    winRatePct: wr,
    expectancyR,
    expectancyPerTrade,
    projection100Trades,
    edgeTone,
  };
}

export { VERNIER_SPAN_PCT };

export const DIAL_SL_MIN_PCT = 0.5;
export const DIAL_SL_MAX_PCT = 10.0;
export const DIAL_RR_MIN = 1.0;
export const DIAL_RR_MAX = 6.0;
export const DIAL_SL_START_DEG = -125;
export const DIAL_SL_END_DEG = -20;
export const DIAL_TP_START_DEG = 22;
export const DIAL_TP_END_DEG = 127;

export interface PolarPoint {
  x: number;
  y: number;
}

/**
 * Converts a dial angle (0 deg = 12 o'clock top, positive clockwise) into
 * SVG Cartesian coordinates around center `(cx, cy)`.
 */
export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): PolarPoint {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.sin(rad),
    y: cy - radius * Math.cos(rad),
  };
}

/**
 * Builds an SVG circular arc path command from `startDeg` to `endDeg`.
 */
export function describePolarArc(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  const start = polarToCartesian(cx, cy, radius, startDeg);
  const end = polarToCartesian(cx, cy, radius, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function stopPctToDialDeg(slPct: number): number {
  const raw = Number.isFinite(slPct) ? slPct : DIAL_SL_MIN_PCT;
  const clamped = Math.max(DIAL_SL_MIN_PCT, Math.min(DIAL_SL_MAX_PCT, raw));
  const ratio =
    (clamped - DIAL_SL_MIN_PCT) / (DIAL_SL_MAX_PCT - DIAL_SL_MIN_PCT);
  return DIAL_SL_END_DEG - ratio * (DIAL_SL_END_DEG - DIAL_SL_START_DEG);
}

export function dialDegToStopPct(angleDeg: number): number {
  const raw = Number.isFinite(angleDeg) ? angleDeg : DIAL_SL_END_DEG;
  const clamped = Math.max(DIAL_SL_START_DEG, Math.min(DIAL_SL_END_DEG, raw));
  const ratio =
    (DIAL_SL_END_DEG - clamped) / (DIAL_SL_END_DEG - DIAL_SL_START_DEG);
  const val =
    DIAL_SL_MIN_PCT + ratio * (DIAL_SL_MAX_PCT - DIAL_SL_MIN_PCT);
  return Math.round(val * 10) / 10;
}

export function rrToDialDeg(rr: number): number {
  const raw = Number.isFinite(rr) ? rr : DIAL_RR_MIN;
  const clamped = Math.max(DIAL_RR_MIN, Math.min(DIAL_RR_MAX, raw));
  const ratio = (clamped - DIAL_RR_MIN) / (DIAL_RR_MAX - DIAL_RR_MIN);
  return DIAL_TP_START_DEG + ratio * (DIAL_TP_END_DEG - DIAL_TP_START_DEG);
}

export function dialDegToRR(angleDeg: number): number {
  const raw = Number.isFinite(angleDeg) ? angleDeg : DIAL_TP_START_DEG;
  const clamped = Math.max(DIAL_TP_START_DEG, Math.min(DIAL_TP_END_DEG, raw));
  const ratio =
    (clamped - DIAL_TP_START_DEG) / (DIAL_TP_END_DEG - DIAL_TP_START_DEG);
  const val = DIAL_RR_MIN + ratio * (DIAL_RR_MAX - DIAL_RR_MIN);
  return Math.round(val * 20) / 20;
}

/**
 * Projects clamped Stop Loss and Take Profit prices around `entryPrice` from
 * polar dial coordinates (`slPct` tightness x `targetRR`).
 */
export function projectLevelsFromStopAndRR(input: {
  entryPrice: number;
  slPct: number;
  targetRR: number;
  direction: TradeDirection;
  currency: CalculatorCurrency;
}): { stopLossPrice: number; targetPrice: number } {
  const safeEntry =
    Number.isFinite(input.entryPrice) && input.entryPrice > 0
      ? input.entryPrice
      : input.currency === "IDR"
        ? 2500
        : 100;
  const clampedSL = Math.max(
    DIAL_SL_MIN_PCT,
    Math.min(
      DIAL_SL_MAX_PCT,
      Number.isFinite(input.slPct) ? input.slPct : 5.0,
    ),
  );
  const clampedRR = Math.max(
    DIAL_RR_MIN,
    Math.min(
      DIAL_RR_MAX,
      Number.isFinite(input.targetRR) ? input.targetRR : 3.0,
    ),
  );

  const dirSign = input.direction === "long" ? 1 : -1;
  const stopDist = safeEntry * (clampedSL / 100);
  const stopLossPrice = clampDraggedPrice(
    "sl",
    safeEntry - dirSign * stopDist,
    safeEntry,
    input.direction,
    input.currency,
  );
  const actualStopDist = Math.abs(safeEntry - stopLossPrice);
  const targetPrice = clampDraggedPrice(
    "tp",
    safeEntry + dirSign * actualStopDist * clampedRR,
    safeEntry,
    input.direction,
    input.currency,
  );

  return { stopLossPrice, targetPrice };
}

export interface ContextCandle {
  index: number;
  open: number;
  high: number;
  low: number;
  close: number;
  isBullish: boolean;
}

const PRESET_SEEDS: Record<PresetCategory | "custom", number> = {
  stock: 104729,
  crypto: 224737,
  gold: 350377,
  custom: 104729,
};

const REGIME_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.22],
  [11, 0.48],
  [20, 0.14],
  [29, -0.36],
  [35, -0.84],
  [40, -0.42],
  [52, -0.58],
  [63, -0.28],
  [74, 0.44],
  [82, 0.78],
  [89, 0.28],
  [95, -0.14],
  [99, 0.19],
  [103, 0.0],
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function regimeTarget(idx: number): number {
  for (let i = 0; i < REGIME_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = REGIME_ANCHORS[i];
    const [x1, y1] = REGIME_ANCHORS[i + 1];
    if (idx <= x1) {
      const t = (idx - x0) / Math.max(1, x1 - x0);
      return y0 + (y1 - y0) * t;
    }
  }
  return 0;
}

/**
 * Builds 104 deterministic multi-regime fractal OHLC candlesticks converging
 * cleanly onto `entryPrice` with organic chop, micro-gaps, pin tails, and pullbacks.
 */
export function buildContextCandles(input: {
  entryPrice: number;
  stopDistance: number;
  targetDistance?: number;
  isLong: boolean;
  presetCategory?: PresetCategory | null;
}): ContextCandle[] {
  const safeEntry =
    Number.isFinite(input.entryPrice) && input.entryPrice > 0
      ? input.entryPrice
      : 100;
  const safeStopDist =
    Number.isFinite(input.stopDistance) && input.stopDistance > 0
      ? input.stopDistance
      : Math.max(safeEntry * 0.03, 0.01);
  const safeTargetDist =
    input.targetDistance !== undefined &&
    Number.isFinite(input.targetDistance) &&
    input.targetDistance > 0
      ? input.targetDistance
      : Math.max(safeStopDist * 2, safeEntry * 0.06);

  const upAmp = input.isLong
    ? Math.max(Math.min(safeTargetDist * 0.72, safeEntry * 0.35), safeEntry * 0.005)
    : Math.max(Math.min(safeStopDist * 0.76, safeEntry * 0.3), safeEntry * 0.005);
  const dnAmp = input.isLong
    ? Math.max(Math.min(safeStopDist * 0.76, safeEntry * 0.3), safeEntry * 0.005)
    : Math.max(Math.min(safeTargetDist * 0.72, safeEntry * 0.35), safeEntry * 0.005);

  const count = 104;
  const seed = PRESET_SEEDS[input.presetCategory ?? "custom"];
  const rand = mulberry32(seed + (input.isLong ? 0 : 7919));
  const sign = input.isLong ? 1 : -1;
  const floor = Math.max(0.0001, safeEntry * 0.002);

  const closesNorm: number[] = [];
  let cur = regimeTarget(0) + (rand() - 0.5) * 0.12;
  let streak = 0;
  let lastDir = 0;

  for (let i = 0; i < count; i += 1) {
    if (i === count - 1) {
      closesNorm.push(0);
      break;
    }
    const target = regimeTarget(i);
    const pull = (target - cur) * 0.34;
    const vol =
      i >= 21 && i <= 39
        ? 0.26
        : i >= 40 && i <= 63
          ? 0.14
          : i >= 64 && i <= 84
            ? 0.23
            : 0.18;
    let shock = (rand() - 0.5) * vol * 1.9 + (rand() - 0.5) * vol * 0.7;
    if (streak >= 4 && shock * lastDir > 0) {
      shock = -lastDir * (0.06 + rand() * 0.14);
    }
    let next = cur + pull + shock;
    if (i >= 99) {
      const rem = count - 1 - i;
      next = cur * (rem / (rem + 1)) + (rand() - 0.5) * 0.05;
    }
    next = Math.max(-0.96, Math.min(0.96, next));
    const dir = next >= cur ? 1 : -1;
    streak = dir === lastDir ? streak + 1 : 1;
    lastDir = dir;
    cur = next;
    closesNorm.push(cur);
  }

  const firstSigned = sign * (closesNorm[0] + (rand() - 0.5) * 0.12);
  let prevClose = Math.max(
    floor,
    safeEntry + firstSigned * (firstSigned >= 0 ? upAmp : dnAmp),
  );

  const candles: ContextCandle[] = [];
  const scale = Math.max(upAmp, dnAmp, safeEntry * 0.02);
  let ohlcStreak = 0;
  let lastBull: boolean | null = null;

  for (let i = 0; i < count; i += 1) {
    const normClose = sign * closesNorm[i];
    const isLast = i === count - 1;
    const ampClose = normClose >= 0 ? upAmp : dnAmp;
    const close = isLast
      ? safeEntry
      : Math.max(floor, safeEntry + normClose * ampClose);

    const gapRoll = rand();
    const rawGap =
      gapRoll > 0.78
        ? (rand() - 0.5) * 0.055 * scale
        : (rand() - 0.5) * 0.015 * scale;
    let open = i === 0 ? prevClose : Math.max(floor, prevClose + rawGap);
    let isBullish = close >= open;

    if (
      i > 0 &&
      !isLast &&
      lastBull !== null &&
      isBullish === lastBull &&
      ohlcStreak >= 4
    ) {
      const nudge = (0.012 + rand() * 0.03) * scale;
      open = lastBull ? close + nudge : Math.max(floor, close - nudge);
      isBullish = close >= open;
    }

    ohlcStreak = isBullish === lastBull ? ohlcStreak + 1 : 1;
    lastBull = isBullish;
    prevClose = close;

    const rTop = rand();
    const rBot = rand();
    const pinBoostTop = i === 11 || i === 82 ? 0.16 : 0;
    const pinBoostBot = i === 35 || i === 58 ? 0.18 : 0;
    const wickTop = (0.012 + rTop * rTop * 0.21 + pinBoostTop) * scale;
    const wickBot = (0.012 + rBot * rBot * 0.21 + pinBoostBot) * scale;

    candles.push({
      index: i,
      open,
      high: Math.max(open, close) + wickTop,
      low: Math.max(floor * 0.5, Math.min(open, close) - wickBot),
      close,
      isBullish,
    });
  }

  return candles;
}
