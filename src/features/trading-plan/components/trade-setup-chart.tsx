import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  formatPrice,
  formatClock,
  formatDayMonth,
  formatRatio,
  formatVolume,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { PALETTE, SIGNAL_COLORS, SIGNAL_LABEL_KEYS } from "@/constants";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Grid,
  Layers,
  RefreshCw,
  Settings,
  Activity,
  BarChart2,
} from "lucide-react";
import {
  calculateEMASeries,
  calculateBollingerBandsSeries,
  calculateRSISeries,
} from "@/core/engine/indicators";
import type { TradingPlan, AssetType, SignalDirection } from "@/types/asset";
import type { NormalizedYahooCandle } from "@/core/market/candles";
import {
  buildTradeSetupModel,
  defaultFrame,
  focusPriceDomain,
  niceTicks,
  priceToRatio,
  spreadLabels,
  dateTickIndices,
  mapMarkerToCandle,
  isChartPriceAxisPoint,
  resolveChartWheelIntent,
  type LevelKey,
  type LevelKind,
  type ChartMarker,
  type RunnerLadder,
  type SetupLevel,
} from "../model/trade-setup-model";

// The SVG viewBox is its measured CSS size divided by UI_SCALE (see `size`):
// chips and labels keep the size the 760-wide chart rendered at in the dialog,
// on any screen, while the height follows the viewport.
const UI_SCALE = 0.8;
const PAD_T = 12;
const PAD_B = 6;
const PAD_X = 8;
const AXIS_B = 14; // bottom band for the date axis labels
const CHART_TOP = PAD_T;
const CHART_LEFT = PAD_X;
const EMA_FAST_PERIOD = 20;
const EMA_SLOW_PERIOD = 50;
const EMA_MACRO_PERIOD = 200;

/** In-chart icon controls (reset, settings): the terminal refresh affordance. */
const CHART_CONTROL =
  "h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer";

/** Default bar spacing (viewBox units = 4 CSS px): every chart opens at the
 *  same candle density. */
const BAR_W = 5;

/** Plot height follows the viewport so the whole chart fits the dialog's
 *  first screen (the numeric cards below scroll, their top edge peeking). */
const PLOT_HEIGHT =
  "h-[clamp(200px,calc(85vh_-_420px),300px)] sm:h-[clamp(240px,calc(85vh_-_340px),400px)]";

/** Pointer position in viewBox units. */
const svgPoint = (
  svg: SVGSVGElement | null,
  clientX: number,
  clientY: number,
) => {
  if (!svg) return null;
  const rect = svg.getBoundingClientRect();
  return {
    x: (clientX - rect.left) / UI_SCALE,
    y: (clientY - rect.top) / UI_SCALE,
  };
};

// Per-cell width estimates. Emphasis cells render bold uppercase with
// letter-spacing, so wide glyphs (M/W) and the tracking push the text wider
// than a plain char count — bump the per-char estimate and padding so the text
// keeps clear of the cell dividers instead of crowding them.
const CELL_PAD = 16; // horizontal padding inside a cell (8px per side)
const EMPHASIS_CHAR_W = 7.6;
const NORMAL_CHAR_W = 6.6;

/** Tightest zoom: fewer raw candles than this and the bars lose meaning. */
const MIN_SPAN = 12;

/** Widest zoom: bars keep their native interval (no re-bucketing), so this
 *  caps how many can draw at once — beyond it they'd be sub-pixel slivers. */
const MAX_VISIBLE = 360;

/** Index of the candle whose timestamp is closest to `ts` (epoch seconds). */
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

/** Width of a combined level pill ([KEY | price]) for the given strings. */
const pillWidth = (key: string, price: string) =>
  key.length * EMPHASIS_CHAR_W +
  CELL_PAD +
  (price.length * NORMAL_CHAR_W + CELL_PAD);

/** color language: entry = neutral, risk(SL) = rose, profit(TP) = emerald */
const LEVEL_COLOR: Record<LevelKind, string> = {
  entry: PALETTE.neutral.text,
  risk: PALETTE.negative.text,
  profit: PALETTE.positive.text,
};

/** Shared geometry for the combined chart pills (level badges + markers). */
const PILL_H = 18;

/** One segment of a chart pill. `emphasis` = the bold key cell (e.g. "ENTRY"). */
interface PillCell {
  text: string;
  emphasis?: boolean;
}

/** Width of a single pill cell — matches the level-badge measurements exactly. */
const pillCellWidth = (text: string, emphasis = false) =>
  text.length * (emphasis ? EMPHASIS_CHAR_W : NORMAL_CHAR_W) + CELL_PAD;

/** Total width of a multi-cell pill. */
const pillCellsWidth = (cells: PillCell[]) =>
  cells.reduce((w, c) => w + pillCellWidth(c.text, c.emphasis), 0);

/**
 * The combined badge used on the chart: a rounded box of divider-separated
 * cells. Single source of truth so level badges and entry/close markers share
 * identical fill, stroke, fonts, weights, letter-spacing and divider styling.
 * Color is inherited from the parent `<g>` via `currentColor`.
 */
function ChartPill({
  cells,
  x,
  cy,
  opacity = 0.95,
}: {
  cells: PillCell[];
  /** Left edge of the pill. */
  x: number;
  /** Vertical center of the pill. */
  cy: number;
  opacity?: number;
}) {
  const widths = cells.map((c) => pillCellWidth(c.text, c.emphasis));
  const bw = widths.reduce((a, b) => a + b, 0);
  // Left edge of each cell relative to `x`, computed purely (no mutation).
  const offsets = widths.map((_, i) =>
    widths.slice(0, i).reduce((a, b) => a + b, 0),
  );
  return (
    <>
      <rect
        x={x}
        y={cy - PILL_H / 2}
        width={bw}
        height={PILL_H}
        rx={3}
        className="fill-background stroke-current"
        strokeWidth={1}
        opacity={opacity}
      />
      {cells.map((c, i) => {
        const cw = widths[i];
        const cellX = x + offsets[i];
        return (
          <g key={i}>
            {i > 0 && (
              <line
                x1={cellX}
                y1={cy - PILL_H / 2 + 3}
                x2={cellX}
                y2={cy + PILL_H / 2 - 3}
                className="stroke-current"
                strokeWidth={1}
                opacity={0.5}
              />
            )}
            <text
              x={cellX + cw / 2}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-current"
              fontSize={c.emphasis ? 11 : 12}
              fontWeight={c.emphasis ? 700 : 600}
              style={c.emphasis ? { letterSpacing: "0.05em" } : undefined}
            >
              {c.text}
            </text>
          </g>
        );
      })}
    </>
  );
}

