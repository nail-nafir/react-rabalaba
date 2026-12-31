import type { TradingPlan, SignalDirection } from "@/types/asset";
import type { NormalizedYahooCandle } from "@/core/market/candles";
import { formatDayMonth } from "@/lib/formatters";

/**
 * Candle window of the static share card (and the price scale it computes, so
 * old, far-away candles don't drag the scale). The interactive chart sizes
 * its frame from its pixel width instead (`defaultFrame`).
 */
export const MAX_CANDLES = 120;

/** Interactive chart limits, in candles. */
export const MIN_SPAN = 12;
export const MAX_VISIBLE = 360;

/** Terminal spacing is 5.5 viewBox units (4.4 CSS px) per candle. */
export function defaultFrameSpan(plotWidth: number): number {
  return Math.min(MAX_VISIBLE, Math.max(MIN_SPAN, Math.round(plotWidth / 5.5)));
}

/**
 * Horizontal split between the candle area (left) and the level-badge / price
 * pill area (right). 0..1 ratio of the chart's drawable width. Higher = more
 * room for candles, narrower badge column.
 */
export const PROJ_X_RATIO = 0.85;

export type LevelKind = "entry" | "risk" | "profit";
/** `tp4`+ are engine-v8 runner rungs past the stored targets. */
export type LevelKey = "entry" | "sl" | `tp${number}`;

export interface SetupLevel {
  key: LevelKey;
  /** i18n key under `dialog.*` */
  labelKey: string;
  price: number;
  /** Signed % distance from the current price. */
  pctFromCurrent: number;
  /** Reward in R for take-profits; 0 for entry/stop. */
  rMultiple: number;
  kind: LevelKind;
  /** Chart pill text when it is not the key, e.g. "SL TP2" for a runner stop. */
  label?: string;
}

/** Engine-v8 runner overlay for the journal chart: ladder rungs past the
 *  stored targets, and the rung the active stop sits on (0 = entry; null when
 *  there is no raised stop to show). */
export interface RunnerLadder {
  rungs: { k: number; price: number }[];
  stopRung: number | null;
}

export interface TradeSetupModel {
  signal: "long" | "short";
  priceMin: number;
  priceMax: number;
  /** Absolute price distance entry → stop-loss. */
  risk: number;
  entry: number;
  stopLoss: number;
  riskReward: number;
  levels: SetupLevel[];
  /** Profit shading bounds (entry → furthest take-profit). */
  profitZone: { from: number; to: number };
  /** Risk shading bounds (entry → stop-loss). */
  riskZone: { from: number; to: number };
}

/** A point-in-time annotation (entry / close) plotted on the candle chart. */
export interface ChartMarker {
  kind: "entry" | "close";
  /** Event time in SECONDS, the candles' axis (followedAt / closedAt ÷ 1000). */
  timestamp: number;
  /** Price at which the marker is drawn (entryPrice / closePrice). */
  price: number;
  /** Close markers are colored by realized outcome; entry stays neutral. */
  outcome?: "profit" | "loss" | "flat";
  /** Pill text when it says more than "ENTRY"/"CLOSED", e.g. "SL TP1". */
  label?: string;
}

/** A chart marker resolved to a concrete candle index within the view window. */
export interface MappedMarker extends ChartMarker {
  /** Index into the supplied `view` array of the resolved candle. */
  candleIndex: number;
  /** True when the event time fell outside the window and was clamped to an edge. */
  outOfRange?: boolean;
  /** Which edge it was clamped to (only meaningful when `outOfRange`). */
  edge?: "start" | "end";
}

/** Decide which surface owns a wheel gesture without touching browser state. */
export function resolveChartWheelIntent(
  deltaX: number,
  deltaY: number,
  overPriceAxis: boolean,
): "pan" | "zoom" | "scroll" {
  if (deltaX === 0 && deltaY === 0) return "scroll";
  if (Math.abs(deltaX) > Math.abs(deltaY)) return "pan";
  return overPriceAxis ? "zoom" : "scroll";
}

