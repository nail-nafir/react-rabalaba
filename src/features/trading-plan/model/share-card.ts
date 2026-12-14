import type { TFunction } from "i18next";
import {
  formatPrice,
  formatRatio,
  formatDayMonth,
  formatDateNumeric,
  formatClock,
  formatVolume,
} from "@/lib/formatters";
import { SIGNAL_LABEL_KEYS } from "@/constants";
import {
  calculateEMASeries,
  calculateBollingerBandsSeries,
} from "@/core/engine/indicators";
import type { AssetType } from "@/types/asset";
import type { TrendDirection } from "@/types/market";
import type { NormalizedYahooCandle } from "@/core/market/candles";
import {
  buildRibbonSegments,
  defaultFrame,
  focusPriceDomain,
  niceTicks,
  priceToRatio,
  spreadLabels,
  dateTickIndices,
  mapMarkerToCandle,
  type TradeSetupModel,
  type ChartMarker,
  type RunnerLadder,
  type SetupLevel,
} from "./trade-setup-model";
import {
  calculateStochRSISeries,
  computeEmaRibbon,
  computeKeyLevels,
  isHourlyCandleSeries,
  resampleChartTimeframe,
  type ChartTimeframe,
  type KeyPriceLevel,
} from "./chart-indicators";

export interface ShareCardMeta {
  symbol: string;
  name?: string;
  trend?: TrendDirection;
  strength: number;
  currentPrice: number;
  assetType: AssetType;
  candles: NormalizedYahooCandle[];
  isPosition?: boolean;
  /** A closed position labels the right-hand price as the close price. */
  closed?: boolean;
  /** Why a closed position ended, as an uppercase fragment (e.g. "TP2", "SL"). */
  closeReason?: string;
  entryPrice?: number;
  pnlPct?: number;
  pnlR?: number;
  grade?: string;
  locale?: string;
  /** Entry/close annotations plotted on the candles (journal/position view). */
  markers?: ChartMarker[];
  /** Active chart timeframe, viewport, and overlay toggles matching live view. */
  timeframe?: ChartTimeframe;
  viewport?: { start: number; span: number } | null;
  changePercent?: number;
  runner?: RunnerLadder;
  showRibbon?: boolean;
  showKeyLevels?: boolean;
  showEma20?: boolean;
  showEma50?: boolean;
  showEma200?: boolean;
  showBollingerBands?: boolean;
  showVolume?: boolean;
  showRsi?: boolean;
  showStochRsi?: boolean;
  showZones?: boolean;
  showGrid?: boolean;
}

const SHARE_URL = "https://rabalaba.pages.dev";

/** Short native-share caption for a signal, open position, or closed trade. */
export function buildShareMessage(
  model: Pick<TradeSetupModel, "signal">,
  meta: Pick<ShareCardMeta, "symbol" | "isPosition" | "closed" | "closeReason">,
  t: TFunction,
): string {
  const direction = model.signal.toUpperCase();
  if (!meta.isPosition) {
    return t("dialog.share_message.signal", {
      symbol: meta.symbol,
      direction,
      url: SHARE_URL,
      interpolation: { escapeValue: false },
    });
  }

  if (!meta.closed) {
    return t("dialog.share_message.position_open", {
      symbol: meta.symbol,
      direction,
      url: SHARE_URL,
      interpolation: { escapeValue: false },
    });
  }

  return t("dialog.share_message.position_closed", {
    symbol: meta.symbol,
    result: meta.closeReason ?? t("journal.outcome_closed"),
    url: SHARE_URL,
    interpolation: { escapeValue: false },
  });
}

const W = 1200;
const H = 1040;

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const EMA_FAST_PERIOD = 20;
const EMA_SLOW_PERIOD = 50;
const EMA_MACRO_PERIOD = 200;

const TF_LABEL_KEYS: Record<ChartTimeframe, string> = {
  "1h": "dialog.chart_tf_1h",
  "4h": "dialog.chart_tf_4h",
  "1d": "dialog.chart_tf_1d",
};

/**
 * Theme-aware palette. Hex/rgba values are resolved from `index.css` CSS vars
 * when running in a browser, with crisp fallbacks for headless/SSR contexts.
 */
interface Palette {
  bg: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  mutedBg: string;
  primary: string;
  emerald: string;
  emeraldFill: string;
  emeraldRibbonFill: string;
  emeraldRibbonFast: string;
  emeraldRibbonSlow: string;
  rose: string;
  roseFill: string;
  roseRibbonFill: string;
  roseRibbonFast: string;
  roseRibbonSlow: string;
  amber: string;
  sky: string;
  violet: string;
  chart2: string;
}

const BRAND_PURPLE = "#863bff";

const DARK: Palette = {
  bg: "#0a0a0a",
  card: "#0a0a0a",
  border: "#262626",
  text: "#fafafa",
  muted: "#a2a2a2",
  mutedBg: "#171717",
  primary: BRAND_PURPLE,
  emerald: "#34d399",
  emeraldFill: "rgba(52,211,153,0.09)",
  emeraldRibbonFill: "rgba(52,211,153,0.18)",
  emeraldRibbonFast: "rgba(52,211,153,0.80)",
  emeraldRibbonSlow: "rgba(16,185,129,0.50)",
  rose: "#fb7185",
  roseFill: "rgba(251,113,133,0.09)",
  roseRibbonFill: "rgba(251,113,133,0.18)",
  roseRibbonFast: "rgba(251,113,133,0.80)",
  roseRibbonSlow: "rgba(244,63,94,0.50)",
  amber: "#fbbf24",
  sky: "#38bdf8",
  violet: "#a78bfa",
  chart2: "#60a5fa",
};

const LIGHT: Palette = {
  bg: "#ffffff",
  card: "#ffffff",
  border: "#e4e4e4",
  text: "#0a0a0a",
  muted: "#737373",
  mutedBg: "#f5f5f5",
  primary: BRAND_PURPLE,
  emerald: "#059669",
  emeraldFill: "rgba(16,185,129,0.10)",
  emeraldRibbonFill: "rgba(16,185,129,0.18)",
  emeraldRibbonFast: "rgba(16,185,129,0.80)",
  emeraldRibbonSlow: "rgba(5,150,105,0.45)",
  rose: "#e11d48",
  roseFill: "rgba(244,63,94,0.10)",
  roseRibbonFill: "rgba(244,63,94,0.18)",
  roseRibbonFast: "rgba(244,63,94,0.80)",
  roseRibbonSlow: "rgba(225,29,72,0.45)",
  amber: "#d97706",
  sky: "#0284c7",
  violet: "#7c3aed",
  chart2: "#2563eb",
};

function resolveCssColor(expr: string): string | null {
  if (typeof document === "undefined") return null;
  try {
    const probe = document.createElement("div");
    probe.style.color = expr;
    probe.style.display = "none";
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    if (!resolved) return null;
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return resolved;
    ctx.fillStyle = resolved;
    return ctx.fillStyle as string;
  } catch {
    return null;
  }
}

function getPalette(): Palette {
  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");
  const base = isDark ? DARK : LIGHT;
  if (typeof document === "undefined") return base;
  return {
    ...base,
    bg: resolveCssColor("var(--background)") ?? base.bg,
    card: resolveCssColor("var(--card)") ?? base.card,
    border: resolveCssColor("var(--border)") ?? base.border,
    text: resolveCssColor("var(--foreground)") ?? base.text,
    muted: resolveCssColor("var(--muted-foreground)") ?? base.muted,
    mutedBg: resolveCssColor("var(--muted)") ?? base.mutedBg,
    primary: resolveCssColor("var(--primary)") ?? base.primary,
    chart2: resolveCssColor("var(--chart-2)") ?? base.chart2,
  };
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const n = (v: number) => v.toFixed(1);

function formatGeneratedAt(d: Date): string {
  const ts = d.getTime() / 1000;
  return `${formatDateNumeric(ts)} \u00B7 ${formatClock(ts)}`;
}

/** Approximate display width for an uppercase heading string at 40px bold. */
function measureSymbolWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    if (/[MW]/.test(ch)) w += 35;
    else if (/[IJ1.,:-]/.test(ch)) w += 14;
    else w += 26;
  }
  return w;
}

const nearestIdx = (candles: { timestamp: number }[], ts: number) => {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < candles.length; i++) {
    const dist = Math.abs(candles[i].timestamp - ts);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
};