interface TradeSetupChartProps {
  candles: NormalizedYahooCandle[];
  plan: TradingPlan;
  signal: SignalDirection;
  assetType: AssetType;
  currentPrice: number;
  showEma20?: boolean;
  showEma50?: boolean;
  showEma200?: boolean;
  showBollingerBands?: boolean;
  showVolume?: boolean;
  showRsi?: boolean;
  showZones?: boolean;
  showGrid?: boolean;
  /** Optional entry/close annotations plotted on the candles (journal view). */
  markers?: ChartMarker[];
  /** Engine-v8 runner rungs + active stop (journal view); chart only. */
  runner?: RunnerLadder;
  /** The chart settings menu, shown in the top-right controls. */
  settings?: ReactNode;
}

export interface TradeSetupChartSettingsProps {
  showEma20?: boolean;
  onShowEma20Change?: (show: boolean) => void;
  showEma50?: boolean;
  onShowEma50Change?: (show: boolean) => void;
  showEma200?: boolean;
  onShowEma200Change?: (show: boolean) => void;
  showBollingerBands?: boolean;
  onShowBollingerBandsChange?: (show: boolean) => void;
  showVolume?: boolean;
  onShowVolumeChange?: (show: boolean) => void;
  showRsi?: boolean;
  onShowRsiChange?: (show: boolean) => void;
  showZones?: boolean;
  onShowZonesChange?: (show: boolean) => void;
  showGrid?: boolean;
  onShowGridChange?: (show: boolean) => void;
}