/** True only inside the rendered right-hand price gutter. */
export function isChartPriceAxisPoint(
  x: number,
  y: number,
  left: number,
  right: number,
  top: number,
  bottom: number,
): boolean {
  return x >= left && x <= right && y >= top && y <= bottom;
}

/**
 * Resolve each marker to a candle in the rendered `view`. Markers inside the
 * visible window snap to the nearest candle (min absolute timestamp distance);
 * markers outside it are clamped to the nearest edge and flagged `outOfRange`
 * so the chart can render an off-screen indicator instead of a false position.
 * Pure. Returns [] for an empty view.
 */
export function mapMarkerToCandle(
  markers: ChartMarker[],
  view: { timestamp: number }[],
): MappedMarker[] {
  if (view.length === 0) return [];
  const first = view[0].timestamp;
  const last = view[view.length - 1].timestamp;
  const lo = Math.min(first, last);
  const hi = Math.max(first, last);
  // Candle indices for the earliest/latest visible time (candles are ascending,
  // but resolve generally in case the order is ever reversed).
  const startIdx = first <= last ? 0 : view.length - 1;
  const endIdx = first <= last ? view.length - 1 : 0;

  const mapped: MappedMarker[] = [];
  for (const marker of markers) {
    if (marker.timestamp < lo) {
      mapped.push({
        ...marker,
        candleIndex: startIdx,
        outOfRange: true,
        edge: "start",
      });
      continue;
    }
    if (marker.timestamp > hi) {
      mapped.push({
        ...marker,
        candleIndex: endIdx,
        outOfRange: true,
        edge: "end",
      });
      continue;
    }
    let candleIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < view.length; i++) {
      const dist = Math.abs(view[i].timestamp - marker.timestamp);
      if (dist < bestDist) {
        bestDist = dist;
        candleIndex = i;
      }
    }
    mapped.push({ ...marker, candleIndex });
  }
  return mapped;
}

export interface ChartViewport {
  start: number;
  span: number;
  presetId?: string;
}

/**
 * Clamp a requested chart viewport and normalize back to `null` (Auto mode)
 * whenever a free pan/zoom lands back on `defaultViewport`. Presets keep their
 * explicit selection; zooming back from a custom view allows +-1 bar tolerance
 * for exponential rounding so Auto re-activates cleanly. Pure.
 */
export function resolveNextViewport(params: {
  start: number;
  span: number;
  len: number;
  minSpan: number;
  maxVisible: number;
  defaultViewport: { start: number; span: number };
  presetId?: string;
  wasAuto: boolean;
  source?: "pan" | "zoom" | "preset";
}): ChartViewport | null {
  const {
    start,
    span,
    len,
    minSpan,
    maxVisible,
    defaultViewport,
    presetId,
    wasAuto,
    source = presetId ? "preset" : "pan",
  } = params;
  if (len <= 0) return null;
  const s = Math.min(
    Math.max(span, Math.min(minSpan, len)),
    Math.min(len, maxVisible),
  );
  const st = Math.min(Math.max(start, 0), len - s);

  if (!presetId) {
    const exactDefault =
      st === defaultViewport.start && s === defaultViewport.span;
    const nearDefaultZoom =
      !wasAuto &&
      source === "zoom" &&
      Math.abs(st - defaultViewport.start) <= 1 &&
      Math.abs(s - defaultViewport.span) <= 1;
    if (exactDefault || nearDefaultZoom) {
      return null;
    }
  }

  return { start: st, span: s, presetId };
}

/**
 * Default candle window: `span` bars, the same density for every chart. A
 * closed trade that fits in 80% of the frame is centered; a longer one ends at
 * its close plus a little aftermath, leaving the entry off-screen (reached by
 * panning). Without a closed trade, the latest bars.
 */