/**
 * Brand mark from the web header (lucide `Radio` icon — concentric "broadcast"
 * arcs with a center dot). Rendered as inline SVG so the share card can be
 * fully self-contained.
 */
function brandMark(x: number, y: number, size: number, color: string): string {
  const padding = 0.18;
  const inner = size * (1 - padding * 2);
  const scale = inner / 24;
  const offsetX = x + size * padding;
  const offsetY = y + size * padding;
  return `<g transform="translate(${n(offsetX)} ${n(offsetY)}) scale(${scale.toFixed(4)})"><g stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2" fill="${color}"/></g></g>`;
}

interface PillSpec {
  text: string;
  textColor: string;
  fill: string;
  stroke: string;
  dotColor?: string;
}

function renderPill(spec: PillSpec, x: number, y: number, h: number): { html: string; width: number } {
  const extraDot = spec.dotColor ? 14 : 0;
  const width = Math.ceil(spec.text.length * 8.2 + 22 + extraDot);
  const dot = spec.dotColor
    ? `<circle cx="${n(x + 13)}" cy="${n(y + h / 2)}" r="3.5" fill="${spec.dotColor}"/>`
    : "";
  const textX = spec.dotColor ? x + 22 + (width - 22) / 2 - 4 : x + width / 2;
  const html =
    `<rect x="${n(x)}" y="${n(y)}" rx="6" width="${n(width)}" height="${h}" fill="${spec.fill}" stroke="${spec.stroke}" stroke-width="1"/>` +
    dot +
    `<text x="${n(textX)}" y="${n(y + h / 2 + 0.5)}" fill="${spec.textColor}" font-size="12.5" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" letter-spacing="0.04em">${esc(spec.text)}</text>`;
  return { html, width };
}

function trendPrefix(trend: TrendDirection): string {
  if (trend === "bullish") return "▲ ";
  if (trend === "bearish") return "▼ ";
  return "• ";
}