export function TradeSetupChartSettings({
  showEma20 = true,
  onShowEma20Change,
  showEma50 = true,
  onShowEma50Change,
  showEma200 = false,
  onShowEma200Change,
  showBollingerBands = false,
  onShowBollingerBandsChange,
  showVolume = false,
  onShowVolumeChange,
  showRsi = false,
  onShowRsiChange,
  showZones = true,
  onShowZonesChange,
  showGrid = true,
  onShowGridChange,
}: TradeSetupChartSettingsProps) {
  const { t } = useTranslation();
  const label = t("dialog.chart_settings");
  const swatch = (color: string) => (
    <span className={cn("h-0.5 w-3.5 rounded-full shrink-0", color)} />
  );
  const groups = [
    {
      label: t("dialog.moving_averages"),
      items: [
        { checked: showEma20, onChange: onShowEma20Change, icon: swatch("bg-chart-2"), name: "EMA 20", hint: t("dialog.ema_fast") },
        { checked: showEma50, onChange: onShowEma50Change, icon: swatch("bg-amber-400"), name: "EMA 50", hint: t("dialog.ema_slow") },
        { checked: showEma200, onChange: onShowEma200Change, icon: swatch("bg-white"), name: "EMA 200", hint: t("dialog.ema_macro") },
      ],
    },
    {
      label: t("dialog.indicators"),
      items: [
        { checked: showBollingerBands, onChange: onShowBollingerBandsChange, icon: swatch("bg-sky-400"), name: t("dialog.bollinger_bands"), hint: "20, 2" },
        { checked: showRsi, onChange: onShowRsiChange, icon: <Activity className="size-3.5 text-purple-400 shrink-0" />, name: t("dialog.rsi_oscillator"), hint: "14" },
        { checked: showVolume, onChange: onShowVolumeChange, icon: <BarChart2 className="size-3.5 text-muted-foreground shrink-0" />, name: t("dialog.volume_bars") },
      ],
    },
    {
      label: t("dialog.overlays_grid"),
      items: [
        { checked: showZones, onChange: onShowZonesChange, icon: <Layers className="size-3.5 text-muted-foreground shrink-0" />, name: t("dialog.target_risk_zones") },
        { checked: showGrid, onChange: onShowGridChange, icon: <Grid className="size-3.5 text-muted-foreground shrink-0" />, name: t("dialog.grid_lines") },
      ],
    },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="link"
          size="icon"
          title={label}
          aria-label={label}
          className={CHART_CONTROL}
        >
          <Settings className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56 p-1.5 rounded-xl shadow-lg border border-border/80 bg-popover/95 backdrop-blur-md"
      >
        <DropdownMenuLabel className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
          <span>{label}</span>
          <Settings className="size-3.5 opacity-60" />
        </DropdownMenuLabel>
        {groups.map((group) => (
          <Fragment key={group.label}>
            <DropdownMenuSeparator className="my-1" />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                {group.label}
              </DropdownMenuLabel>
              {group.items.map((item) => (
                <DropdownMenuCheckboxItem
                  key={item.name}
                  checked={item.checked}
                  onCheckedChange={item.onChange}
                  className="cursor-pointer text-xs rounded-lg py-1.5 pl-2.5 pr-8 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    {item.icon}
                    <span className="font-medium">{item.name}</span>
                  </div>
                  {item.hint && (
                    <span className="text-[10px] text-muted-foreground">
                      {item.hint}
                    </span>
                  )}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TradeSetupChart({
  candles,
  plan,
  signal,
  assetType,
  currentPrice,
  showEma20 = true,
  showEma50 = true,
  showEma200 = false,
  showBollingerBands = false,
  showVolume = false,
  showRsi = false,
  showZones = true,
  showGrid = true,
  markers,
  runner,
  settings,
}: TradeSetupChartProps) {
  const { t, i18n } = useTranslation();
  const [hoveredCandle, setHoveredCandle] = useState<number | null>(null);
  const [hoveredLevel, setHoveredLevel] = useState<LevelKey | null>(null);
  const [overPriceAxis, setOverPriceAxis] = useState(false);
  // Free cursor Y (viewBox space) for the horizontal crosshair + price pill.
  // null on touch (no hover) and when the cursor is off the plot.
  const [hoverY, setHoverY] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Measured plot box in CSS px; the SVG viewBox matches it 1:1.
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        w: Math.round(entry.contentRect.width),
        h: Math.round(entry.contentRect.height),
      }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const VB_W = size.w / UI_SCALE;
  const VB_H = size.h / UI_SCALE;
  const CHART_H = VB_H - PAD_T - PAD_B - AXIS_B;
  const CHART_BOTTOM = CHART_TOP + CHART_H;

  const model = useMemo(
    () => buildTradeSetupModel(candles, plan, signal, currentPrice),
    [candles, plan, signal, currentPrice],
  );

  // Levels drawn on the chart: the plan, plus a runner's rungs past TP3. A
  // raised runner stop replaces the initial SL line and restyles the level it
  // sits on ("SL ENTRY", "SL TP2"). The numeric cards keep `model.levels`.
  const chartLevels = useMemo<SetupLevel[]>(() => {
    if (!runner) return model.levels;
    const levels = [
      ...model.levels,
      // Chart-only rungs: the numeric cards (with % and R) stay TP1-TP3.
      ...runner.rungs.map<SetupLevel>(({ k, price }) => ({
        key: `tp${k}`,
        labelKey: `tp${k}`,
        price,
        pctFromCurrent: 0,
        rMultiple: 0,
        kind: "profit",
      })),
    ];
    if (runner.stopRung == null) return levels;
    const stopKey = runner.stopRung > 0 ? `tp${runner.stopRung}` : "entry";
    const label = t("journal.close_marker_sl_at", {
      level:
        runner.stopRung > 0
          ? `TP${runner.stopRung}`
          : t("journal.entry_marker"),
    });
    return levels
      .filter((lvl) => lvl.key !== "sl")
      .map((lvl) =>
        lvl.key === stopKey ? { ...lvl, kind: "risk", label } : lvl,
      );
  }, [model, runner, t]);

  // Right price column auto-sizes to the widest level pill, so candles fill the
  // rest of the width (minimal empty space on the right, mirroring the left).
  const pillText = (lvl: SetupLevel) => lvl.label ?? lvl.key.toUpperCase();
  const axisW =
    Math.max(
      40,
      ...chartLevels.map((l) =>
        pillWidth(pillText(l), formatPrice(l.price, assetType)),
      ),
    ) + 6;
  const PROJ_X = VB_W - PAD_X - axisW;

  // ── Zoomable viewport ──────────────────────────────────────────────
  // The chart owns a window into the raw `candles` series: wheel = zoom
  // (anchored on the cursor), drag / horizontal scroll = pan, double-click =
  // reset. Bars always keep their native interval (e.g. 1h) — zoom only
  // changes how many are visible, never their shape — so the count is capped
  // at MAX_VISIBLE and longer histories are reached by panning.

  // Trade bounds (entry→close markers), when they fall fully inside the data —
  // the default frame centers on them; otherwise it shows the latest bars.
  const focus = useMemo(() => {
    const entry = markers?.find((m) => m.kind === "entry");
    const close = markers?.find((m) => m.kind === "close");
    if (!entry || !close || candles.length === 0) return null;
    const lo = candles[0].timestamp;
    const hi = candles[candles.length - 1].timestamp;
    return entry.timestamp >= lo && close.timestamp <= hi
      ? { start: entry.timestamp, end: close.timestamp }
      : null;
  }, [markers, candles]);

  // Same candle density everywhere: the frame holds as many bars as fit at
  // BAR_W px each, so a long closed trade opens at its close instead of being
  // squeezed in whole (the entry is reached by panning).
  const frameSpan = Math.min(
    Math.max(Math.round((PROJ_X - CHART_LEFT) / BAR_W), MIN_SPAN),
    MAX_VISIBLE,
  );
  const defaultViewport = useMemo(
    () =>
      defaultFrame(
        candles.length,
        frameSpan,
        focus && {
          entryIdx: nearestIdx(candles, focus.start),
          closeIdx: nearestIdx(candles, focus.end),
        },
      ),
    [candles, focus, frameSpan],
  );

  // null = follow the default frame; set once the user zooms/pans. A new data
  // series (other symbol / window mode) snaps back to the default frame — the
  // "adjust state during render" pattern.
  const [viewport, setViewport] = useState<{
    start: number;
    span: number;
  } | null>(null);
  const dataKey = candles.length
    ? `${candles[0].timestamp}:${candles[candles.length - 1].timestamp}:${candles.length}`
    : "empty";
  const [prevDataKey, setPrevDataKey] = useState(dataKey);
  if (prevDataKey !== dataKey) {
    setPrevDataKey(dataKey);
    setViewport(null);
  }

  const vp = viewport ?? defaultViewport;

  const view = useMemo(
    () => candles.slice(vp.start, vp.start + vp.span),
    [candles, vp.start, vp.span],
  );

  // Exchange-style last price: a tag on the axis for the latest candle, colored
  // by its direction, shown at any pan (pinned to the edge like a level when
  // the price is off-scale).
  const lastCandle = candles.at(-1);

  // Seed against the complete series so panning/zooming never changes the
  // indicator value at a candle; the viewport only chooses which values draw.
  const ema = useMemo(() => {
    const closes = candles.map((candle) => candle.close);
    return {
      fast: calculateEMASeries(closes, EMA_FAST_PERIOD),
      slow: calculateEMASeries(closes, EMA_SLOW_PERIOD),
      macro: calculateEMASeries(closes, EMA_MACRO_PERIOD),
    };
  }, [candles]);

  const bb = useMemo(() => {
    const closes = candles.map((candle) => candle.close);
    return calculateBollingerBandsSeries(closes, 20, 2);
  }, [candles]);

  const rsiSeries = useMemo(() => {
    const closes = candles.map((candle) => candle.close);
    return calculateRSISeries(closes, 14);
  }, [candles]);

  const visibleEma = useMemo(
    () => ({
      fast: ema.fast
        .slice(vp.start, vp.start + vp.span)
        .map((value, index) =>
          vp.start + index >= Math.min(EMA_FAST_PERIOD - 1, candles.length - 1)
            ? value
            : null,
        ),
      slow: ema.slow
        .slice(vp.start, vp.start + vp.span)
        .map((value, index) =>
          vp.start + index >= Math.min(EMA_SLOW_PERIOD - 1, candles.length - 1)
            ? value
            : null,
        ),
      macro: ema.macro
        .slice(vp.start, vp.start + vp.span)
        .map((value, index) =>
          vp.start + index >=
          Math.min(
            EMA_MACRO_PERIOD - 1,
            Math.max(0, Math.floor(candles.length * 0.05)),
          )
            ? value
            : null,
        ),
    }),
    [ema, vp.start, vp.span, candles.length],
  );

  const visibleBb = useMemo(
    () => ({
      upper: bb.upper.slice(vp.start, vp.start + vp.span),
      middle: bb.middle.slice(vp.start, vp.start + vp.span),
      lower: bb.lower.slice(vp.start, vp.start + vp.span),
    }),
    [bb, vp.start, vp.span],
  );

  const visibleRsi = useMemo(
    () => rsiSeries.slice(vp.start, vp.start + vp.span),
    [rsiSeries, vp.start, vp.span],
  );

  const maxVolume = useMemo(() => {
    let max = 0;
    for (let i = 0; i < view.length; i++) {
      const v = view[i].volume ?? 0;
      if (v > max) max = v;
    }
    return max;
  }, [view]);

  // The price domain refits to what is visible: candles, drawn indicators and
  // a nearby level beyond each side. Farther levels are pinned to the plot
  // edge instead of squashing the candles.
  const priceDomain = useMemo(() => {
    const visibleSeries = [
      ...(showEma20 ? visibleEma.fast : []),
      ...(showEma50 ? visibleEma.slow : []),
      ...(showEma200 ? visibleEma.macro : []),
      ...(showBollingerBands ? visibleBb.upper : []),
      ...(showBollingerBands ? visibleBb.lower : []),
    ].filter((value): value is number => value !== null);
    return focusPriceDomain(
      [...view.flatMap((candle) => [candle.high, candle.low]), ...visibleSeries],
      chartLevels.map((lvl) => lvl.price),
      // plot-height share of one pinned pill (+2px gap)
      (PILL_H + 2) / CHART_H,
      lastCandle?.close,
    );
  }, [
    CHART_H,
    chartLevels,
    lastCandle,
    view,
    showEma20,
    showEma50,
    showEma200,
    showBollingerBands,
    visibleEma,
    visibleBb,
  ]);

  // Interaction plumbing: handlers read live values through refs so the
  // native wheel listener (registered once, non-passive so preventDefault
  // stops the dialog from scrolling) never sees stale state.
  const chartRef = useRef<HTMLDivElement | null>(null);
  const vpRef = useRef(vp);
  const lenRef = useRef(candles.length);
  const projXRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  useEffect(() => {
    vpRef.current = vp;
    lenRef.current = candles.length;
  });

  const applyViewport = useCallback((start: number, span: number) => {
    const len = lenRef.current;
    if (len === 0) return;
    const s = Math.min(
      Math.max(span, Math.min(MIN_SPAN, len)),
      Math.min(len, MAX_VISIBLE),
    );
    const st = Math.min(Math.max(start, 0), len - s);
    setViewport({ start: st, span: s });
    // Indices shift under the inspected candle when the window moves.
    setHoveredCandle(null);
  }, []);

  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (lenRef.current === 0) return;
      const point = svgPoint(svgRef.current, e.clientX, e.clientY);
      const isOverPriceAxis =
        point !== null &&
        isChartPriceAxisPoint(
          point.x,
          point.y,
          projXRef.current,
          VB_W - PAD_X,
          CHART_TOP,
          CHART_BOTTOM,
        );
      const horizontalDelta =
        e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      const verticalDelta =
        e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
      const intent = resolveChartWheelIntent(
        horizontalDelta,
        verticalDelta,
        isOverPriceAxis,
      );

      // Vertical wheel gestures over the plot belong to the dialog scroller.
      if (intent === "scroll") return;

      e.preventDefault();
      const cur = vpRef.current;
      if (intent === "pan") {
        // Horizontal trackpad swipe → pan.
        let shift = Math.round((horizontalDelta / 300) * cur.span);
        if (shift === 0) shift = horizontalDelta > 0 ? 1 : -1;
        applyViewport(cur.start + shift, cur.span);
      } else {
        // Price-axis wheel → zoom, anchored at the latest visible candle.
        const vbX = point?.x ?? projXRef.current;
        const frac = Math.min(
          Math.max((vbX - CHART_LEFT) / (projXRef.current - CHART_LEFT), 0),
          1,
        );
        const span = Math.round(cur.span * Math.exp(e.deltaY * 0.0015));
        const anchor = cur.start + frac * cur.span;
        applyViewport(Math.round(anchor - frac * span), span);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyViewport, VB_W, CHART_BOTTOM]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lenRef.current === 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = chartRef.current;
    const point = svgPoint(svgRef.current, e.clientX, e.clientY);

    // Free-cursor Y for the horizontal crosshair (desktop hover only). Uses
    // the SVG's own rect — the wrapper also spans the legend strip above it.
    if ((!drag || !drag.moved) && e.pointerType !== "touch") {
      const vbY = point ? Math.round(point.y) : null;
      setHoverY(
        vbY !== null && vbY >= CHART_TOP && vbY <= CHART_BOTTOM ? vbY : null,
      );
      setOverPriceAxis(
        point !== null &&
          isChartPriceAxisPoint(
            point.x,
            point.y,
            projXRef.current,
            VB_W - PAD_X,
            CHART_TOP,
            CHART_BOTTOM,
          ),
      );
    }

    if (!drag || drag.pointerId !== e.pointerId || !el) return;
    // Movement threshold before the pan starts, so a tap (touch inspect)
    // isn't swallowed by an accidental 1-2px wiggle.
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) {
        return;
      }
      drag.moved = true;
      drag.lastX = e.clientX;
      setHoverY(null); // panning: no crosshair
    }
    const cur = vpRef.current;
    // px → fraction of the candle plot area → raw-candle shift.
    const plotPx = (projXRef.current - CHART_LEFT) * UI_SCALE;
    const shift = Math.round((-(e.clientX - drag.lastX) / plotPx) * cur.span);
    if (shift !== 0) {
      drag.lastX = e.clientX;
      applyViewport(cur.start + shift, cur.span);
    }
  };
  const onPointerLeave = () => {
    setHoverY(null);
    setHoveredCandle(null);
    setOverPriceAxis(false);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    // Touch has no hover: a clean tap (no drag) inspects the candle under it.
    if (!drag.moved && e.pointerType === "touch" && slot > 0) {
      const point = svgPoint(svgRef.current, e.clientX, e.clientY);
      if (!point) return;
      const idx = Math.floor((point.x - CHART_LEFT) / slot);
      setHoveredCandle(idx >= 0 && idx < view.length ? idx : null);
    }
  };

  useEffect(() => {
    projXRef.current = PROJ_X;
  });

  const y = useCallback(
    (price: number) =>
      CHART_TOP +
      (1 - priceToRatio(price, priceDomain.min, priceDomain.max)) * CHART_H,
    [priceDomain.min, priceDomain.max, CHART_H],
  );

  // Inverse of y(): the price at a chart Y — for the crosshair price pill.
  const priceFromY = (yc: number) => {
    const ratio = 1 - (yc - CHART_TOP) / CHART_H;
    return priceDomain.min + ratio * (priceDomain.max - priceDomain.min);
  };

  // Precompute candle geometry.
  const slot = view.length > 0 ? (PROJ_X - CHART_LEFT) / view.length : 0;
  const emaPath = (values: (number | null)[]) => {
    let path = "";
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      if (value === null || !Number.isFinite(value)) continue;
      const x = CHART_LEFT + (i + 0.5) * slot;
      path += `${path ? " L" : "M"}${x} ${y(value)}`;
    }
    return path;
  };
  const emaFastPath = showEma20 ? emaPath(visibleEma.fast) : "";
  const emaSlowPath = showEma50 ? emaPath(visibleEma.slow) : "";
  const emaMacroPath = showEma200 ? emaPath(visibleEma.macro) : "";
  const bbUpperPath = showBollingerBands ? emaPath(visibleBb.upper) : "";
  const bbLowerPath = showBollingerBands ? emaPath(visibleBb.lower) : "";

  const bbChannelPath = useMemo(() => {
    if (!showBollingerBands) return "";
    let topPath = "";
    let bottomPath = "";
    for (let i = 0; i < visibleBb.upper.length; i++) {
      const u = visibleBb.upper[i];
      const l = visibleBb.lower[i];
      if (
        u === null ||
        l === null ||
        !Number.isFinite(u) ||
        !Number.isFinite(l)
      )
        continue;
      const x = CHART_LEFT + (i + 0.5) * slot;
      topPath += `${topPath ? " L" : "M"}${x} ${y(u)}`;
      bottomPath = ` L${x} ${y(l)}` + bottomPath;
    }
    return topPath ? topPath + bottomPath + " Z" : "";
  }, [showBollingerBands, visibleBb.upper, visibleBb.lower, slot, y]);

  const rsiTop = CHART_BOTTOM - CHART_H * 0.25;
  const rsiH = CHART_H * 0.22;
  const rsiY = (rsi: number) => rsiTop + (1 - rsi / 100) * rsiH;
  let rsiPath = "";
  for (let i = 0; showRsi && i < visibleRsi.length; i++) {
    const rsi = visibleRsi[i];
    if (rsi === null || !Number.isFinite(rsi)) continue;
    rsiPath += `${rsiPath ? " L" : "M"}${CHART_LEFT + (i + 0.5) * slot} ${rsiY(rsi)}`;
  }

  const candleGeo = view.map((c, i) => {
    const cx = CHART_LEFT + (i + 0.5) * slot;
    const up = c.close >= c.open;
    const yo = y(c.open);
    const yc = y(c.close);
    return {
      cx,
      up,
      bodyTop: Math.min(yo, yc),
      bodyH: Math.max(1, Math.abs(yo - yc)),
      bodyW: Math.max(1, slot * 0.62),
      yHigh: y(c.high),
      yLow: y(c.low),
      candle: c,
    };
  });

  const hovered = hoveredCandle != null ? candleGeo[hoveredCandle] : null;

  // Crosshair geometry, computed once so the guide LINES (drawn behind the
  // candles) and the value PILLS (drawn last, on top of the level badges/axis
  // labels) share the same numbers. Horizontal position snaps to the candle;
  // the Y follows the free cursor (or the candle close on touch).
  const crosshair = hovered
    ? (() => {
        const crossY = hoverY ?? y(hovered.candle.close);
        const crossPrice =
          hoverY != null ? priceFromY(hoverY) : hovered.candle.close;
        const timeStr = `${formatDayMonth(
          hovered.candle.timestamp,
          i18n.language,
        )} ${formatClock(hovered.candle.timestamp)}`;
        const timeW = timeStr.length * NORMAL_CHAR_W + 10;
        const timeCx = Math.min(
          Math.max(hovered.cx, CHART_LEFT + timeW / 2),
          PROJ_X - timeW / 2,
        );
        return {
          cx: hovered.cx,
          crossY,
          priceStr: formatPrice(crossPrice, assetType),
          timeStr,
          timeW,
          timeCx,
        };
      })()
    : null;

  // Legend value slots sized for the widest value in the whole series (with
  // tabular digits), so hovering never reflows the strip or moves the chart.
  const legendCh = useMemo(() => {
    const longest = (values: string[]) =>
      Math.max(1, ...values.map((value) => value.length));
    return {
      price: longest(
        candles.flatMap((c) => [
          formatPrice(c.high, assetType),
          formatPrice(c.low, assetType),
        ]),
      ),
      volume: longest(
        candles.map((c) => (c.volume > 0 ? formatVolume(c.volume) : "—")),
      ),
    };
  }, [candles, assetType]);

  // OHLC legend strip (TradingView pattern): a FIXED line above the plot that
  // shows the inspected candle — or the latest visible one when idle — so the
  // reading position never moves and no candle is ever covered by a tooltip.
  const legendCandle = hovered?.candle ?? view[view.length - 1] ?? null;

  // Entry/close annotations resolved to the visible candle window. Out-of-range
  // markers are clamped to the chart edge (cx) and flagged so they render an
  // off-screen indicator. Computed inline (like candleGeo) as it depends on the
  // per-render `y`/`slot`.
  const markerGeo = mapMarkerToCandle(markers ?? [], view).map((m) => ({
    ...m,
    cx: m.outOfRange
      ? m.edge === "start"
        ? CHART_LEFT
        : PROJ_X
      : CHART_LEFT + (m.candleIndex + 0.5) * slot,
    py: y(m.price),
  }));

  const zone = (from: number, to: number) => ({
    top: Math.min(y(from), y(to)),
    height: Math.abs(y(from) - y(to)),
  });
  const profit = zone(
    model.profitZone.from,
    runner?.rungs.at(-1)?.price ?? model.profitZone.to,
  );
  // A raised runner stop means the entry → initial-SL band is no longer risk.
  const risk =
    runner?.stopRung == null
      ? zone(model.riskZone.from, model.riskZone.to)
      : null;

  // Axis labels: in-range levels and the last price at their price, pinned
  // ones stacked at the edge (farthest at the very edge, keeping price order);
  // spread apart so no label hides another.
  const pinY = (above: number, below: number) => {
    const stackIdx =
      above >= 0
        ? priceDomain.pinnedAbove.length - 1 - above
        : priceDomain.pinnedBelow.length - 1 - below;
    const stack = stackIdx * (PILL_H + 2) + 2 + PILL_H / 2;
    return above >= 0 ? CHART_TOP + stack : CHART_BOTTOM - stack;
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
  // The last price pins after any level at the same price (stable sort).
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
    [...levelMarks.map((m) => m.pillY), ...(lastY === null ? [] : [lastY])],
    PILL_H + 2,
    CHART_TOP + PILL_H / 2,
    CHART_BOTTOM - PILL_H / 2,
  );

  // Label side per marker by price rank (top half above, bottom half below) so
  // nearby entry/close badges fan apart; deterministic on ties; single = below.
  const markerLabelAbove = (() => {
    const order = [...markerGeo.map((mk, idx) => ({ idx, py: mk.py }))]
      .sort((a, b) => a.py - b.py || a.idx - b.idx)
      .map((e) => e.idx);
    return (idx: number) =>
      markerGeo.length > 1 && order.indexOf(idx) < markerGeo.length / 2;
  })();
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={chartRef}
        className={cn(
          "relative w-full overflow-x-auto select-none overscroll-x-none active:cursor-grabbing",
          overPriceAxis ? "cursor-ns-resize" : "cursor-crosshair",
        )}
        style={{ touchAction: "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDoubleClick={() => setViewport(null)}
      >
        {/* Chart controls, top-right: reset (once zoomed/panned away, same
            as a double-click on the chart) left of the settings menu. */}
        <div
          className="absolute right-2 top-2 z-10 flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {viewport !== null && (
            <Button
              type="button"
              variant="link"
              size="icon"
              onClick={() => setViewport(null)}
              title={t("dialog.chart_restore")}
              aria-label={t("dialog.chart_restore")}
              className={CHART_CONTROL}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          )}
          {settings}
        </div>
        <Card className="overflow-hidden border border-border bg-muted/50">
          <CardContent>
            {legendCandle &&
              (() => {
                const up = legendCandle.close >= legendCandle.open;
                const chg =
                  legendCandle.open !== 0
                    ? ((legendCandle.close - legendCandle.open) /
                        legendCandle.open) *
                      100
                    : 0;
                const dirColor = up ? "text-emerald-400" : "text-rose-400";
                return (
                  <div
                    className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 pr-16 text-[8.8px] leading-none tabular-nums"
                    // Line the strip up with the plot's left edge, at the
                    // same scale as the SVG labels; pr-16 clears the controls.
                    style={{ paddingLeft: CHART_LEFT * UI_SCALE }}
                  >
                    {/* The candle's % change leads the OHLCV stats (matches the
                        share card). Fixed-width slots keep every value in
                        place while hovering. */}
                    <span
                      className={cn("inline-block whitespace-nowrap", dirColor)}
                      style={{ minWidth: "7ch" }}
                    >
                      {chg >= 0 ? "+" : ""}
                      {chg.toFixed(2)}%
                    </span>
                    {[
                      { label: t("dialog.ohlc_open"), value: formatPrice(legendCandle.open, assetType), ch: legendCh.price },
                      { label: t("dialog.ohlc_high"), value: formatPrice(legendCandle.high, assetType), ch: legendCh.price, className: "text-emerald-400" },
                      { label: t("dialog.ohlc_low"), value: formatPrice(legendCandle.low, assetType), ch: legendCh.price, className: "text-rose-400" },
                      { label: t("dialog.ohlc_close"), value: formatPrice(legendCandle.close, assetType), ch: legendCh.price, className: dirColor },
                      // Yahoo often has no volume for a crypto intraday
                      // candle (a genuine 24/7 zero is impossible), so show
                      // "—" for a missing bar instead of a misleading "0".
                      { label: t("table.volume").toUpperCase(), value: legendCandle.volume > 0 ? formatVolume(legendCandle.volume) : "—", ch: legendCh.volume },
                    ].map(({ label, value, ch, className }) => (
                      <span key={label} className="whitespace-nowrap">
                        <span className="text-muted-foreground">{label} </span>
                        <span
                          className={cn("inline-block", className)}
                          style={{ minWidth: `${ch}ch` }}
                        >
                          {value}
                        </span>
                      </span>
                    ))}
                  </div>
                );
              })()}
            <div ref={plotRef} className={PLOT_HEIGHT}>
              {VB_W > 0 && (
            <svg
              ref={svgRef}
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${VB_W} ${VB_H}`}
              className="block"
              role="img"
            >
              {/* exchange-style brand watermark: RABALABA, big and faint,
                  centered behind the price action (bottom-most layer). */}
              <text
                x={(CHART_LEFT + PROJ_X) / 2}
                y={CHART_TOP + CHART_H / 2}
                textAnchor="middle"
                dominantBaseline="central"
                className="select-none"
                fontSize={Math.min(54, VB_W / 9)}
                fontWeight={900}
                letterSpacing="0.02em"
                opacity={0.07}
              >
                <tspan className="fill-foreground">RABALABA</tspan>
              </text>

              {/* price axis: horizontal gridlines + right-gutter labels; the
                  band holding pinned level pills gets no ticks. */}
              {niceTicks(
                priceDomain.min,
                priceDomain.max,
                Math.max(3, Math.round(CHART_H / 64)),
              )
                .filter(
                  (p) =>
                    (p >= priceDomain.lo || !priceDomain.pinnedBelow.length) &&
                    (p <= priceDomain.hi || !priceDomain.pinnedAbove.length) &&
                    pillYs.every((py) => Math.abs(y(p) - py) > PILL_H / 2 + 2),
                )
                .map((p, i) => {
                const py = y(p);
                return (
                  <g key={`price-tick-${i}`}>
                    {showGrid && (
                      <line
                        x1={CHART_LEFT}
                        y1={py}
                        x2={PROJ_X}
                        y2={py}
                        className="stroke-border"
                        strokeWidth={1}
                        opacity={0.5}
                      />
                    )}
                    <text
                      x={PROJ_X + 4}
                      y={py}
                      dominantBaseline="central"
                      textAnchor="start"
                      className="fill-muted-foreground"
                      fontSize={11}
                    >
                      {formatPrice(p, assetType)}
                    </text>
                  </g>
                );
              })}

              {/* date axis: vertical gridlines + bottom labels */}
              {dateTickIndices(
                view.length,
                Math.max(2, Math.floor((PROJ_X - CHART_LEFT) / 72)),
              ).map((idx, i, arr) => {
                const cx = candleGeo[idx].cx;
                const anchor =
                  i === 0 ? "start" : i === arr.length - 1 ? "end" : "middle";
                return (
                  <g key={`date-tick-${idx}`}>
                    {showGrid && (
                      <line
                        x1={cx}
                        y1={CHART_TOP}
                        x2={cx}
                        y2={CHART_BOTTOM}
                        className="stroke-border"
                        strokeWidth={1}
                        opacity={0.5}
                      />
                    )}
                    <text
                      x={cx}
                      y={CHART_BOTTOM + 12}
                      textAnchor={anchor}
                      className="fill-muted-foreground"
                      fontSize={11}
                    >
                      {formatDayMonth(view[idx].timestamp, i18n.language)}
                    </text>
                  </g>
                );
              })}

              {/* profit / risk zone shading */}
              {showZones && (
                <>
                  <rect
                    x={CHART_LEFT}
                    y={profit.top}
                    width={PROJ_X - CHART_LEFT}
                    height={profit.height}
                    className="fill-emerald-400/10"
                  />
                  {risk && (
                    <rect
                      x={CHART_LEFT}
                      y={risk.top}
                      width={PROJ_X - CHART_LEFT}
                      height={risk.height}
                      className="fill-rose-400/10"
                    />
                  )}
                </>
              )}

              {/* crosshair guide lines (behind the candles; the value pills
                  draw last so they sit on top of everything). Both lines share
                  the same dashed style — no highlight band. */}
              {crosshair && (
                <g className="pointer-events-none">
                  <line
                    x1={crosshair.cx}
                    y1={CHART_TOP}
                    x2={crosshair.cx}
                    y2={CHART_BOTTOM}
                    className="stroke-muted-foreground"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                  <line
                    x1={CHART_LEFT}
                    y1={crosshair.crossY}
                    x2={PROJ_X}
                    y2={crosshair.crossY}
                    className="stroke-muted-foreground"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.7}
                  />
                </g>
              )}

              {/* candles */}
              {candleGeo.map((g, i) => (
                <g
                  key={i}
                  className={
                    g.up ? PALETTE.positive.text : PALETTE.negative.text
                  }
                >
                  <line
                    x1={g.cx}
                    y1={g.yHigh}
                    x2={g.cx}
                    y2={g.yLow}
                    className="stroke-current"
                    strokeWidth={1}
                  />
                  <rect
                    x={g.cx - g.bodyW / 2}
                    y={g.bodyTop}
                    width={g.bodyW}
                    height={g.bodyH}
                    className="fill-current"
                  />
                </g>
              ))}

              {/* Volume bars at the base of the chart */}
              {showVolume &&
                maxVolume > 0 &&
                candleGeo.map((g, i) => {
                  const vol = g.candle.volume ?? 0;
                  if (vol <= 0) return null;
                  const barH = (vol / maxVolume) * (CHART_H * 0.22);
                  const barY = CHART_BOTTOM - barH;
                  return (
                    <rect
                      key={`vol-${i}`}
                      x={g.cx - g.bodyW / 2}
                      y={barY}
                      width={g.bodyW}
                      height={barH}
                      className={cn(
                        "pointer-events-none opacity-25",
                        g.up ? "fill-emerald-400" : "fill-rose-400",
                      )}
                    />
                  );
                })}

              {/* Bollinger Bands Overlay */}
              {bbChannelPath && (
                <path
                  d={bbChannelPath}
                  className="pointer-events-none fill-sky-500/10"
                />
              )}
              {bbUpperPath && (
                <path
                  d={bbUpperPath}
                  className="pointer-events-none fill-none stroke-sky-400/60"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              )}
              {bbLowerPath && (
                <path
                  d={bbLowerPath}
                  className="pointer-events-none fill-none stroke-sky-400/60"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              )}

              {/* Trend overlays: fast = chart accent, slow = warning amber, macro = white. */}
              {emaFastPath && (
                <path
                  d={emaFastPath}
                  className="pointer-events-none fill-none stroke-chart-2"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {emaSlowPath && (
                <path
                  d={emaSlowPath}
                  className="pointer-events-none fill-none"
                  stroke={PALETTE.warning.fill}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {emaMacroPath && (
                <path
                  d={emaMacroPath}
                  className="pointer-events-none fill-none stroke-white"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* RSI Sub-Panel */}
              {showRsi && (
                <g className="pointer-events-none">
                  <rect
                    x={CHART_LEFT}
                    y={rsiTop}
                    width={PROJ_X - CHART_LEFT}
                    height={rsiH}
                    className="fill-background/85 stroke-border/50"
                    strokeWidth={1}
                    rx={4}
                  />
                  {(
                    [
                      [70, "stroke-rose-400/60"],
                      [30, "stroke-emerald-400/60"],
                    ] as const
                  ).map(([level, color]) => (
                    <line
                      key={level}
                      x1={CHART_LEFT}
                      y1={rsiY(level)}
                      x2={PROJ_X}
                      y2={rsiY(level)}
                      className={color}
                      strokeWidth={1}
                      strokeDasharray="2 2"
                    />
                  ))}
                  {rsiPath && (
                    <path
                      d={rsiPath}
                      className="fill-none stroke-purple-400"
                      strokeWidth={1.5}
                    />
                  )}
                  <text
                    x={CHART_LEFT + 6}
                    y={rsiTop + 12}
                    className="fill-muted-foreground text-[9px] font-mono"
                  >
                    RSI (14)
                  </text>
                </g>
              )}

              {/* level lines + labels. Levels beyond the focus range stack at
                  the plot edge as a pill + chevron (no line). */}
              {levelMarks.map(({ lvl, lineY, dir }, i) => {
                const py = pillYs[i];
                const active = hoveredLevel === lvl.key;
                // combined level + price badge with a divider
                const cells: PillCell[] = [
                  { text: pillText(lvl), emphasis: true },
                  { text: formatPrice(lvl.price, assetType) },
                ];
                const bx = VB_W - PAD_X - pillCellsWidth(cells);
                return (
                  <g
                    key={lvl.key}
                    className={LEVEL_COLOR[lvl.kind]}
                    onMouseEnter={() => setHoveredLevel(lvl.key)}
                    onMouseLeave={() => setHoveredLevel(null)}
                  >
                    {lineY === null ? (
                      <polygon
                        points={`${bx - 7},${py + dir * 4} ${bx - 11},${py - dir * 3} ${bx - 3},${py - dir * 3}`}
                        className="fill-current"
                      />
                    ) : (
                      <>
                        {/* invisible thick hit-line */}
                        <line
                          x1={CHART_LEFT}
                          y1={lineY}
                          x2={PROJ_X}
                          y2={lineY}
                          stroke="transparent"
                          strokeWidth={12}
                        />
                        <line
                          x1={CHART_LEFT}
                          y1={lineY}
                          x2={PROJ_X}
                          y2={lineY}
                          className="stroke-current"
                          strokeWidth={active ? 2 : 1}
                          strokeDasharray={lvl.kind === "entry" ? "1 0" : "5 4"}
                          opacity={active ? 1 : 0.85}
                        />
                      </>
                    )}
                    <ChartPill
                      cells={cells}
                      x={bx}
                      cy={py}
                      opacity={active ? 1 : 0.95}
                    />
                  </g>
                );
              })}

              {/* entry / close markers: arrow at (time, price) + level-style badge */}
              {markerGeo.map((m, i) => {
                // Match the level color language: entry neutral, close by P/L.
                const colorClass =
                  m.kind === "entry"
                    ? "text-muted-foreground"
                    : m.outcome === "loss"
                      ? "text-rose-400"
                      : m.outcome === "profit"
                        ? "text-emerald-400"
                        : "text-muted-foreground";
                const arrowH = 7;
                const arrowHalf = 5;
                const word = m.label ?? (m.kind === "entry" ? t("journal.entry_marker") : t("journal.close_marker"));
                // Keep the marker badge clean: just the action word, no date /
                // price cells (those read off the axis + level badges already).
                const cells: PillCell[] = [{ text: word, emphasis: true }];
                const bw = pillCellsWidth(cells);
                const clampCy = (v: number) =>
                  Math.min(
                    CHART_BOTTOM - PILL_H / 2,
                    Math.max(CHART_TOP + PILL_H / 2, v),
                  );

                // Out-of-range: clamp to the edge with an outward chevron so the
                // event still reads at its real price, flagged as off-screen.
                if (m.outOfRange) {
                  const atStart = m.edge === "start";
                  const baseX = atStart ? m.cx + arrowH : m.cx - arrowH;
                  const chevron = `${m.cx},${m.py} ${baseX},${m.py - arrowHalf} ${baseX},${m.py + arrowHalf}`;
                  const above = markerLabelAbove(i);
                  const labelCy = clampCy(
                    above ? m.py - PILL_H / 2 - 4 : m.py + PILL_H / 2 + 4,
                  );
                  const labelX = atStart ? CHART_LEFT : PROJ_X - bw;
                  const nearY = above
                    ? labelCy + PILL_H / 2
                    : labelCy - PILL_H / 2;
                  return (
                    <g key={`marker-${m.kind}-${i}`} className={colorClass}>
                      {/* dashed tail emphasizing the event lies off-screen */}
                      <line
                        x1={m.cx}
                        y1={m.py}
                        x2={baseX}
                        y2={m.py}
                        className="stroke-current"
                        strokeWidth={1}
                        strokeDasharray="3 2"
                        opacity={0.6}
                      />
                      {/* leader connecting the price point to the badge */}
                      <line
                        x1={m.cx}
                        y1={m.py}
                        x2={m.cx}
                        y2={nearY}
                        className="stroke-current"
                        strokeWidth={1}
                        opacity={0.6}
                      />
                      <polygon points={chevron} className="fill-current" />
                      <ChartPill
                        cells={cells}
                        x={labelX}
                        cy={labelCy}
                        opacity={1}
                      />
                    </g>
                  );
                }

                // In-range: label side by price rank (see markerLabelAbove).
                const pointsUp = !markerLabelAbove(i);
                const baseY = pointsUp ? m.py + arrowH : m.py - arrowH;
                const tri = `${m.cx},${m.py} ${m.cx - arrowHalf},${baseY} ${m.cx + arrowHalf},${baseY}`;
                const gap = 4;
                const labelCy = clampCy(
                  pointsUp
                    ? baseY + gap + PILL_H / 2
                    : baseY - gap - PILL_H / 2,
                );
                const labelX = Math.min(
                  PROJ_X - bw,
                  Math.max(CHART_LEFT, m.cx - bw / 2),
                );
                const nearY = pointsUp
                  ? labelCy - PILL_H / 2
                  : labelCy + PILL_H / 2;

                return (
                  <g key={`marker-${m.kind}-${i}`} className={colorClass}>
                    {/* leader line from the price point to the badge */}
                    <line
                      x1={m.cx}
                      y1={m.py}
                      x2={m.cx}
                      y2={nearY}
                      className="stroke-current"
                      strokeWidth={1}
                      opacity={0.6}
                    />
                    <polygon points={tri} className="fill-current" />
                    <ChartPill
                      cells={cells}
                      x={labelX}
                      cy={labelCy}
                      opacity={1}
                    />
                  </g>
                );
              })}

              {lastCandle &&
                lastY !== null &&
                (() => {
                  const ly = lastY;
                  const py = pillYs[levelMarks.length];
                  const text = formatPrice(lastCandle.close, assetType);
                  const w = pillCellWidth(text);
                  const bx = VB_W - PAD_X - w;
                  const dir = lastAbove >= 0 ? -1 : 1;
                  const up = lastCandle.close >= lastCandle.open;
                  return (
                    <g
                      className={cn(
                        "pointer-events-none",
                        up ? PALETTE.positive.text : PALETTE.negative.text,
                      )}
                    >
                      {lastPinned ? (
                        <polygon
                          points={`${bx - 7},${py + dir * 4} ${bx - 11},${py - dir * 3} ${bx - 3},${py - dir * 3}`}
                          className="fill-current"
                        />
                      ) : (
                        <line
                          x1={CHART_LEFT}
                          y1={ly}
                          x2={PROJ_X}
                          y2={ly}
                          className="stroke-current"
                          strokeWidth={1}
                          strokeDasharray="1 3"
                        />
                      )}
                      <rect
                        x={bx}
                        y={py - PILL_H / 2}
                        width={w}
                        height={PILL_H}
                        rx={3}
                        className="fill-current"
                      />
                      <text
                        x={VB_W - PAD_X - w / 2}
                        y={py}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="fill-background"
                        fontSize={12}
                        fontWeight={600}
                      >
                        {text}
                      </text>
                    </g>
                  );
                })()}

              {/* candle hover hit areas */}
              {candleGeo.map((g, i) => (
                <rect
                  key={`hit-${i}`}
                  x={g.cx - slot / 2}
                  y={CHART_TOP}
                  width={slot}
                  height={CHART_H}
                  fill="transparent"
                  onMouseEnter={() => setHoveredCandle(i)}
                  onMouseLeave={() => setHoveredCandle(null)}
                />
              ))}

              {/* crosshair value pills — drawn LAST so the price pill overrides
                  the level badges and the time pill overrides the date axis
                  labels (like a real trading terminal). */}
              {crosshair && (
                <g className="pointer-events-none">
                  <rect
                    x={PROJ_X}
                    y={crosshair.crossY - 9}
                    width={VB_W - PAD_X - PROJ_X}
                    height={18}
                    rx={2}
                    className="fill-foreground"
                  />
                  <text
                    x={PROJ_X + 4}
                    y={crosshair.crossY}
                    dominantBaseline="central"
                    textAnchor="start"
                    className="fill-background"
                    fontSize={11}
                  >
                    {crosshair.priceStr}
                  </text>
                  <rect
                    x={crosshair.timeCx - crosshair.timeW / 2}
                    y={CHART_BOTTOM + 1}
                    width={crosshair.timeW}
                    height={AXIS_B - 1}
                    rx={2}
                    className="fill-foreground"
                  />
                  <text
                    x={crosshair.timeCx}
                    y={CHART_BOTTOM + 1 + (AXIS_B - 1) / 2}
                    dominantBaseline="central"
                    textAnchor="middle"
                    className="fill-background"
                    fontSize={11}
                  >
                    {crosshair.timeStr}
                  </text>
                </g>
              )}
            </svg>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* numeric panel: R:R · Entry · SL · TP1 · TP2 · TP3 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="overflow-hidden border border-border bg-muted/50 transition-colors hover:border-primary">
          <CardContent className="flex flex-col gap-1.5">
            <span className="text-[10px] text-muted-foreground">
              {t("dialog.risk_reward")}
            </span>
            <span className="text-base font-bold leading-none">
              1 : {formatRatio(model.riskReward)}
            </span>
          </CardContent>
        </Card>
        {model.levels.map((lvl) => (
          <Card
            key={lvl.key}
            onMouseEnter={() => setHoveredLevel(lvl.key)}
            onMouseLeave={() => setHoveredLevel(null)}
            className={cn(
              "overflow-hidden border bg-muted/50 transition-colors",
              hoveredLevel === lvl.key ? "border-primary" : "border-border",
            )}
          >
            <CardContent className="flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-1">
                <span className={cn("text-[10px]", LEVEL_COLOR[lvl.kind])}>
                  {lvl.kind === "profit"
                    ? `${t("dialog.take_profit")} ${lvl.key.slice(2)}`
                    : t(`dialog.${lvl.labelKey}`)}
                </span>
                {lvl.kind === "entry" ? (
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-md text-[10px] font-semibold uppercase tracking-wider",
                      SIGNAL_COLORS[model.signal].bg,
                      SIGNAL_COLORS[model.signal].text,
                      SIGNAL_COLORS[model.signal].border,
                    )}
                  >
                    {t(SIGNAL_LABEL_KEYS[model.signal])}
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-md text-[10px] font-semibold uppercase tracking-wider",
                      lvl.kind === "risk"
                        ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                        : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
                    )}
                  >
                    {lvl.kind === "risk" ? "-" : "+"}
                    {lvl.rMultiple.toFixed(1)}R
                  </Badge>
                )}
              </div>
              <span className="text-base font-bold leading-none">
                {formatPrice(lvl.price, assetType)}
              </span>
              {lvl.kind !== "entry" && (
                <span
                  className={cn(
                    "text-[10px] font-medium",
                    LEVEL_COLOR[lvl.kind],
                  )}
                >
                  {lvl.pctFromCurrent >= 0 ? "+" : ""}
                  {lvl.pctFromCurrent.toFixed(2)}%
                </span>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