export function defaultFrame(
  len: number,
  span: number,
  trade?: { entryIdx: number; closeIdx: number } | null,
) {
  const s = Math.min(len, span);
  if (!trade) return { start: len - s, span: s };
  const { entryIdx, closeIdx } = trade;
  const start =
    closeIdx - entryIdx + 1 <= s * 0.8
      ? Math.round((entryIdx + closeIdx) / 2 - s / 2)
      : Math.round(closeIdx + s * 0.1) - s;
  return { start: Math.min(Math.max(start, 0), len - s), span: s };
}

/** Nudge axis-label centers apart (each `gap` tall) so none overlap, keeping
 *  their order and staying inside [top, bottom]. Output matches input order. */
export function spreadLabels(
  ys: number[],
  gap: number,
  top: number,
  bottom: number,
): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) {
    order[k].y = Math.max(order[k].y, order[k - 1].y + gap);
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const below = k === order.length - 1 ? bottom : order[k + 1].y - gap;
    order[k].y = Math.max(top, Math.min(order[k].y, below));
  }
  const out = new Array<number>(ys.length);
  for (const { y, i } of order) out[i] = y;
  return out;
}

/** Round price-axis values inside [min, max] on a 1/2/2.5/5 × 10^k step, like
 *  an exchange axis (3.000, 3.200 rather than 3.966). Ascending. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min) || count < 1) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  // The round step closest to the ideal spacing (log scale).
  const step = [1, 2, 2.5, 5, 10]
    .map((m) => m * mag)
    .reduce((best, s) =>
      Math.abs(Math.log(s / raw)) < Math.abs(Math.log(best / raw)) ? s : best,
    );
  const ticks: number[] = [];
  for (let i = Math.ceil(min / step); i * step <= max; i++) {
    ticks.push(Number((i * step).toPrecision(12)));
  }
  return ticks;
}

/** The nearest level beyond the candles joins the price range only within
 *  this share of the candles' own span (they keep >= ~87% of the height);
 *  farther, pinning it costs less height than widening the scale. */
const NEAREST_LEVEL_REACH = 0.15;

/** Plot share beyond the range at one edge: 5% breathing room, grown only as
 *  far as that edge's pinned stack (`need`) must clear the nearest in-range
 *  label, `depth` (share of the range) in from the edge; 1 = no label. Capped
 *  so the candles always keep most of the height. */
const edgePad = (need: number, depth: number, otherPad: number) =>
  depth >= 1
    ? 0.05
    : Math.min(
        0.4,
        Math.max(0.05, (need - depth * (1 - otherPad)) / (1 - depth)),
      );

/**
 * Price range that keeps the visible candles readable: every price in `must`
 * (candle highs/lows, drawn indicators) plus the nearest level just beyond
 * each side when it is close (NEAREST_LEVEL_REACH). Every other level leaves
 * the range and is returned (nearest first) for the chart to pin at the plot
 * edge; `lastPrice` follows the same rules as a level. `pinFrac` is the
 * plot-height share one pinned pill needs: a stack only takes height when an
 * in-range label sits near its edge, so that label stays on its own price.
 */
export function focusPriceDomain(
  must: number[],
  levels: number[],
  pinFrac: number,
  lastPrice?: number,
) {
  const marks = [
    ...levels,
    ...(lastPrice === undefined ? [] : [lastPrice]),
  ].filter(Number.isFinite);
  const prices = must.filter(Number.isFinite);
  const core = prices.length ? prices : marks;
  let lo = Math.min(...core);
  let hi = Math.max(...core);
  const below = marks.filter((p) => p < lo).sort((a, b) => b - a);
  const above = marks.filter((p) => p > hi).sort((a, b) => a - b);
  const reach = (hi - lo) * NEAREST_LEVEL_REACH;
  if (below.length && lo - below[0] <= reach) lo = below.shift()!;
  if (above.length && above[0] - hi <= reach) hi = above.shift()!;
  const span = hi - lo || hi * 0.02 || 1;
  const tagged = marks.filter((p) => p >= lo && p <= hi);
  const fromTop = tagged.length ? (hi - Math.max(...tagged)) / span : 1;
  const fromBottom = tagged.length ? (Math.min(...tagged) - lo) / span : 1;
  // A stack needs its pills plus ~half a pill of clearance.
  const need = (pins: number) => (pins ? (pins + 0.7) * pinFrac : 0);
  const top0 = edgePad(need(above.length), fromTop, 0.05);
  const bottom = edgePad(need(below.length), fromBottom, top0);
  const top = edgePad(need(above.length), fromTop, bottom);
  const range = span / (1 - top - bottom);
  return {
    lo,
    hi,
    // Prices can't go negative, so the axis never shows "$-…".
    min: Math.max(0, lo - bottom * range),
    max: hi + top * range,
    pinnedAbove: above,
    pinnedBelow: below,
  };
}