/** Build a standalone, brandable PNG-ready SVG mirroring the live TradeSetupChart & dialog. */
export function buildShareCardSvg(
  model: TradeSetupModel,
  meta: ShareCardMeta,
  t: TFunction,
): string {
  const C = getPalette();
  const isShort = model.signal === "short";
  const accent = isShort ? C.rose : C.emerald;
  const accentFill = isShort ? C.roseFill : C.emeraldFill;

  const showRibbon = meta.showRibbon ?? true;
  const showKeyLevels = meta.showKeyLevels ?? true;
  const showEma20 = meta.showEma20 ?? false;
  const showEma50 = meta.showEma50 ?? false;
  const showEma200 = meta.showEma200 ?? false;
  const showBollingerBands = meta.showBollingerBands ?? false;
  const showVolume = meta.showVolume ?? true;
  const showRsi = meta.showRsi ?? false;
  const showStochRsi = meta.showStochRsi ?? false;
  const showZones = meta.showZones ?? true;
  const showGrid = meta.showGrid ?? true;

  // ── Timeframe & indicator series (matches TradeSetupChart 1:1) ─────────
  const hourlySeries = isHourlyCandleSeries(meta.candles);
  const effectiveTf: ChartTimeframe = hourlySeries
    ? (meta.timeframe ?? "1h")
    : "1h";
  const tfCandles = resampleChartTimeframe(meta.candles, effectiveTf);

  // Runner levels + active stop override (journal engine-v8 view)
  const chartLevels: SetupLevel[] = (() => {
    if (!meta.runner) return model.levels;
    const levels: SetupLevel[] = [
      ...model.levels,
      ...meta.runner.rungs.map<SetupLevel>(({ k, price }) => ({
        key: `tp${k}`,
        labelKey: `tp${k}`,
        price,
        pctFromCurrent: 0,
        rMultiple: 0,
        kind: "profit",
      })),
    ];
    if (meta.runner.stopRung == null) return levels;
    const stopKey =
      meta.runner.stopRung > 0 ? `tp${meta.runner.stopRung}` : "entry";
    const label = t("journal.close_marker_sl_at", {
      level:
        meta.runner.stopRung > 0
          ? `TP${meta.runner.stopRung}`
          : t("journal.entry_marker"),
    });
    return levels
      .filter((lvl) => lvl.key !== "sl")
      .map((lvl) =>
        lvl.key === stopKey ? { ...lvl, kind: "risk", label } : lvl,
      );
  })();

  const ribbon = computeEmaRibbon(tfCandles);
  const keyLevels: KeyPriceLevel[] = showKeyLevels
    ? computeKeyLevels(meta.candles)
    : [];

  const closes = tfCandles.map((c) => c.close);
  const emaFast = showEma20 ? calculateEMASeries(closes, EMA_FAST_PERIOD) : [];
  const emaSlow = showEma50 ? calculateEMASeries(closes, EMA_SLOW_PERIOD) : [];
  const emaMacro = showEma200
    ? calculateEMASeries(closes, EMA_MACRO_PERIOD)
    : [];
  const bb = showBollingerBands
    ? calculateBollingerBandsSeries(closes, 20, 2)
    : null;
  const hasOscPane = showRsi || showStochRsi;
  const oscSeries = hasOscPane
    ? calculateStochRSISeries(closes, 14, 14, 3, 3)
    : null;

  // ── Visible candle window (matches active viewport or web defaultFrame) ─
  const focus = (() => {
    const entry = meta.markers?.find((m) => m.kind === "entry");
    const close = meta.markers?.find((m) => m.kind === "close");
    if (!entry || !close || tfCandles.length === 0) return null;
    const lo = tfCandles[0].timestamp;
    const hi = tfCandles[tfCandles.length - 1].timestamp;
    return entry.timestamp >= lo && close.timestamp <= hi
      ? {
          entryIdx: nearestIdx(tfCandles, entry.timestamp),
          closeIdx: nearestIdx(tfCandles, close.timestamp),
        }
      : null;
  })();

  const vp = (() => {
    const len = tfCandles.length;
    if (len === 0) return { start: 0, span: 0 };
    if (meta.viewport && meta.viewport.span > 0) {
      const span = Math.min(Math.max(meta.viewport.span, Math.min(12, len)), len);
      const start = Math.min(Math.max(meta.viewport.start, 0), len - span);
      return { start, span };
    }
    return defaultFrame(len, 140, focus);
  })();

  const view = tfCandles.slice(vp.start, vp.start + vp.span);
  const lastCandle = tfCandles.at(-1) ?? null;

  const visibleRibbonFast = ribbon.fast.slice(vp.start, vp.start + vp.span);
  const visibleRibbonSlow = ribbon.slow.slice(vp.start, vp.start + vp.span);
  const visibleEmaFast = showEma20
    ? emaFast
        .slice(vp.start, vp.start + vp.span)
        .map((v, idx) =>
          vp.start + idx >= Math.min(EMA_FAST_PERIOD - 1, tfCandles.length - 1)
            ? v
            : null,
        )
    : [];
  const visibleEmaSlow = showEma50
    ? emaSlow
        .slice(vp.start, vp.start + vp.span)
        .map((v, idx) =>
          vp.start + idx >= Math.min(EMA_SLOW_PERIOD - 1, tfCandles.length - 1)
            ? v
            : null,
        )
    : [];
  const visibleEmaMacro = showEma200
    ? emaMacro
        .slice(vp.start, vp.start + vp.span)
        .map((v, idx) => (vp.start + idx >= EMA_MACRO_PERIOD - 1 ? v : null))
    : [];
  const visibleBbUpper = bb ? bb.upper.slice(vp.start, vp.start + vp.span) : [];
  const visibleBbLower = bb ? bb.lower.slice(vp.start, vp.start + vp.span) : [];
  const visibleOscRsi = oscSeries
    ? oscSeries.rsi.slice(vp.start, vp.start + vp.span)
    : [];
  const visibleOscK = oscSeries
    ? oscSeries.k.slice(vp.start, vp.start + vp.span)
    : [];
  const visibleOscD = oscSeries
    ? oscSeries.d.slice(vp.start, vp.start + vp.span)
    : [];

  // Active overlay legend items for latest visible candle
  const lastIdx = view.length - 1;
  const legendFast = lastIdx >= 0 ? visibleRibbonFast[lastIdx] : null;
  const legendSlow = lastIdx >= 0 ? visibleRibbonSlow[lastIdx] : null;
  const legendEma20 = lastIdx >= 0 ? (visibleEmaFast[lastIdx] ?? null) : null;
  const legendEma50 = lastIdx >= 0 ? (visibleEmaSlow[lastIdx] ?? null) : null;
  const legendEma200 = lastIdx >= 0 ? (visibleEmaMacro[lastIdx] ?? null) : null;
  const legendBbUpper = lastIdx >= 0 ? (visibleBbUpper[lastIdx] ?? null) : null;
  const legendBbLower = lastIdx >= 0 ? (visibleBbLower[lastIdx] ?? null) : null;
  const legendRsi = lastIdx >= 0 ? (visibleOscRsi[lastIdx] ?? null) : null;
  const legendStochK = lastIdx >= 0 ? (visibleOscK[lastIdx] ?? null) : null;
  const legendStochD = lastIdx >= 0 ? (visibleOscD[lastIdx] ?? null) : null;

  const activeOverlayItems: Array<{ label: string; value: string; color: string }> = [];
  if (showRibbon && legendFast !== null && legendSlow !== null) {
    activeOverlayItems.push({
      label: "EMA 12/25",
      value: `${formatPrice(legendFast, meta.assetType)} / ${formatPrice(legendSlow, meta.assetType)}`,
      color: legendFast >= legendSlow ? C.emerald : C.rose,
    });
  }
  if (showEma20 && legendEma20 !== null) {
    activeOverlayItems.push({
      label: "EMA 20",
      value: formatPrice(legendEma20, meta.assetType),
      color: C.chart2,
    });
  }
  if (showEma50 && legendEma50 !== null) {
    activeOverlayItems.push({
      label: "EMA 50",
      value: formatPrice(legendEma50, meta.assetType),
      color: C.amber,
    });
  }
  if (showEma200 && legendEma200 !== null) {
    activeOverlayItems.push({
      label: "EMA 200",
      value: formatPrice(legendEma200, meta.assetType),
      color: C.text,
    });
  }
  if (showBollingerBands && legendBbUpper !== null && legendBbLower !== null) {
    activeOverlayItems.push({
      label: "BB(20,2)",
      value: `${formatPrice(legendBbUpper, meta.assetType)} / ${formatPrice(legendBbLower, meta.assetType)}`,
      color: C.sky,
    });
  }

  // ── Chart Panel Geometry ───────────────────────────────────────────────
  const px0 = 56;
  const px1 = W - 56;
  const panelY = 302;
  const panelH = 526;
  const legendH = view.length > 0 ? (activeOverlayItems.length > 0 ? 58 : 36) : 0;
  const legendBottomY = panelY + legendH;

  const left = px0 + 18;
  const right = px1 - 14;
  const top = legendBottomY + 14;
  const axisB = 24;
  const totalPlotH = Math.max(160, panelY + panelH - 10 - axisB - top);
  const paneGap = hasOscPane ? 14 : 0;
  const oscH = hasOscPane ? Math.max(92, Math.round(totalPlotH * 0.27)) : 0;
  const chartH = Math.max(120, totalPlotH - oscH - paneGap);
  const chartBottom = top + chartH;
  const oscTop = chartBottom + paneGap;
  const oscBottom = oscTop + oscH;
  const fullPlotBottom = hasOscPane ? oscBottom : chartBottom;

  // Pill metrics matching live chart right-axis pills
  const PILL_H = 22;
  const CELL_PAD = 14;
  const EMPH_W = 8.4;
  const NORM_W = 7.6;
  const pillCellW = (text: string, emphasis = false) =>
    text.length * (emphasis ? EMPH_W : NORM_W) + CELL_PAD;
  const pillText = (lvl: SetupLevel) => lvl.label ?? lvl.key.toUpperCase();

  const sampleLastW = lastCandle
    ? pillCellW(formatPrice(lastCandle.close, meta.assetType))
    : 64;
  const planWidths = chartLevels.map(
    (l) =>
      pillCellW(pillText(l), true) +
      pillCellW(formatPrice(l.price, meta.assetType)),
  );
  const keyWidths = keyLevels.map(
    (k) =>
      pillCellW(k.label, true) +
      pillCellW(formatPrice(k.price, meta.assetType)),
  );
  const axisW = Math.max(76, sampleLastW, ...planWidths, ...keyWidths) + 10;
  const projX = right - axisW;

  // Focused price domain (candles + active price overlays + trade levels)
  const visibleOverlayValues = [
    ...(showRibbon ? visibleRibbonFast : []),
    ...(showRibbon ? visibleRibbonSlow : []),
    ...(showEma20 ? visibleEmaFast : []),
    ...(showEma50 ? visibleEmaSlow : []),
    ...(showEma200 ? visibleEmaMacro : []),
    ...(showBollingerBands ? visibleBbUpper : []),
    ...(showBollingerBands ? visibleBbLower : []),
  ].filter((v): v is number => v !== null && Number.isFinite(v));

  const priceDomain = focusPriceDomain(
    [...view.flatMap((c) => [c.high, c.low]), ...visibleOverlayValues],
    chartLevels.map((lvl) => lvl.price),
    (PILL_H + 3) / chartH,
    lastCandle?.close,
  );

  const y = (price: number) =>
    top + (1 - priceToRatio(price, priceDomain.min, priceDomain.max)) * chartH;

  const slot = view.length > 0 ? (projX - left) / view.length : 0;
  const xAt = (idx: number) => left + (idx + 0.5) * slot;

  const linePath = (
    values: (number | null)[],
    yMapper: (v: number) => number,
  ) => {
    let path = "";
    let penDown = false;
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      if (value === null || !Number.isFinite(value)) {
        penDown = false;
        continue;
      }
      path += `${penDown ? " L" : "M"}${n(xAt(i))} ${n(yMapper(value))}`;
      penDown = true;
    }
    return path;
  };

  // ── Collision-free Right Axis Labels (spreadLabels + filtered niceTicks) ─
  const pinY = (above: number, below: number) => {
    const stackIdx =
      above >= 0
        ? priceDomain.pinnedAbove.length - 1 - above
        : priceDomain.pinnedBelow.length - 1 - below;
    const stack = stackIdx * (PILL_H + 3) + 3 + PILL_H / 2;
    return above >= 0 ? top + stack : chartBottom - stack;
  };

  const levelMarks = chartLevels.flatMap((lvl) => {
    const above = priceDomain.pinnedAbove.indexOf(lvl.price);
    const below = priceDomain.pinnedBelow.indexOf(lvl.price);
    const pinned = above >= 0 || below >= 0;
    if (!pinned && (lvl.price < priceDomain.lo || lvl.price > priceDomain.hi)) {
      return [];
    }
    const lineY = pinned ? null : y(lvl.price);
    return [
      { lvl, lineY, pillY: lineY ?? pinY(above, below), dir: above >= 0 ? -1 : 1 },
    ];
  });

  const visibleKeyLevels = keyLevels
    .filter(
      (kl) => kl.price >= priceDomain.min && kl.price <= priceDomain.max,
    )
    .map((kl) => ({ kl, lineY: y(kl.price) }));

  const lastAbove = lastCandle
    ? priceDomain.pinnedAbove.lastIndexOf(lastCandle.close)
    : -1;
  const lastBelow = lastCandle
    ? priceDomain.pinnedBelow.lastIndexOf(lastCandle.close)
    : -1;
  const lastPinned = lastAbove >= 0 || lastBelow >= 0;
  const lastY = !lastCandle
    ? null
    : lastPinned
      ? pinY(lastAbove, lastBelow)
      : y(lastCandle.close);

  const pillYs = spreadLabels(
    [
      ...levelMarks.map((m) => m.pillY),
      ...visibleKeyLevels.map((k) => k.lineY),
      ...(lastY === null ? [] : [lastY]),
    ],
    PILL_H + 3,
    top + PILL_H / 2,
    chartBottom - PILL_H / 2,
  );

  // ── Helper: Two-cell right-axis pill ([KEY | PRICE]) ───────────────────
  const renderAxisPill = (
    key: string,
    price: string,
    cy: number,
    col: string,
    opacity = 0.95,
  ) => {
    const keyW = pillCellW(key, true);
    const priceW = pillCellW(price, false);
    const bw = keyW + priceW;
    const bx = right - bw;
    const by = cy - PILL_H / 2;
    const divX = bx + keyW;
    return (
      `<rect x="${n(bx)}" y="${n(by)}" width="${n(bw)}" height="${PILL_H}" rx="4" fill="${C.card}" stroke="${col}" stroke-width="1" opacity="${opacity}"/>` +
      `<text x="${n(bx + keyW / 2)}" y="${n(cy)}" fill="${col}" font-size="12" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" letter-spacing="0.04em">${esc(key)}</text>` +
      `<line x1="${n(divX)}" y1="${n(by + 4)}" x2="${n(divX)}" y2="${n(by + PILL_H - 4)}" stroke="${col}" stroke-width="1" opacity="0.45"/>` +
      `<text x="${n(divX + priceW / 2)}" y="${n(cy)}" fill="${col}" font-size="13" font-weight="600" text-anchor="middle" dominant-baseline="central" font-family="${FONT}">${esc(price)}</text>`
    );
  };

  // ── Layer 1: OHLCV + Active Overlays Legend Strip ──────────────────────
  const legendSvg = (() => {
    if (!view.length) return "";
    const c = view[view.length - 1];
    const up = c.close >= c.open;
    const dir = up ? C.emerald : C.rose;
    const chg = c.open !== 0 ? ((c.close - c.open) / c.open) * 100 : 0;
    const vol = c.volume > 0 ? formatVolume(c.volume) : "—";
    const stat = (label: string, value: string, fill: string, dx = 16) =>
      `<tspan dx="${dx}" fill="${C.muted}">${esc(label)}</tspan><tspan dx="5" fill="${fill}" font-weight="600">${esc(value)}</tspan>`;
    const row1 =
      `<text x="${left}" y="${panelY + 19}" font-family="${FONT}" font-size="13.5" dominant-baseline="central">` +
      `<tspan fill="${C.muted}">${esc(t("dialog.ohlc_open"))}</tspan><tspan dx="5" fill="${C.text}" font-weight="600">${esc(formatPrice(c.open, meta.assetType))}</tspan>` +
      stat(t("dialog.ohlc_high"), formatPrice(c.high, meta.assetType), C.emerald) +
      stat(t("dialog.ohlc_low"), formatPrice(c.low, meta.assetType), C.rose) +
      stat(t("dialog.ohlc_close"), formatPrice(c.close, meta.assetType), dir) +
      `<tspan dx="16" fill="${dir}" font-weight="700">${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%</tspan>` +
      stat(t("table.volume").toUpperCase(), vol, C.text) +
      `</text>`;
    const row2 =
      activeOverlayItems.length > 0
        ? `<text x="${left}" y="${panelY + 42}" font-family="${FONT}" font-size="12" dominant-baseline="central">` +
          activeOverlayItems
            .map(
              (item, idx) =>
                `<tspan${idx > 0 ? ' dx="18"' : ""} fill="${C.muted}">${esc(item.label)}</tspan><tspan dx="5" fill="${item.color}" font-weight="700">${esc(item.value)}</tspan>`,
            )
            .join("") +
          `</text>`
        : "";
    const divider = `<line x1="${px0}" y1="${legendBottomY}" x2="${px1}" y2="${legendBottomY}" stroke="${C.border}" stroke-width="1" opacity="0.6"/>`;
    return `${row1}${row2}${divider}`;
  })();

  // ── Layer 2: Watermark ─────────────────────────────────────────────────
  const watermarkSvg = `<text x="${n((left + projX) / 2)}" y="${n(top + chartH / 2)}" fill="${C.text}" opacity="0.07" font-size="66" font-weight="900" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" letter-spacing="0.02em">RABALABA</text>`;

  // ── Layer 3: Price Axis (filtered against pills) & Date Axis ───────────
  const priceAxisSvg = niceTicks(
    priceDomain.min,
    priceDomain.max,
    Math.max(4, Math.round(chartH / 65)),
  )
    .filter(
      (p) =>
        (p >= priceDomain.lo || !priceDomain.pinnedBelow.length) &&
        (p <= priceDomain.hi || !priceDomain.pinnedAbove.length) &&
        pillYs.every((py) => Math.abs(y(p) - py) > PILL_H / 2 + 3),
    )
    .map((p) => {
      const py = y(p);
      const grid = showGrid
        ? `<line x1="${left}" y1="${n(py)}" x2="${n(projX)}" y2="${n(py)}" stroke="${C.border}" stroke-width="1" stroke-dasharray="2 3" opacity="0.45"/>`
        : "";
      const txt = `<text x="${n(projX + 8)}" y="${n(py)}" fill="${C.muted}" font-size="12.5" text-anchor="start" dominant-baseline="central" font-family="${FONT}">${esc(formatPrice(p, meta.assetType))}</text>`;
      return `${grid}${txt}`;
    })
    .join("");

  const dateAxisSvg = view.length
    ? dateTickIndices(view.length, Math.max(2, Math.floor((projX - left) / 100)))
        .map((idx, i, arr) => {
          const cx = xAt(idx);
          const anchor =
            i === 0 ? "start" : i === arr.length - 1 ? "end" : "middle";
          const grid = showGrid
            ? `<line x1="${n(cx)}" y1="${top}" x2="${n(cx)}" y2="${fullPlotBottom}" stroke="${C.border}" stroke-width="1" stroke-dasharray="2 3" opacity="0.45"/>`
            : "";
          const txt = `<text x="${n(cx)}" y="${fullPlotBottom + 16}" fill="${C.muted}" font-size="12.5" text-anchor="${anchor}" font-family="${FONT}">${esc(formatDayMonth(view[idx].timestamp, meta.locale))}</text>`;
          return `${grid}${txt}`;
        })
        .join("")
    : "";

  const rightDividerSvg = `<line x1="${n(projX)}" y1="${top}" x2="${n(projX)}" y2="${fullPlotBottom}" stroke="${C.border}" stroke-width="1" opacity="0.5"/>`;

  // ── Layer 4: Profit / Risk Zone Shading ────────────────────────────────
  const zoneRect = (from: number, to: number, fill: string) => {
    const yt = Math.min(y(from), y(to));
    const h = Math.abs(y(from) - y(to));
    return `<rect x="${left}" y="${n(yt)}" width="${n(projX - left)}" height="${n(h)}" fill="${fill}"/>`;
  };
  const zonesSvg = showZones
    ? zoneRect(
        model.profitZone.from,
        meta.runner?.rungs.at(-1)?.price ?? model.profitZone.to,
        C.emeraldFill,
      ) +
      (meta.runner?.stopRung == null
        ? zoneRect(model.riskZone.from, model.riskZone.to, C.roseFill)
        : "")
    : "";

  // ── Layer 5: Volume Bars ───────────────────────────────────────────────
  const volumeSvg = (() => {
    if (!showVolume || view.length === 0) return "";
    let maxVol = 0;
    for (let i = 0; i < view.length; i++) {
      const v = view[i].volume ?? 0;
      if (v > maxVol) maxVol = v;
    }
    if (maxVol <= 0) return "";
    const bw = Math.max(1.5, slot * 0.64);
    return view
      .map((c, i) => {
        const vol = c.volume ?? 0;
        if (vol <= 0) return "";
        const bh = (vol / maxVol) * (chartH * 0.18);
        const col = c.close >= c.open ? C.emerald : C.rose;
        return `<rect x="${n(xAt(i) - bw / 2)}" y="${n(chartBottom - bh)}" width="${n(bw)}" height="${n(bh)}" fill="${col}" opacity="0.22"/>`;
      })
      .join("");
  })();

  // ── Layer 6: Tradoor EMA 12/25 Ribbon ──────────────────────────────────
  const ribbonSvg = (() => {
    if (!showRibbon || slot <= 0) return "";
    return buildRibbonSegments(visibleRibbonFast, visibleRibbonSlow)
      .map((seg) => {
        let topP = "";
        let botP = "";
        let fastEdge = "";
        let slowEdge = "";
        for (let i = 0; i < seg.points.length; i++) {
          const pt = seg.points[i];
          const px = n(left + (pt.x + 0.5) * slot);
          const yf = n(y(pt.fast));
          const ys = n(y(pt.slow));
          topP += `${i === 0 ? "M" : " L"}${px} ${yf}`;
          botP = ` L${px} ${ys}` + botP;
          fastEdge += `${i === 0 ? "M" : " L"}${px} ${yf}`;
          slowEdge += `${i === 0 ? "M" : " L"}${px} ${ys}`;
        }
        const isBull = seg.side === "bull";
        return (
          `<path d="${topP}${botP} Z" fill="${isBull ? C.emeraldRibbonFill : C.roseRibbonFill}"/>` +
          `<path d="${fastEdge}" fill="none" stroke="${isBull ? C.emeraldRibbonFast : C.roseRibbonFast}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<path d="${slowEdge}" fill="none" stroke="${isBull ? C.emeraldRibbonSlow : C.roseRibbonSlow}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`
        );
      })
      .join("");
  })();

  // ── Layer 7: Optional Bollinger Bands ──────────────────────────────────
  const bbSvg = (() => {
    if (!showBollingerBands || !bb) return "";
    let topPath = "";
    let botPath = "";
    for (let i = 0; i < visibleBbUpper.length; i++) {
      const u = visibleBbUpper[i];
      const l = visibleBbLower[i];
      if (u === null || l === null || !Number.isFinite(u) || !Number.isFinite(l))
        continue;
      const px = n(xAt(i));
      topPath += `${topPath ? " L" : "M"}${px} ${n(y(u))}`;
      botPath = ` L${px} ${n(y(l))}` + botPath;
    }
    const channel = topPath
      ? `<path d="${topPath}${botPath} Z" fill="${C.sky}" opacity="0.10"/>`
      : "";
    const upperPath = linePath(visibleBbUpper, y);
    const lowerPath = linePath(visibleBbLower, y);
    return (
      channel +
      (upperPath
        ? `<path d="${upperPath}" fill="none" stroke="${C.sky}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>`
        : "") +
      (lowerPath
        ? `<path d="${lowerPath}" fill="none" stroke="${C.sky}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.65"/>`
        : "")
    );
  })();

  // ── Layer 8: Candlesticks ──────────────────────────────────────────────
  const candlesSvg = view
    .map((c, i) => {
      const cx = xAt(i);
      const up = c.close >= c.open;
      const col = up ? C.emerald : C.rose;
      const yo = y(c.open);
      const yc = y(c.close);
      const bt = Math.min(yo, yc);
      const bh = Math.max(1.2, Math.abs(yo - yc));
      const bw = Math.max(1.5, slot * 0.64);
      return `<line x1="${n(cx)}" y1="${n(y(c.high))}" x2="${n(cx)}" y2="${n(y(c.low))}" stroke="${col}" stroke-width="1.3"/><rect x="${n(cx - bw / 2)}" y="${n(bt)}" width="${n(bw)}" height="${n(bh)}" rx="0.6" fill="${col}"/>`;
    })
    .join("");

  // ── Layer 9: Optional EMA 20 / 50 / 200 ────────────────────────────────
  const extraEmaSvg =
    (showEma20
      ? (() => {
          const d = linePath(visibleEmaFast, y);
          return d
            ? `<path d="${d}" fill="none" stroke="${C.chart2}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
            : "";
        })()
      : "") +
    (showEma50
      ? (() => {
          const d = linePath(visibleEmaSlow, y);
          return d
            ? `<path d="${d}" fill="none" stroke="${C.amber}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
            : "";
        })()
      : "") +
    (showEma200
      ? (() => {
          const d = linePath(visibleEmaMacro, y);
          return d
            ? `<path d="${d}" fill="none" stroke="${C.text}" stroke-width="1.8" opacity="0.85" stroke-linecap="round" stroke-linejoin="round"/>`
            : "";
        })()
      : "");

  // ── Layer 10: Osiris Key Structural Levels (dmax/dmin/wmax/wmin) ───────
  const keyLevelsSvg = visibleKeyLevels
    .map(({ kl, lineY }, idx) => {
      const py = pillYs[levelMarks.length + idx];
      const col = kl.kind === "high" ? C.amber : C.sky;
      const dash = kl.horizon === "week" ? "6 4" : "2 3";
      return (
        `<line x1="${left}" y1="${n(lineY)}" x2="${n(projX)}" y2="${n(lineY)}" stroke="${col}" stroke-width="1.1" stroke-dasharray="${dash}" opacity="0.6"/>` +
        renderAxisPill(kl.label, formatPrice(kl.price, meta.assetType), py, col, 0.9)
      );
    })
    .join("");

  // ── Layer 11: Trade Plan Levels + Right-Axis Pills ─────────────────────
  const levelsSvg = levelMarks
    .map(({ lvl, lineY, dir }, i) => {
      const py = pillYs[i];
      const col =
        lvl.kind === "risk"
          ? C.rose
          : lvl.kind === "profit"
            ? C.emerald
            : C.muted;
      const dash = lvl.kind === "entry" ? "" : `stroke-dasharray="5 4"`;
      const key = pillText(lvl);
      const price = formatPrice(lvl.price, meta.assetType);
      const bw = pillCellW(key, true) + pillCellW(price, false);
      const bx = right - bw;

      const guide =
        lineY === null
          ? `<polygon points="${n(bx - 8)},${n(py + dir * 4.5)} ${n(bx - 12.5)},${n(py - dir * 3.5)} ${n(bx - 3.5)},${n(py - dir * 3.5)}" fill="${col}"/>`
          : `<line x1="${left}" y1="${n(lineY)}" x2="${n(projX)}" y2="${n(lineY)}" stroke="${col}" stroke-width="1.3" ${dash} opacity="0.88"/>`;
      return `${guide}${renderAxisPill(key, price, py, col, 0.95)}`;
    })
    .join("");

  // ── Layer 12: Entry / Close Markers (Journal) ──────────────────────────
  const mGeo = (
    meta.markers && view.length ? mapMarkerToCandle(meta.markers, view) : []
  ).map((m) => ({
    ...m,
    cx: m.outOfRange
      ? m.edge === "start"
        ? left
        : projX
      : xAt(m.candleIndex),
    py: y(m.price),
  }));
  const markerOrder = [...mGeo.map((mk, idx) => ({ idx, py: mk.py }))]
    .sort((a, b) => a.py - b.py || a.idx - b.idx)
    .map((e) => e.idx);
  const markerLabelAbove = (idx: number) =>
    mGeo.length > 1 && markerOrder.indexOf(idx) < mGeo.length / 2;
  const PILL_H_M = 22;
  const arrowH = 9;
  const arrowHalf = 6;
  const clampCy = (v: number) =>
    Math.min(chartBottom - PILL_H_M / 2, Math.max(top + PILL_H_M / 2, v));
  const markersSvg = mGeo
    .map((m, i) => {
      const col =
        m.kind === "entry"
          ? C.muted
          : m.outcome === "loss"
            ? C.rose
            : m.outcome === "profit"
              ? C.emerald
              : C.muted;
      const word = (
        m.label ??
        (m.kind === "entry"
          ? t("journal.entry_marker")
          : t("journal.close_marker"))
      ).toUpperCase();
      const bw = pillCellW(word, true);
      const pill = (bx: number, cy: number) =>
        `<rect x="${n(bx)}" y="${n(cy - PILL_H_M / 2)}" width="${n(bw)}" height="${PILL_H_M}" rx="4" fill="${C.card}" stroke="${col}" stroke-width="1"/>` +
        `<text x="${n(bx + bw / 2)}" y="${n(cy)}" fill="${col}" font-size="12" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" letter-spacing="0.04em">${esc(word)}</text>`;

      if (m.outOfRange) {
        const atStart = m.edge === "start";
        const baseX = atStart ? m.cx + arrowH : m.cx - arrowH;
        const chevron = `${n(m.cx)},${n(m.py)} ${n(baseX)},${n(m.py - arrowHalf)} ${n(baseX)},${n(m.py + arrowHalf)}`;
        const above = markerLabelAbove(i);
        const labelCy = clampCy(
          above ? m.py - PILL_H_M / 2 - 5 : m.py + PILL_H_M / 2 + 5,
        );
        const labelX = atStart ? left : projX - bw;
        const nearY = above ? labelCy + PILL_H_M / 2 : labelCy - PILL_H_M / 2;
        return (
          `<line x1="${n(m.cx)}" y1="${n(m.py)}" x2="${n(baseX)}" y2="${n(m.py)}" stroke="${col}" stroke-width="1" stroke-dasharray="3 2" opacity="0.6"/>` +
          `<line x1="${n(m.cx)}" y1="${n(m.py)}" x2="${n(m.cx)}" y2="${n(nearY)}" stroke="${col}" stroke-width="1" opacity="0.6"/>` +
          `<polygon points="${chevron}" fill="${col}"/>` +
          pill(labelX, labelCy)
        );
      }

      const pointsUp = !markerLabelAbove(i);
      const baseY = pointsUp ? m.py + arrowH : m.py - arrowH;
      const tri = `${n(m.cx)},${n(m.py)} ${n(m.cx - arrowHalf)},${n(baseY)} ${n(m.cx + arrowHalf)},${n(baseY)}`;
      const gap = 5;
      const labelCy = clampCy(
        pointsUp ? baseY + gap + PILL_H_M / 2 : baseY - gap - PILL_H_M / 2,
      );
      const labelX = Math.min(projX - bw, Math.max(left, m.cx - bw / 2));
      const nearY = pointsUp ? labelCy - PILL_H_M / 2 : labelCy + PILL_H_M / 2;
      return (
        `<line x1="${n(m.cx)}" y1="${n(m.py)}" x2="${n(m.cx)}" y2="${n(nearY)}" stroke="${col}" stroke-width="1" opacity="0.6"/>` +
        `<polygon points="${tri}" fill="${col}"/>` +
        pill(labelX, labelCy)
      );
    })
    .join("");

  // ── Layer 13: Tradoor BULL / BEAR Crossover Badges ─────────────────────
  const flipsSvg = (() => {
    if (!showRibbon || slot <= 0) return "";
    const inView = ribbon.flips.filter(
      (f) => f.index >= vp.start && f.index < vp.start + vp.span,
    );
    const kept: Array<{ side: "bull" | "bear"; cx: number; anchorY: number }> = [];
    let lastBullX = Infinity;
    let lastBearX = Infinity;
    for (let i = inView.length - 1; i >= 0; i--) {
      const f = inView[i];
      const localIdx = f.index - vp.start;
      const bar = view[localIdx];
      if (!bar) continue;
      const cx = xAt(localIdx);
      if (f.side === "bull") {
        if (Math.abs(lastBullX - cx) < 62) continue;
        lastBullX = cx;
        kept.push({
          side: "bull",
          cx,
          anchorY: Math.min(chartBottom - 34, y(bar.low) + 5),
        });
      } else {
        if (Math.abs(lastBearX - cx) < 62) continue;
        lastBearX = cx;
        kept.push({
          side: "bear",
          cx,
          anchorY: Math.max(top + 34, y(bar.high) - 5),
        });
      }
    }
    const pillW = 54;
    const pillH = 23;
    const triH = 7;
    const gap = 2;
    return kept
      .map((flip) => {
        const isBull = flip.side === "bull";
        const col = isBull ? C.emerald : C.rose;
        const tri = isBull
          ? `${n(flip.cx)},${n(flip.anchorY)} ${n(flip.cx - 5.5)},${n(flip.anchorY + triH)} ${n(flip.cx + 5.5)},${n(flip.anchorY + triH)}`
          : `${n(flip.cx)},${n(flip.anchorY)} ${n(flip.cx - 5.5)},${n(flip.anchorY - triH)} ${n(flip.cx + 5.5)},${n(flip.anchorY - triH)}`;
        const pillX = Math.min(
          projX - pillW - 3,
          Math.max(left + 3, flip.cx - pillW / 2),
        );
        const pillY = isBull
          ? flip.anchorY + triH + gap
          : flip.anchorY - triH - gap - pillH;
        return (
          `<polygon points="${tri}" fill="${col}" stroke="${C.card}" stroke-width="0.9"/>` +
          `<rect x="${n(pillX)}" y="${n(pillY)}" width="${pillW}" height="${pillH}" rx="4.5" fill="${col}" stroke="${C.card}" stroke-width="1.4"/>` +
          `<text x="${n(pillX + pillW / 2)}" y="${n(pillY + pillH / 2 + 0.5)}" fill="${C.bg}" font-size="13" font-weight="800" text-anchor="middle" dominant-baseline="central" font-family="${FONT}" letter-spacing="0.05em">${isBull ? "BULL" : "BEAR"}</text>`
        );
      })
      .join("");
  })();

  // ── Layer 14: Solid Last-Price Pill & Dotted Guide ─────────────────────
  const lastPriceSvg = (() => {
    if (!lastCandle || lastY === null) return "";
    const py = pillYs[levelMarks.length + visibleKeyLevels.length];
    const text = formatPrice(lastCandle.close, meta.assetType);
    const w = pillCellW(text, false);
    const bx = right - w;
    const dir = lastAbove >= 0 ? -1 : 1;
    const col = lastCandle.close >= lastCandle.open ? C.emerald : C.rose;
    const guide = lastPinned
      ? `<polygon points="${n(bx - 8)},${n(py + dir * 4.5)} ${n(bx - 12.5)},${n(py - dir * 3.5)} ${n(bx - 3.5)},${n(py - dir * 3.5)}" fill="${col}"/>`
      : `<line x1="${left}" y1="${n(lastY)}" x2="${n(projX)}" y2="${n(lastY)}" stroke="${col}" stroke-width="1.1" stroke-dasharray="1 3"/>`;
    return (
      guide +
      `<rect x="${n(bx)}" y="${n(py - PILL_H / 2)}" width="${n(w)}" height="${PILL_H}" rx="4" fill="${col}"/>` +
      `<text x="${n(right - w / 2)}" y="${n(py)}" fill="${C.bg}" font-size="13" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="${FONT}">${esc(text)}</text>`
    );
  })();

  // ── Layer 15: Dedicated Lower Oscillator Sub-Pane (RSI / StochRSI) ─────
  const oscPaneSvg = (() => {
    if (!hasOscPane) return "";
    const oscPadTop = 18;
    const oscPadBottom = 8;
    const oscInnerH = Math.max(30, oscH - oscPadTop - oscPadBottom);
    const oscY = (val: number) =>
      oscTop +
      oscPadTop +
      (1 - Math.max(0, Math.min(100, val)) / 100) * oscInnerH;

    const rsiPath = showRsi ? linePath(visibleOscRsi, oscY) : "";
    const kPath = showStochRsi ? linePath(visibleOscK, oscY) : "";
    const dPath = showStochRsi ? linePath(visibleOscD, oscY) : "";

    const refs = (
      [
        [80, C.rose, "80", 0.45],
        [50, C.border, "50", 0.8],
        [20, C.emerald, "20", 0.45],
      ] as const
    )
      .map(
        ([lvl, stroke, label, op]) =>
          `<line x1="${left}" y1="${n(oscY(lvl))}" x2="${n(projX)}" y2="${n(oscY(lvl))}" stroke="${stroke}" stroke-width="1" stroke-dasharray="${lvl === 50 ? "1 3" : "3 3"}" opacity="${op}"/>` +
          (lvl !== 50
            ? `<text x="${n(projX + 8)}" y="${n(oscY(lvl))}" fill="${C.muted}" font-size="11" dominant-baseline="central" font-family="${FONT}" opacity="0.75">${label}</text>`
            : ""),
      )
      .join("");

    const oscPills: Array<{ value: number; bg: string; fg: string }> = [];
    if (showRsi && legendRsi !== null) {
      oscPills.push({ value: legendRsi, bg: C.sky, fg: C.bg });
    }
    if (showStochRsi && legendStochK !== null) {
      oscPills.push({ value: legendStochK, bg: C.violet, fg: C.bg });
    }
    if (showStochRsi && legendStochD !== null) {
      oscPills.push({ value: legendStochD, bg: C.amber, fg: "#09090b" });
    }
    const oscPillYs = spreadLabels(
      oscPills.map((item) => oscY(item.value)),
      17,
      oscTop + 10,
      oscBottom - 9,
    );
    const oscPillsSvg = oscPills
      .map((item, idx) => {
        const txt = item.value.toFixed(1);
        const pw = Math.max(42, txt.length * 7.5 + 12);
        const px = right - pw;
        const cy = oscPillYs[idx];
        return (
          `<rect x="${n(px)}" y="${n(cy - 8)}" width="${n(pw)}" height="16" rx="3" fill="${item.bg}"/>` +
          `<text x="${n(px + pw / 2)}" y="${n(cy)}" fill="${item.fg}" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="${FONT}">${txt}</text>`
        );
      })
      .join("");

    const oscLegend =
      `<text x="${left + 4}" y="${oscTop + 10}" font-size="11.5" font-family="${FONT}">` +
      (showRsi
        ? `<tspan fill="${C.muted}">RSI 14 </tspan><tspan fill="${C.sky}" font-weight="700">${legendRsi !== null ? legendRsi.toFixed(1) : "—"}</tspan>`
        : "") +
      (showStochRsi
        ? `<tspan dx="${showRsi ? 12 : 0}" fill="${C.muted}">StochRSI </tspan><tspan fill="${C.violet}" font-weight="700">${legendStochK !== null ? legendStochK.toFixed(1) : "—"}</tspan><tspan fill="${C.muted}"> / </tspan><tspan fill="${C.amber}" font-weight="700">${legendStochD !== null ? legendStochD.toFixed(1) : "—"}</tspan>`
        : "") +
      `</text>`;

    return (
      `<line x1="${left}" y1="${n(oscTop - paneGap / 2)}" x2="${right}" y2="${n(oscTop - paneGap / 2)}" stroke="${C.border}" stroke-width="1" opacity="0.75"/>` +
      `<rect x="${left}" y="${n(oscY(80))}" width="${n(projX - left)}" height="${n(oscY(20) - oscY(80))}" fill="${C.mutedBg}" opacity="0.45"/>` +
      refs +
      (dPath ? `<path d="${dPath}" fill="none" stroke="${C.amber}" stroke-width="1.3" opacity="0.85"/>` : "") +
      (kPath ? `<path d="${kPath}" fill="none" stroke="${C.violet}" stroke-width="1.5"/>` : "") +
      (rsiPath ? `<path d="${rsiPath}" fill="none" stroke="${C.sky}" stroke-width="1.7"/>` : "") +
      oscLegend +
      oscPillsSvg
    );
  })();

  // ── Header & Status Badges (matches current AssetDetail / TradeDetail) ─
  const logoX = 56;
  const logoY = 46;
  const logoSize = 52;
  const wordmarkX = logoX + logoSize + 14;

  const symbolY = 190;
  const nameY = 220;
  const HEADER_FONT = 40;
  const LABEL_FONT = 12;
  const pillY = 242;
  const pillH = 28;
  const pillGap = 8;

  const assetTypeLabel = t(
    `common.asset_types.${meta.assetType.replaceAll("-", "_")}`,
  );
  const subtitle = meta.name
    ? `${meta.name} · ${assetTypeLabel}`
    : assetTypeLabel;

  const signalBadgeLabel = t(SIGNAL_LABEL_KEYS[model.signal]).toUpperCase();
  const signalPillSpec: PillSpec = {
    text: signalBadgeLabel,
    textColor: accent,
    fill: accentFill,
    stroke: accent,
  };
  const inlineSignalBadgeSvg = !meta.isPosition
    ? renderPill(
        signalPillSpec,
        56 + measureSymbolWidth(meta.symbol) + 14,
        symbolY - 29,
        28,
      ).html
    : "";

  const pnlR = meta.pnlR ?? 0;
  const pnlWin = pnlR > 0;
  const pnlLoss = pnlR < 0;
  const neutralChip = {
    textColor: C.muted,
    fill: "rgba(128, 128, 128, 0.08)",
    stroke: C.border,
  };
  const outcomeChip = pnlWin
    ? { textColor: C.emerald, fill: C.emeraldFill, stroke: C.emerald }
    : pnlLoss
      ? { textColor: C.rose, fill: C.roseFill, stroke: C.rose }
      : neutralChip;

  const leftPills: PillSpec[] = meta.isPosition
    ? [
        signalPillSpec,
        {
          text: meta.closed
            ? `■ ${t("dialog.share_card.closed_position").toUpperCase()}`
            : `▶ ${t("journal.open_position").toUpperCase()}`,
          ...neutralChip,
        },
        ...(meta.closed && meta.closeReason
          ? [
              {
                text: `${/REVERS/.test(meta.closeReason) ? "\u21A9" : pnlWin ? "\u2713" : pnlLoss ? "\u2715" : "\u2022"} ${meta.closeReason}`,
                ...(/REVERS/.test(meta.closeReason) ? neutralChip : outcomeChip),
              },
            ]
          : []),
      ]
    : [
        {
          text: `✦ ${t("dialog.share_card.signal").toUpperCase()}`,
          ...neutralChip,
        },
      ];
  if (hourlySeries) {
    leftPills.push({
      text: t(TF_LABEL_KEYS[effectiveTf]).toUpperCase(),
      ...neutralChip,
    });
  }

  let leftX = 56;
  const leftPillsSvg = leftPills
    .map((spec) => {
      const { html, width } = renderPill(spec, leftX, pillY, pillH);
      leftX += width + pillGap;
      return html;
    })
    .join("");

  // Right pills: canonical Trend badge + live Ribbon Flip badge
  const rightPills: PillSpec[] = [];
  if (meta.trend) {
    const trendStyle =
      meta.trend === "bullish"
        ? { textColor: C.emerald, fill: C.emeraldFill, stroke: C.emerald }
        : meta.trend === "bearish"
          ? { textColor: C.rose, fill: C.roseFill, stroke: C.rose }
          : neutralChip;
    rightPills.push({
      text: `${trendPrefix(meta.trend)}${t(`common.trends.${meta.trend}`).toUpperCase()}`,
      ...trendStyle,
    });
  }
  if (tfCandles.length >= 30) {
    const lastFlip = ribbon.flips.at(-1);
    if (lastFlip) {
      const bars = ribbon.barsSinceLastFlip ?? 0;
      const flipLabel =
        bars === 0
          ? t(
              lastFlip.side === "bull"
                ? "dialog.chart_flip_now_bull"
                : "dialog.chart_flip_now_bear",
            )
          : t(
              lastFlip.side === "bull"
                ? "dialog.chart_flip_bull"
                : "dialog.chart_flip_bear",
              { bars },
            );
      rightPills.push({
        text: flipLabel.toUpperCase(),
        ...neutralChip,
        dotColor: ribbon.currentSide === "bull" ? C.emerald : C.rose,
      });
    }
  }

  const rightRendered = rightPills.map((spec) => renderPill(spec, 0, pillY, pillH));
  const rightTotal =
    rightRendered.reduce((acc, r) => acc + r.width, 0) +
    Math.max(0, rightRendered.length - 1) * pillGap;
  let rightX = W - 56 - rightTotal;
  const rightPillsSvg = rightPills
    .map((spec) => {
      const { html, width } = renderPill(spec, rightX, pillY, pillH);
      rightX += width + pillGap;
      return html;
    })
    .join("");

  const generatedAt = formatGeneratedAt(new Date());

  const statsLabelY = 869;
  const statsValueY = 913;
  const reward = model.risk * model.riskReward;
  const footerY = 989;

  const priceLabel = t(
    meta.closed ? "journal.close_price" : "journal.current_price",
  ).toUpperCase();

  const changeSubtext =
    !meta.closed &&
    typeof meta.changePercent === "number" &&
    Number.isFinite(meta.changePercent)
      ? `<tspan fill="${meta.changePercent >= 0 ? C.emerald : C.rose}" font-weight="800">${meta.changePercent >= 0 ? "+" : ""}${meta.changePercent.toFixed(2)}%</tspan><tspan fill="${C.muted}"> · ${esc(priceLabel)}</tspan>`
      : `<tspan fill="${C.muted}">${esc(priceLabel)}</tspan>`;

  const headerRightSide = meta.isPosition
    ? `<!-- Position P&L -->
<text x="${W / 2}" y="${logoY + 144}" fill="${meta.pnlR !== undefined && meta.pnlR >= 0 ? C.emerald : C.rose}" font-size="${HEADER_FONT}" font-weight="800" text-anchor="middle" font-family="${FONT}" letter-spacing="-0.01em">${meta.pnlPct !== undefined && meta.pnlPct >= 0 ? "+" : ""}${(meta.pnlPct ?? 0).toFixed(2)}% (${meta.pnlR !== undefined && meta.pnlR >= 0 ? "+" : ""}${formatRatio(meta.pnlR ?? 0)}R)</text>
<text x="${W / 2}" y="${logoY + 172}" fill="${C.muted}" font-size="${LABEL_FONT}" font-weight="700" text-anchor="middle" font-family="${FONT}">${esc(t(meta.closed ? "dialog.share_card.realized_pnl" : "dialog.share_card.floating_pnl").toUpperCase())}</text>

<!-- Right-hand price -->
<text x="${W - 56}" y="${logoY + 144}" fill="${C.text}" font-size="${HEADER_FONT}" font-weight="800" text-anchor="end" font-family="${FONT}" letter-spacing="-0.01em">${esc(formatPrice(meta.currentPrice, meta.assetType))}</text>
<text x="${W - 56}" y="${logoY + 172}" font-size="${LABEL_FONT}" font-weight="700" text-anchor="end" font-family="${FONT}">${changeSubtext}</text>`
    : `<!-- Current Price -->
<text x="${W - 56}" y="${logoY + 144}" fill="${C.text}" font-size="${HEADER_FONT}" font-weight="800" text-anchor="end" font-family="${FONT}" letter-spacing="-0.01em">${esc(formatPrice(meta.currentPrice, meta.assetType))}</text>
<text x="${W - 56}" y="${logoY + 172}" font-size="${LABEL_FONT}" font-weight="700" text-anchor="end" font-family="${FONT}">${changeSubtext}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="logoBg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${C.primary}"/>
    <stop offset="100%" stop-color="${C.primary}" stop-opacity="0.65"/>
  </linearGradient>
  <radialGradient id="logoHalo" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0%" stop-color="${C.primary}" stop-opacity="0.5"/>
    <stop offset="60%" stop-color="${C.primary}" stop-opacity="0.12"/>
    <stop offset="100%" stop-color="${C.primary}" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="panelClip">
    <rect x="${px0}" y="${panelY}" width="${px1 - px0}" height="${panelH}" rx="14"/>
  </clipPath>
</defs>

<!-- Page background -->
<rect width="${W}" height="${H}" fill="${C.bg}"/>

<!-- Logo halo -->
<rect x="${logoX - 22}" y="${logoY - 22}" width="${logoSize + 44}" height="${logoSize + 44}" rx="28" fill="url(#logoHalo)"/>

<!-- Brand block -->
<rect x="${logoX}" y="${logoY}" width="${logoSize}" height="${logoSize}" rx="14" fill="url(#logoBg)"/>
${brandMark(logoX, logoY, logoSize, "#ffffff")}
<text x="${wordmarkX}" y="${logoY + 30}" fill="${C.text}" font-size="30" font-weight="900" font-family="${FONT}" letter-spacing="-0.02em">RABA<tspan fill="${C.primary}">LABA</tspan></text>
<text x="${wordmarkX}" y="${logoY + 50}" fill="${C.muted}" font-size="11" font-weight="700" font-family="${FONT}" letter-spacing="0.32em">TERMINAL</text>

<!-- Top-right: timestamp -->
<text x="${W - 56}" y="${logoY + 22}" fill="${C.muted}" font-size="11" font-weight="700" text-anchor="end" font-family="${FONT}" letter-spacing="0.32em">${esc(t("dialog.share_card.generated").toUpperCase())}</text>
<text x="${W - 56}" y="${logoY + 46}" fill="${C.text}" font-size="16" font-weight="700" text-anchor="end" font-family="${FONT}">${esc(generatedAt)}</text>

<!-- Brand-purple separator -->
<line x1="56" y1="126" x2="${W - 56}" y2="126" stroke="${C.primary}" stroke-width="2"/>

<!-- Symbol + inline signal badge + subtitle + trend/status badges -->
<text x="56" y="${symbolY}" fill="${C.text}" font-size="${HEADER_FONT}" font-weight="800" font-family="${FONT}" letter-spacing="-0.02em">${esc(meta.symbol)}</text>
${inlineSignalBadgeSvg}
<text x="56" y="${nameY}" fill="${C.muted}" font-size="${LABEL_FONT}" font-weight="600" font-family="${FONT}">${esc(subtitle)}</text>
${leftPillsSvg}${rightPillsSvg}

${headerRightSide}

<!-- Chart panel (mirrors live TradeSetupChart) -->
<rect x="${px0}" y="${panelY}" width="${px1 - px0}" height="${panelH}" rx="14" fill="${C.card}" stroke="${C.border}" stroke-width="1"/>
<g clip-path="url(#panelClip)">
${legendSvg}
${watermarkSvg}
${priceAxisSvg}
${dateAxisSvg}
${rightDividerSvg}
${zonesSvg}
${volumeSvg}
${ribbonSvg}
${bbSvg}
${candlesSvg}
${extraEmaSvg}
${keyLevelsSvg}
${levelsSvg}
${markersSvg}
${flipsSvg}
${lastPriceSvg}
${oscPaneSvg}
</g>

<!-- Stats row: R:R (left) · RISK (center) · REWARD (right) -->
<text x="56" y="${statsLabelY}" fill="${C.muted}" font-size="${LABEL_FONT}" font-weight="700" text-anchor="start" font-family="${FONT}">${esc(t("dialog.risk_reward").toUpperCase())}</text>
<text x="56" y="${statsValueY}" fill="${C.text}" font-size="${HEADER_FONT}" font-weight="800" text-anchor="start" font-family="${FONT}">1 : ${formatRatio(model.riskReward)}</text>

<text x="${W / 2}" y="${statsLabelY}" fill="${C.muted}" font-size="${LABEL_FONT}" font-weight="700" text-anchor="middle" font-family="${FONT}">${esc(t("dialog.share_card.risk").toUpperCase())}</text>
<text x="${W / 2}" y="${statsValueY}" fill="${C.rose}" font-size="${HEADER_FONT}" font-weight="800" text-anchor="middle" font-family="${FONT}">${model.risk > 0 ? esc(formatPrice(model.risk, meta.assetType)) : "-"}</text>

<text x="${W - 56}" y="${statsLabelY}" fill="${C.muted}" font-size="${LABEL_FONT}" font-weight="700" text-anchor="end" font-family="${FONT}">${esc(t("dialog.share_card.reward").toUpperCase())}</text>
<text x="${W - 56}" y="${statsValueY}" fill="${C.emerald}" font-size="${HEADER_FONT}" font-weight="800" text-anchor="end" font-family="${FONT}">${reward > 0 ? esc(formatPrice(reward, meta.assetType)) : "-"}</text>

<!-- Brand-purple separator -->
<line x1="56" y1="948" x2="${W - 56}" y2="948" stroke="${C.primary}" stroke-width="2"/>

<!-- Footer -->
<text x="56" y="${footerY}" fill="${C.muted}" font-size="16" font-weight="600" font-family="${FONT}">${esc(t("dialog.share_card.disclaimer"))}</text>
<text x="${W - 56}" y="${footerY}" fill="${C.muted}" font-size="16" font-weight="700" text-anchor="end" font-family="${FONT}">${SHARE_URL}</text>
</svg>`;
}

/** Rasterize a standalone SVG string to a PNG Blob (2x for crispness). */
export async function svgToPngBlob(
  svg: string,
  width: number,
  height: number,
): Promise<Blob> {
  const url = URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
  );
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("svg image load failed"));
      img.src = url;
    });
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas context unavailable");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
        "image/png",
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Share a PNG via the Web Share API, falling back to a download. */
export async function shareOrDownloadPng(
  blob: Blob,
  filename: string,
  message: string,
): Promise<"shared" | "downloaded" | "downloaded_with_caption"> {
  const file = new File([blob], filename, { type: "image/png" });
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };
  const shareData: ShareData = { files: [file], text: message };
  if (typeof nav.share === "function" && nav.canShare?.(shareData)) {
    // Keep text alongside the file without adding `title`, which can create a
    // second preview item in some desktop share sheets.
    await nav.share(shareData);
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  try {
    if (!navigator.clipboard?.writeText) return "downloaded";
    await navigator.clipboard.writeText(message);
    return "downloaded_with_caption";
  } catch {
    return "downloaded";
  }
}

export const SHARE_CARD_SIZE = { width: W, height: H };