/** Map a price into a [0..1] ratio within [min..max] (0 = min, 1 = max). */
export function priceToRatio(price: number, min: number, max: number): number {
  if (max <= min) return 0.5;
  return Math.min(1, Math.max(0, (price - min) / (max - min)));
}

/** Evenly-spaced price values across [min..max] inclusive, ascending. */
export function priceTicks(min: number, max: number, count = 5): number[] {
  if (max <= min || count < 2) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

/** Anchor each label to the first bar of its local day, prioritizing recent days. */
export function chartDateTicks(
  view: readonly Pick<NormalizedYahooCandle, "timestamp">[],
  previousTimestamp: number | undefined,
  slot: number,
  locale?: string,
  minGap = 80,
) {
  const ticks: { index: number; label: string }[] = [];
  const labels = new Set<string>();
  let next = Infinity;
  for (let index = view.length - 1; index >= 0; index--) {
    if ((next - index) * slot < minGap) continue;
    const { timestamp } = view[index];
    const previous = view[index - 1]?.timestamp ?? previousTimestamp;
    if (
      previous != null &&
      new Date(previous * 1000).toDateString() ===
        new Date(timestamp * 1000).toDateString()
    ) {
      continue;
    }

    const label = formatDayMonth(timestamp, locale);
    if (labels.has(label)) continue;
    labels.add(label);
    ticks.push({ index, label });
    next = index;
  }
  // A zoomed-in window may contain only part of a single day.
  if (!ticks.length && view.length) {
    ticks.push({ index: 0, label: formatDayMonth(view[0].timestamp, locale) });
  }
  return ticks.reverse();
}

/** Evenly-spaced candle indices in [0..length-1], unique and ascending. */
export function dateTickIndices(length: number, count = 7): number[] {
  if (length <= 0) return [];
  if (length <= count) return Array.from({ length }, (_, i) => i);
  const step = (length - 1) / (count - 1);
  return Array.from(
    new Set(Array.from({ length: count }, (_, i) => Math.round(step * i))),
  );
}

export interface RibbonPoint {
  /** Fractional bar index in the visible slice. */
  x: number;
  fast: number;
  slow: number;
}

export interface RibbonSegment {
  side: "bull" | "bear";
  points: RibbonPoint[];
}

/**
 * Split aligned fast/slow EMA slices into contiguous bull (fast >= slow) and
 * bear (fast < slow) polygon segments, inserting linear crossover points so
 * green and red fills meet cleanly with no gap or twist. Pure.
 */
export function buildRibbonSegments(
  fast: (number | null)[],
  slow: (number | null)[],
): RibbonSegment[] {
  const n = Math.min(fast.length, slow.length);
  const segments: RibbonSegment[] = [];
  let current: RibbonSegment | null = null;
  let prev: { i: number; f: number; s: number } | null = null;

  const flush = () => {
    if (current && current.points.length >= 2) segments.push(current);
    current = null;
  };

  for (let i = 0; i < n; i++) {
    const f = fast[i];
    const s = slow[i];
    if (f === null || s === null || !Number.isFinite(f) || !Number.isFinite(s)) {
      flush();
      prev = null;
      continue;
    }

    const side: "bull" | "bear" = f >= s ? "bull" : "bear";
    if (!current || !prev) {
      current = { side, points: [{ x: i, fast: f, slow: s }] };
    } else if (current.side === side) {
      current.points.push({ x: i, fast: f, slow: s });
    } else {
      const prevDiff = prev.f - prev.s;
      const currDiff = f - s;
      const denom = prevDiff - currDiff;
      const t = denom !== 0 ? Math.max(0, Math.min(1, prevDiff / denom)) : 0.5;
      const crossX = prev.i + t;
      const crossVal = prev.f + t * (f - prev.f);
      const crossPt: RibbonPoint = { x: crossX, fast: crossVal, slow: crossVal };
      current.points.push(crossPt);
      flush();
      current = {
        side,
        points: [crossPt, { x: i, fast: f, slow: s }],
      };
    }
    prev = { i, f, s };
  }
  flush();
  return segments;
}

/**
 * Build the geometry + numeric model for the visual trade setup. Pure: covers
 * both candle extremes and every plan level so nothing is clipped, and exposes
 * per-level distance (%) and reward (R) for the numeric panel.
 */
export function buildTradeSetupModel(
  candles: readonly NormalizedYahooCandle[],
  plan: TradingPlan,
  signal: SignalDirection,
  currentPrice: number,
): TradeSetupModel {
  const isShort = signal === "short";
  const risk = Math.abs(plan.entry - plan.stopLoss);
  const ref = currentPrice > 0 ? currentPrice : plan.entry;

  const tps = [plan.takeProfit1, plan.takeProfit2, plan.takeProfit3].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v),
  );

  const pct = (price: number) => (ref > 0 ? ((price - ref) / ref) * 100 : 0);
  const rMult = (price: number) =>
    risk > 0 ? Math.abs(price - plan.entry) / risk : 0;

  const levels: SetupLevel[] = [
    {
      key: "entry",
      labelKey: "entry",
      price: plan.entry,
      pctFromCurrent: pct(plan.entry),
      rMultiple: 0,
      kind: "entry",
    },
    {
      key: "sl",
      labelKey: "stop_loss",
      price: plan.stopLoss,
      pctFromCurrent: pct(plan.stopLoss),
      rMultiple: rMult(plan.stopLoss),
      kind: "risk",
    },
    ...tps.map<SetupLevel>((price, i) => ({
      key: `tp${i + 1}` as LevelKey,
      labelKey: `tp${i + 1}`,
      price,
      pctFromCurrent: pct(price),
      rMultiple: rMult(price),
      kind: "profit",
    })),
  ];

  const levelPrices = levels.map((l) => l.price);

  // Scale to the plan levels + current price + EVERY rendered candle's full
  // high/low. The domain always encloses the whole visible window, so no
  // candle is ever clipped or dropped — closed trades whose saved levels sit
  // in an old price regime still render the full recent window (uniform with
  // open positions), just zoomed out to fit both the candles and the levels.
  const recent = candles.slice(-MAX_CANDLES);
  const highs = [...levelPrices, ref, ...recent.map((c) => c.high)];
  const lows = [...levelPrices, ref, ...recent.map((c) => c.low)];
  let max = Math.max(...highs);
  let min = Math.min(...lows);
  const pad = (max - min) * 0.05 || ref * 0.02 || 1;
  max += pad;
  // Prices can't go negative: when the padded floor undershoots 0 (tiny candle
  // lows against a wide level span), pin it so the axis never shows "$-…".
  min = Math.max(0, min - pad);

  const furthestTp = tps.length ? tps[tps.length - 1] : plan.entry;

  return {
    signal: isShort ? "short" : "long",
    priceMin: min,
    priceMax: max,
    risk,
    entry: plan.entry,
    stopLoss: plan.stopLoss,
    riskReward: plan.riskRewardRatio,
    levels,
    profitZone: { from: plan.entry, to: furthestTp },
    riskZone: { from: plan.entry, to: plan.stopLoss },
  };
}
