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
import {
  BADGE,
  PALETTE,
  SIGNAL_COLORS,
  SIGNAL_LABEL_KEYS,
  badgeClass,
} from "@/constants";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { FilterGroup } from "@/components/shared/filter-group";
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
  Settings,
  Activity,
  BarChart2,
  GitCommitHorizontal,
  Waves,
} from "lucide-react";
import {
  calculateEMASeries,
  calculateBollingerBandsSeries,
} from "@/core/engine/indicators";
import type { TradingPlan, AssetType, SignalDirection } from "@/types/asset";
import type { NormalizedYahooCandle } from "@/core/market/candles";
import {
  buildRibbonSegments,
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
  resolveNextViewport,
  type ChartViewport,
  type LevelKey,
  type LevelKind,
  type ChartMarker,
  type RunnerLadder,
  type SetupLevel,
} from "../model/trade-setup-model";
import {
  calculateStochRSISeries,
  computeEmaRibbon,
  computeKeyLevels,
  isHourlyCandleSeries,
  resampleChartTimeframe,
  type ChartShareSnapshot,
  type ChartTimeframe,
  type KeyPriceLevel,
} from "../model/chart-indicators";

// The SVG viewBox is its measured CSS size divided by UI_SCALE (see `size`):
// chips and labels keep a crisp terminal size across screens while the height
// scales smoothly with the viewport.
const UI_SCALE = 0.8;
const PAD_T = 12;
const PAD_B = 6;
const PAD_X = 8;
const AXIS_B = 16; // bottom band for the date axis labels
const CHART_TOP = PAD_T;
const CHART_LEFT = PAD_X;
const EMA_FAST_PERIOD = 20;
const EMA_SLOW_PERIOD = 50;
const EMA_MACRO_PERIOD = 200;

/** In-chart icon controls (reset, settings): the terminal refresh affordance. */
const CHART_CONTROL =
  "h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer";

/** Default bar spacing (viewBox units = 4.5 CSS px): readable candlestick density. */
const BAR_W = 5.5;

/** Plot height follows the viewport; expands cleanly when oscillator pane is active. */
const PLOT_HEIGHT_COMPACT =
  "h-[clamp(260px,calc(85vh_-_390px),360px)] sm:h-[clamp(300px,calc(85vh_-_340px),430px)]";
const PLOT_HEIGHT_WITH_OSC =
  "h-[clamp(310px,calc(85vh_-_330px),420px)] sm:h-[clamp(360px,calc(85vh_-_280px),490px)]";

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
// than a plain char count.
const CELL_PAD = 14;
const EMPHASIS_CHAR_W = 7.4;
const NORMAL_CHAR_W = 6.5;

/** Tightest zoom: fewer raw candles than this and the bars lose meaning. */
const MIN_SPAN = 12;

/** Widest zoom: bars keep their native interval, capped to avoid sub-pixel slivers. */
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

/** Osiris key-level colors: distinct from TP (emerald) and SL (rose). */
const KEY_LEVEL_COLOR: Record<KeyPriceLevel["kind"], string> = {
  high: "text-amber-500 dark:text-amber-400",
  low: "text-sky-500 dark:text-sky-400",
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
 * cells. Color is inherited from the parent `<g>` via `currentColor`.
 */
function ChartPill({
  cells,
  x,
  cy,
  opacity = 0.95,
}: {
  cells: PillCell[];
  x: number;
  cy: number;
  opacity?: number;
}) {
  const widths = cells.map((c) => pillCellWidth(c.text, c.emphasis));
  const bw = widths.reduce((a, b) => a + b, 0);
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
                opacity={0.45}
              />
            )}
            <text
              x={cellX + cw / 2}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-current"
              fontSize={c.emphasis ? 10.5 : 11.5}
              fontWeight={c.emphasis ? 700 : 600}
              style={c.emphasis ? { letterSpacing: "0.04em" } : undefined}
            >
              {c.text}
            </text>
          </g>
        );
      })}
    </>
  );
}

const TIMEFRAME_OPTIONS: Array<{ value: ChartTimeframe; labelKey: string }> = [
  { value: "1h", labelKey: "dialog.chart_tf_1h" },
  { value: "4h", labelKey: "dialog.chart_tf_4h" },
  { value: "1d", labelKey: "dialog.chart_tf_1d" },
];

/** Window range quick-buttons per timeframe (localized via dialog.chart_range_*). */
const RANGE_PRESETS_BY_TF: Record<
  ChartTimeframe,
  Array<{ id: string; labelKey: string; bars: number | null }>
> = {
  "1h": [
    { id: "3d", labelKey: "dialog.chart_range_3d", bars: 72 },
    { id: "1w", labelKey: "dialog.chart_range_1w", bars: 168 },
    { id: "2w", labelKey: "dialog.chart_range_2w", bars: 336 },
    { id: "all", labelKey: "dialog.chart_range_all", bars: null },
  ],
  "4h": [
    { id: "1w", labelKey: "dialog.chart_range_1w", bars: 42 },
    { id: "2w", labelKey: "dialog.chart_range_2w", bars: 84 },
    { id: "1m", labelKey: "dialog.chart_range_1m", bars: 180 },
    { id: "all", labelKey: "dialog.chart_range_all", bars: null },
  ],
  "1d": [
    { id: "1m", labelKey: "dialog.chart_range_1m", bars: 30 },
    { id: "2m", labelKey: "dialog.chart_range_2m", bars: 60 },
    { id: "all", labelKey: "dialog.chart_range_all", bars: null },
  ],
};

interface TradeSetupChartProps {
  candles: NormalizedYahooCandle[];
  /** Optional trade plan — when absent or signal is neutral, chart still
   *  renders full Tradoor/Osiris analysis without TP/SL setup overlays. */
  plan?: TradingPlan | null;
  signal?: SignalDirection;
  assetType: AssetType;
  currentPrice: number;
  /** Controlled chart timeframe (optional; defaults to internal 1h state). */
  timeframe?: ChartTimeframe;
  onTimeframeChange?: (tf: ChartTimeframe) => void;
  showRibbon?: boolean;
  onShowRibbonChange?: (show: boolean) => void;
  showKeyLevels?: boolean;
  onShowKeyLevelsChange?: (show: boolean) => void;
  showEma20?: boolean;
  showEma50?: boolean;
  showEma200?: boolean;
  showBollingerBands?: boolean;
  showVolume?: boolean;
  onShowVolumeChange?: (show: boolean) => void;
  showRsi?: boolean;
  onShowRsiChange?: (show: boolean) => void;
  showStochRsi?: boolean;
  onShowStochRsiChange?: (show: boolean) => void;
  showZones?: boolean;
  showGrid?: boolean;
  /** Optional entry/close annotations plotted on the candles (journal view). */
  markers?: ChartMarker[];
  /** Engine-v8 runner rungs + active stop (journal view); chart only. */
  runner?: RunnerLadder;
  /** Optional dialog action buttons (Ask Sensei, Share) aligned beside Reset & Settings. */
  actions?: ReactNode;
  /** The chart settings menu, shown in the top-right controls. */
  settings?: ReactNode;
  /** Live ref updated with active timeframe and visible candle range for Share PNG. */
  snapshotRef?: { current: ChartShareSnapshot | null };
  /** Optional heading for the 1-row execution plan strip below the chart. */
  planTitle?: ReactNode;
  /** Optional footer bar rendered beneath the execution plan level grid. */
  planFooter?: ReactNode;
}

export interface TradeSetupChartSettingsProps {
  showRibbon?: boolean;
  onShowRibbonChange?: (show: boolean) => void;
  showKeyLevels?: boolean;
  onShowKeyLevelsChange?: (show: boolean) => void;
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
  showStochRsi?: boolean;
  onShowStochRsiChange?: (show: boolean) => void;
  showZones?: boolean;
  onShowZonesChange?: (show: boolean) => void;
  showGrid?: boolean;
  onShowGridChange?: (show: boolean) => void;
}

export function TradeSetupChartSettings({
  showRibbon = true,
  onShowRibbonChange,
  showKeyLevels = true,
  onShowKeyLevelsChange,
  showEma20 = false,
  onShowEma20Change,
  showEma50 = false,
  onShowEma50Change,
  showEma200 = false,
  onShowEma200Change,
  showBollingerBands = false,
  onShowBollingerBandsChange,
  showVolume = true,
  onShowVolumeChange,
  showRsi = false,
  onShowRsiChange,
  showStochRsi = false,
  onShowStochRsiChange,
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
        ...(onShowRibbonChange
          ? [
              {
                checked: showRibbon,
                onChange: onShowRibbonChange,
                icon: <Waves className="size-3.5 text-emerald-400 shrink-0" />,
                name: t("dialog.ema_ribbon"),
                hint: t("dialog.ema_ribbon_hint"),
              },
            ]
          : []),
        { checked: showEma20, onChange: onShowEma20Change, icon: swatch("bg-chart-2"), name: "EMA 20", hint: t("dialog.ema_fast") },
        { checked: showEma50, onChange: onShowEma50Change, icon: swatch("bg-amber-400"), name: "EMA 50", hint: t("dialog.ema_slow") },
        { checked: showEma200, onChange: onShowEma200Change, icon: swatch("bg-foreground"), name: "EMA 200", hint: t("dialog.ema_macro") },
      ],
    },
    {
      label: t("dialog.indicators"),
      items: [
        ...(onShowKeyLevelsChange
          ? [
              {
                checked: showKeyLevels,
                onChange: onShowKeyLevelsChange,
                icon: (
                  <GitCommitHorizontal className="size-3.5 text-amber-400 shrink-0" />
                ),
                name: t("dialog.key_levels"),
                hint: t("dialog.key_levels_hint"),
              },
            ]
          : []),
        { checked: showBollingerBands, onChange: onShowBollingerBandsChange, icon: swatch("bg-sky-400"), name: t("dialog.bollinger_bands"), hint: "20, 2" },
        { checked: showRsi, onChange: onShowRsiChange, icon: <Activity className="size-3.5 text-sky-400 shrink-0" />, name: t("dialog.rsi_oscillator"), hint: "14" },
        ...(onShowStochRsiChange
          ? [
              {
                checked: showStochRsi,
                onChange: onShowStochRsiChange,
                icon: <Activity className="size-3.5 text-violet-400 shrink-0" />,
                name: t("dialog.stoch_rsi_oscillator"),
                hint: "14,14,3,3",
              },
            ]
          : []),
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
        className="w-60 p-1.5 rounded-xl shadow-lg ring-0 border border-border bg-popover/95 backdrop-blur-md"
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
  signal = "neutral",
  assetType,
  currentPrice,
  timeframe,
  onTimeframeChange,
  showRibbon = true,
  showKeyLevels = true,
  showEma20 = false,
  showEma50 = false,
  showEma200 = false,
  showBollingerBands = false,
  showVolume = true,
  showRsi = false,
  showStochRsi = false,
  showZones = true,
  showGrid = true,
  markers,
  runner,
  actions,
  settings,
  snapshotRef,
  planTitle,
  planFooter,
}: TradeSetupChartProps) {
  const { t, i18n } = useTranslation();
  const [internalTf, setInternalTf] = useState<ChartTimeframe>("1h");
  const [hoveredCandle, setHoveredCandle] = useState<number | null>(null);
  const [hoveredLevel, setHoveredLevel] = useState<LevelKey | null>(null);
  const [overPriceAxis, setOverPriceAxis] = useState(false);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const activeTf = timeframe ?? internalTf;
  const handleTimeframeChange = useCallback(
    (next: ChartTimeframe) => {
      if (onTimeframeChange) onTimeframeChange(next);
      else setInternalTf(next);
    },
    [onTimeframeChange],
  );

  const hourlySeries = useMemo(() => isHourlyCandleSeries(candles), [candles]);
  const effectiveTf: ChartTimeframe = hourlySeries ? activeTf : "1h";
  const tfCandles = useMemo(
    () => resampleChartTimeframe(candles, effectiveTf),
    [candles, effectiveTf],
  );

  const hasOscPane = showRsi || showStochRsi;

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
  const TOTAL_PLOT_H = Math.max(120, VB_H - PAD_T - PAD_B - AXIS_B);
  const PANE_GAP = hasOscPane ? 10 : 0;
  const OSC_H = hasOscPane ? Math.max(76, Math.round(TOTAL_PLOT_H * 0.27)) : 0;
  const CHART_H = Math.max(80, TOTAL_PLOT_H - OSC_H - PANE_GAP);
  const CHART_BOTTOM = CHART_TOP + CHART_H;
  const OSC_TOP = CHART_BOTTOM + PANE_GAP;
  const OSC_BOTTOM = OSC_TOP + OSC_H;
  const FULL_PLOT_BOTTOM = hasOscPane ? OSC_BOTTOM : CHART_BOTTOM;

  const hasActivePlan = Boolean(plan) && signal !== "neutral";
  const model = useMemo(
    () =>
      hasActivePlan && plan
        ? buildTradeSetupModel(candles, plan, signal, currentPrice)
        : null,
    [hasActivePlan, candles, plan, signal, currentPrice],
  );

  // Levels drawn on the chart: the plan, plus a runner's rungs past TP3.
  const chartLevels = useMemo<SetupLevel[]>(() => {
    if (!model) return [];
    if (!runner) return model.levels;
    const levels = [
      ...model.levels,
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

  // Osiris structural key levels from raw 1H history.
  const keyLevels = useMemo(() => computeKeyLevels(candles), [candles]);

  // Tradoor EMA 12/25 ribbon + Bull/Bear crossovers on active TF.
  const ribbon = useMemo(() => computeEmaRibbon(tfCandles), [tfCandles]);

  // Full 1:1 candle-aligned RSI + StochRSI(14,14,3,3) for the dedicated sub-pane.
  const oscSeries = useMemo(() => {
    const closes = tfCandles.map((c) => c.close);
    return calculateStochRSISeries(closes, 14, 14, 3, 3);
  }, [tfCandles]);

  // Right price column auto-sizes to the widest pill (trade levels, Osiris
  // key levels, or price ticks), leaving maximum width for candlesticks.
  const pillText = (lvl: SetupLevel) => lvl.label ?? lvl.key.toUpperCase();
  const lastCandle = tfCandles.at(-1);
  const axisW = useMemo(() => {
    const sampleLast = lastCandle
      ? pillCellWidth(formatPrice(lastCandle.close, assetType))
      : 54;
    const planWidths = chartLevels.map((l) =>
      pillWidth(pillText(l), formatPrice(l.price, assetType)),
    );
    const keyWidths = showKeyLevels
      ? keyLevels.map((k) =>
          pillWidth(k.label, formatPrice(k.price, assetType)),
        )
      : [];
    return Math.max(64, sampleLast, ...planWidths, ...keyWidths) + 8;
  }, [assetType, chartLevels, keyLevels, lastCandle, showKeyLevels]);
  const PROJ_X = VB_W - PAD_X - axisW;

  // ── Zoomable viewport ──────────────────────────────────────────────
  const focus = useMemo(() => {
    const entry = markers?.find((m) => m.kind === "entry");
    const close = markers?.find((m) => m.kind === "close");
    if (!entry || !close || tfCandles.length === 0) return null;
    const lo = tfCandles[0].timestamp;
    const hi = tfCandles[tfCandles.length - 1].timestamp;
    return entry.timestamp >= lo && close.timestamp <= hi
      ? { start: entry.timestamp, end: close.timestamp }
      : null;
  }, [markers, tfCandles]);

  const frameSpan = Math.min(
    Math.max(Math.round((PROJ_X - CHART_LEFT) / BAR_W), MIN_SPAN),
    MAX_VISIBLE,
  );
  const defaultViewport = useMemo(
    () =>
      defaultFrame(
        tfCandles.length,
        frameSpan,
        focus && {
          entryIdx: nearestIdx(tfCandles, focus.start),
          closeIdx: nearestIdx(tfCandles, focus.end),
        },
      ),
    [tfCandles, focus, frameSpan],
  );

  const [viewport, setViewport] = useState<ChartViewport | null>(null);
  const dataKey = tfCandles.length
    ? `${tfCandles[0].timestamp}:${tfCandles[tfCandles.length - 1].timestamp}:${tfCandles.length}`
    : "empty";
  const [prevDataKey, setPrevDataKey] = useState(dataKey);
  if (prevDataKey !== dataKey) {
    setPrevDataKey(dataKey);
    setViewport(null);
  }

  const vp = viewport ?? defaultViewport;
  const view = useMemo(
    () => tfCandles.slice(vp.start, vp.start + vp.span),
    [tfCandles, vp.start, vp.span],
  );

  // Seed optional EMAs & Bollinger Bands against the complete TF series.
  const ema = useMemo(() => {
    const closes = tfCandles.map((candle) => candle.close);
    return {
      fast: calculateEMASeries(closes, EMA_FAST_PERIOD),
      slow: calculateEMASeries(closes, EMA_SLOW_PERIOD),
      macro: calculateEMASeries(closes, EMA_MACRO_PERIOD),
    };
  }, [tfCandles]);

  const bb = useMemo(() => {
    const closes = tfCandles.map((candle) => candle.close);
    return calculateBollingerBandsSeries(closes, 20, 2);
  }, [tfCandles]);

  const visibleRibbon = useMemo(
    () => ({
      fast: ribbon.fast.slice(vp.start, vp.start + vp.span),
      slow: ribbon.slow.slice(vp.start, vp.start + vp.span),
    }),
    [ribbon.fast, ribbon.slow, vp.start, vp.span],
  );

  const visibleEma = useMemo(
    () => ({
      fast: ema.fast
        .slice(vp.start, vp.start + vp.span)
        .map((value, index) =>
          vp.start + index >= Math.min(EMA_FAST_PERIOD - 1, tfCandles.length - 1)
            ? value
            : null,
        ),
      slow: ema.slow
        .slice(vp.start, vp.start + vp.span)
        .map((value, index) =>
          vp.start + index >= Math.min(EMA_SLOW_PERIOD - 1, tfCandles.length - 1)
            ? value
            : null,
        ),
      // Fix warmup distortion: only draw EMA 200 once 200 bars actually exist.
      macro: ema.macro
        .slice(vp.start, vp.start + vp.span)
        .map((value, index) =>
          vp.start + index >= EMA_MACRO_PERIOD - 1 ? value : null,
        ),
    }),
    [ema, vp.start, vp.span, tfCandles.length],
  );

  const visibleBb = useMemo(
    () => ({
      upper: bb.upper.slice(vp.start, vp.start + vp.span),
      middle: bb.middle.slice(vp.start, vp.start + vp.span),
      lower: bb.lower.slice(vp.start, vp.start + vp.span),
    }),
    [bb, vp.start, vp.span],
  );

  const visibleOsc = useMemo(
    () => ({
      rsi: oscSeries.rsi.slice(vp.start, vp.start + vp.span),
      k: oscSeries.k.slice(vp.start, vp.start + vp.span),
      d: oscSeries.d.slice(vp.start, vp.start + vp.span),
    }),
    [oscSeries, vp.start, vp.span],
  );

  const maxVolume = useMemo(() => {
    let max = 0;
    for (let i = 0; i < view.length; i++) {
      const v = view[i].volume ?? 0;
      if (v > max) max = v;
    }
    return max;
  }, [view]);

  // Price domain fits visible candles + active price overlays + nearby trade
  // levels. Osiris key levels never force-widen the scale — only those within
  // the visible price window render.
  const priceDomain = useMemo(() => {
    const visibleSeries = [
      ...(showRibbon ? visibleRibbon.fast : []),
      ...(showRibbon ? visibleRibbon.slow : []),
      ...(showEma20 ? visibleEma.fast : []),
      ...(showEma50 ? visibleEma.slow : []),
      ...(showEma200 ? visibleEma.macro : []),
      ...(showBollingerBands ? visibleBb.upper : []),
      ...(showBollingerBands ? visibleBb.lower : []),
    ].filter((value): value is number => value !== null);
    return focusPriceDomain(
      [...view.flatMap((candle) => [candle.high, candle.low]), ...visibleSeries],
      chartLevels.map((lvl) => lvl.price),
      (PILL_H + 2) / CHART_H,
      lastCandle?.close,
    );
  }, [
    CHART_H,
    chartLevels,
    lastCandle,
    view,
    showRibbon,
    showEma20,
    showEma50,
    showEma200,
    showBollingerBands,
    visibleRibbon,
    visibleEma,
    visibleBb,
  ]);

  // Interaction plumbing: handlers read live values through refs so the native
  // non-passive wheel listener never sees stale state.
  const chartRef = useRef<HTMLDivElement | null>(null);
  const vpRef = useRef(vp);
  const lenRef = useRef(tfCandles.length);
  const defaultViewportRef = useRef(defaultViewport);
  const isAutoRef = useRef(viewport === null);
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
    lenRef.current = tfCandles.length;
    defaultViewportRef.current = defaultViewport;
    isAutoRef.current = viewport === null;
    if (snapshotRef) {
      snapshotRef.current = {
        timeframe: effectiveTf,
        start: vp.start,
        span: vp.span,
      };
    }
  });

  const applyViewport = useCallback(
    (
      start: number,
      span: number,
      presetId?: string,
      source?: "pan" | "zoom" | "preset",
    ) => {
      const len = lenRef.current;
      if (len === 0) return;
      const next = resolveNextViewport({
        start,
        span,
        len,
        minSpan: MIN_SPAN,
        maxVisible: MAX_VISIBLE,
        defaultViewport: defaultViewportRef.current,
        presetId,
        wasAuto: isAutoRef.current,
        source,
      });
      setViewport(next);
      setHoveredCandle(null);
    },
    [],
  );

  const selectRangeBars = useCallback(
    (bars: number | null, presetId: string) => {
      const len = lenRef.current;
      if (len === 0) return;
      const targetSpan =
        bars === null ? Math.min(len, MAX_VISIBLE) : Math.min(len, bars);
      applyViewport(len - targetSpan, targetSpan, presetId, "preset");
    },
    [applyViewport],
  );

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

      if (intent === "scroll") return;

      e.preventDefault();
      const cur = vpRef.current;
      if (intent === "pan") {
        let shift = Math.round((horizontalDelta / 300) * cur.span);
        if (shift === 0) shift = horizontalDelta > 0 ? 1 : -1;
        applyViewport(cur.start + shift, cur.span, undefined, "pan");
      } else {
        const vbX = point?.x ?? projXRef.current;
        const frac = Math.min(
          Math.max((vbX - CHART_LEFT) / (projXRef.current - CHART_LEFT), 0),
          1,
        );
        const span = Math.round(cur.span * Math.exp(e.deltaY * 0.0015));
        const anchor = cur.start + frac * cur.span;
        applyViewport(Math.round(anchor - frac * span), span, undefined, "zoom");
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
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) {
        return;
      }
      drag.moved = true;
      drag.lastX = e.clientX;
      setHoverY(null);
    }
    const cur = vpRef.current;
    const plotPx = (projXRef.current - CHART_LEFT) * UI_SCALE;
    const shift = Math.round((-(e.clientX - drag.lastX) / plotPx) * cur.span);
    if (shift !== 0) {
      drag.lastX = e.clientX;
      applyViewport(cur.start + shift, cur.span, undefined, "pan");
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

  const priceFromY = (yc: number) => {
    const ratio = 1 - (yc - CHART_TOP) / CHART_H;
    return priceDomain.min + ratio * (priceDomain.max - priceDomain.min);
  };

  const slot = view.length > 0 ? (PROJ_X - CHART_LEFT) / view.length : 0;
  const xAt = useCallback(
    (idx: number) => CHART_LEFT + (idx + 0.5) * slot,
    [slot],
  );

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
      const x = xAt(i);
      path += `${penDown ? " L" : "M"}${x.toFixed(1)} ${yMapper(value).toFixed(1)}`;
      penDown = true;
    }
    return path;
  };

  // Tradoor EMA 12/25 ribbon polygons (clean crossover joins).
  const ribbonSegments = useMemo(() => {
    if (!showRibbon || slot <= 0) return [];
    return buildRibbonSegments(visibleRibbon.fast, visibleRibbon.slow).map(
      (seg) => {
        let top = "";
        let bottom = "";
        let fastEdge = "";
        let slowEdge = "";
        for (let i = 0; i < seg.points.length; i++) {
          const pt = seg.points[i];
          const px = (CHART_LEFT + (pt.x + 0.5) * slot).toFixed(1);
          const yf = y(pt.fast).toFixed(1);
          const ys = y(pt.slow).toFixed(1);
          top += `${i === 0 ? "M" : " L"}${px} ${yf}`;
          bottom = ` L${px} ${ys}` + bottom;
          fastEdge += `${i === 0 ? "M" : " L"}${px} ${yf}`;
          slowEdge += `${i === 0 ? "M" : " L"}${px} ${ys}`;
        }
        return {
          side: seg.side,
          areaPath: top + bottom + " Z",
          fastEdge,
          slowEdge,
        };
      },
    );
  }, [showRibbon, visibleRibbon.fast, visibleRibbon.slow, slot, y]);

  // Visible Bull/Bear flip markers with horizontal de-cluttering (newest wins).
  const visibleFlips = useMemo(() => {
    if (!showRibbon || slot <= 0) return [];
    const inView = ribbon.flips.filter(
      (f) => f.index >= vp.start && f.index < vp.start + vp.span,
    );
    const kept: Array<{
      index: number;
      localIdx: number;
      side: "bull" | "bear";
      cx: number;
      anchorY: number;
    }> = [];
    let lastBullX = Infinity;
    let lastBearX = Infinity;
    for (let i = inView.length - 1; i >= 0; i--) {
      const f = inView[i];
      const localIdx = f.index - vp.start;
      const bar = view[localIdx];
      if (!bar) continue;
      const cx = xAt(localIdx);
      if (f.side === "bull") {
        if (Math.abs(lastBullX - cx) < 52) continue;
        lastBullX = cx;
        kept.push({
          index: f.index,
          localIdx,
          side: "bull",
          cx,
          anchorY: Math.min(CHART_BOTTOM - 30, y(bar.low) + 4),
        });
      } else {
        if (Math.abs(lastBearX - cx) < 52) continue;
        lastBearX = cx;
        kept.push({
          index: f.index,
          localIdx,
          side: "bear",
          cx,
          anchorY: Math.max(CHART_TOP + 30, y(bar.high) - 4),
        });
      }
    }
    return kept;
  }, [showRibbon, slot, ribbon.flips, vp.start, vp.span, view, xAt, y, CHART_BOTTOM]);

  const emaFastPath = showEma20 ? linePath(visibleEma.fast, y) : "";
  const emaSlowPath = showEma50 ? linePath(visibleEma.slow, y) : "";
  const emaMacroPath = showEma200 ? linePath(visibleEma.macro, y) : "";
  const bbUpperPath = showBollingerBands ? linePath(visibleBb.upper, y) : "";
  const bbLowerPath = showBollingerBands ? linePath(visibleBb.lower, y) : "";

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
      const x = xAt(i);
      topPath += `${topPath ? " L" : "M"}${x} ${y(u)}`;
      bottomPath = ` L${x} ${y(l)}` + bottomPath;
    }
    return topPath ? topPath + bottomPath + " Z" : "";
  }, [showBollingerBands, visibleBb.upper, visibleBb.lower, xAt, y]);

  // Dedicated oscillator sub-pane coordinate mapping (0..100).
  const oscPadTop = 14;
  const oscPadBottom = 6;
  const oscInnerH = Math.max(24, OSC_H - oscPadTop - oscPadBottom);
  const oscY = useCallback(
    (val: number) =>
      OSC_TOP + oscPadTop + (1 - Math.max(0, Math.min(100, val)) / 100) * oscInnerH,
    [OSC_TOP, oscInnerH],
  );
  const rsiPath = hasOscPane && showRsi ? linePath(visibleOsc.rsi, oscY) : "";
  const stochKPath =
    hasOscPane && showStochRsi ? linePath(visibleOsc.k, oscY) : "";
  const stochDPath =
    hasOscPane && showStochRsi ? linePath(visibleOsc.d, oscY) : "";

  const candleGeo = view.map((c, i) => {
    const cx = xAt(i);
    const up = c.close >= c.open;
    const yo = y(c.open);
    const yc = y(c.close);
    return {
      cx,
      up,
      bodyTop: Math.min(yo, yc),
      bodyH: Math.max(1, Math.abs(yo - yc)),
      bodyW: Math.max(1.2, slot * 0.64),
      yHigh: y(c.high),
      yLow: y(c.low),
      candle: c,
    };
  });

  const hovered = hoveredCandle != null ? candleGeo[hoveredCandle] : null;
  const activeIdx = hoveredCandle ?? (view.length > 0 ? view.length - 1 : -1);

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
          showHorizontal: hoverY != null,
          priceStr: formatPrice(crossPrice, assetType),
          timeStr,
          timeW,
          timeCx,
        };
      })()
    : null;

  const legendCh = useMemo(() => {
    const longest = (values: string[]) =>
      Math.max(1, ...values.map((value) => value.length));
    return {
      price: longest(
        tfCandles.flatMap((c) => [
          formatPrice(c.high, assetType),
          formatPrice(c.low, assetType),
        ]),
      ),
      volume: longest(
        tfCandles.map((c) => (c.volume > 0 ? formatVolume(c.volume) : "—")),
      ),
    };
  }, [tfCandles, assetType]);

  const legendCandle = hovered?.candle ?? view[view.length - 1] ?? null;
  const legendFast = activeIdx >= 0 ? visibleRibbon.fast[activeIdx] : null;
  const legendSlow = activeIdx >= 0 ? visibleRibbon.slow[activeIdx] : null;
  const legendEma20 = activeIdx >= 0 ? visibleEma.fast[activeIdx] : null;
  const legendEma50 = activeIdx >= 0 ? visibleEma.slow[activeIdx] : null;
  const legendEma200 = activeIdx >= 0 ? visibleEma.macro[activeIdx] : null;
  const legendBbUpper = activeIdx >= 0 ? visibleBb.upper[activeIdx] : null;
  const legendBbLower = activeIdx >= 0 ? visibleBb.lower[activeIdx] : null;
  const legendRsi = activeIdx >= 0 ? visibleOsc.rsi[activeIdx] : null;
  const legendStochK = activeIdx >= 0 ? visibleOsc.k[activeIdx] : null;
  const legendStochD = activeIdx >= 0 ? visibleOsc.d[activeIdx] : null;

  const markerGeo = mapMarkerToCandle(markers ?? [], view).map((m) => ({
    ...m,
    cx: m.outOfRange
      ? m.edge === "start"
        ? CHART_LEFT
        : PROJ_X
      : xAt(m.candleIndex),
    py: y(m.price),
  }));

  const zone = (from: number, to: number) => ({
    top: Math.min(y(from), y(to)),
    height: Math.abs(y(from) - y(to)),
  });
  const profit = model
    ? zone(
        model.profitZone.from,
        runner?.rungs.at(-1)?.price ?? model.profitZone.to,
      )
    : null;
  const risk =
    model && runner?.stopRung == null
      ? zone(model.riskZone.from, model.riskZone.to)
      : null;

  // Axis labels: trade plan levels + in-range Osiris key levels + last price
  // all share one collision-free `spreadLabels` pass.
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

  // In-range Osiris levels only (never distort scale or pin off-screen).
  const visibleKeyLevels = showKeyLevels
    ? keyLevels
        .filter(
          (kl) => kl.price >= priceDomain.min && kl.price <= priceDomain.max,
        )
        .map((kl) => ({ kl, lineY: y(kl.price) }))
    : [];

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
    PILL_H + 2,
    CHART_TOP + PILL_H / 2,
    CHART_BOTTOM - PILL_H / 2,
  );

  // Oscillator right-axis pills (collision-free).
  const oscReadoutPills = useMemo(() => {
    if (!hasOscPane) return [];
    const items: Array<{ key: string; value: number; bg: string; text: string }> =
      [];
    if (showRsi && legendRsi !== null) {
      items.push({
        key: "rsi",
        value: legendRsi,
        bg: "fill-sky-500",
        text: "fill-background",
      });
    }
    if (showStochRsi && legendStochK !== null) {
      items.push({
        key: "k",
        value: legendStochK,
        bg: "fill-violet-500",
        text: "fill-background",
      });
    }
    if (showStochRsi && legendStochD !== null) {
      items.push({
        key: "d",
        value: legendStochD,
        bg: "fill-amber-400",
        text: "fill-zinc-950",
      });
    }
    const ys = spreadLabels(
      items.map((item) => oscY(item.value)),
      15,
      OSC_TOP + 8,
      OSC_BOTTOM - 8,
    );
    return items.map((item, idx) => ({ ...item, cy: ys[idx] }));
  }, [
    hasOscPane,
    showRsi,
    showStochRsi,
    legendRsi,
    legendStochK,
    legendStochD,
    oscY,
    OSC_TOP,
    OSC_BOTTOM,
  ]);

  const markerLabelAbove = (() => {
    const order = [...markerGeo.map((mk, idx) => ({ idx, py: mk.py }))]
      .sort((a, b) => a.py - b.py || a.idx - b.idx)
      .map((e) => e.idx);
    return (idx: number) =>
      markerGeo.length > 1 && order.indexOf(idx) < markerGeo.length / 2;
  })();

  const plotHeightClass = hasOscPane
    ? PLOT_HEIGHT_WITH_OSC
    : PLOT_HEIGHT_COMPACT;

  const rangeButtons = hourlySeries
    ? RANGE_PRESETS_BY_TF[effectiveTf]
    : RANGE_PRESETS_BY_TF["1d"];
  const timeframeOptions = useMemo(
    () =>
      TIMEFRAME_OPTIONS.map((option) => ({
        value: option.value,
        label: t(option.labelKey),
      })),
    [t],
  );
  const rangeOptions = useMemo(
    () =>
      rangeButtons.map((preset) => ({
        value: preset.id,
        label: t(preset.labelKey),
      })),
    [rangeButtons, t],
  );
  const activeOverlayItems = [
    showRibbon && legendFast !== null && legendSlow !== null
      ? {
          key: "ribbon",
          label: "EMA 12/25",
          value: `${formatPrice(legendFast, assetType)} / ${formatPrice(legendSlow, assetType)}`,
          colorClass:
            legendFast >= legendSlow
              ? PALETTE.positive.text
              : PALETTE.negative.text,
        }
      : null,
    showEma20 && legendEma20 !== null
      ? {
          key: "ema20",
          label: "EMA 20",
          value: formatPrice(legendEma20, assetType),
          colorClass: "text-chart-2",
        }
      : null,
    showEma50 && legendEma50 !== null
      ? {
          key: "ema50",
          label: "EMA 50",
          value: formatPrice(legendEma50, assetType),
          colorClass: PALETTE.warning.text,
        }
      : null,
    showEma200 && legendEma200 !== null
      ? {
          key: "ema200",
          label: "EMA 200",
          value: formatPrice(legendEma200, assetType),
          colorClass: "text-foreground",
        }
      : null,
    showBollingerBands && legendBbUpper !== null && legendBbLower !== null
      ? {
          key: "bb",
          label: "BB(20,2)",
          value: `${formatPrice(legendBbUpper, assetType)} / ${formatPrice(legendBbLower, assetType)}`,
          colorClass: "text-sky-500 dark:text-sky-400",
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <div className="flex flex-col gap-3">
      <Card className="relative gap-0 overflow-hidden ring-0 border border-border bg-muted/50 py-0">
        {/* Chart controls, top-right: actions left of the settings menu. */}
        <div
          className="absolute right-2 top-2 z-10 flex items-center gap-1"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {actions}
          {settings}
        </div>

        {/* 1. Unified Top Bar: Timeframe FilterGroup │ Window FilterGroup │ Auto Button left | Actions + Settings right */}
        <div
          className={cn(
            "flex min-h-11 flex-wrap items-center gap-2 border-b border-border pl-3 py-1.5",
            actions ? "pr-48 sm:pr-36" : "pr-10",
          )}
        >
          {hourlySeries && (
            <>
              <FilterGroup
                value={effectiveTf}
                aria-label={t("dialog.chart_analysis_title")}
                options={timeframeOptions}
                onChange={handleTimeframeChange}
                className="min-w-0 sm:w-fit"
              />
              <Separator
                orientation="vertical"
                className="mx-0.5 h-5 shrink-0 data-vertical:self-center"
              />
            </>
          )}

          <FilterGroup
            value={viewport?.presetId ?? ""}
            aria-label={t("calendar.period")}
            options={rangeOptions}
            onChange={(id) => {
              const preset = rangeButtons.find((item) => item.id === id);
              if (preset) selectRangeBars(preset.bars, preset.id);
            }}
            className="min-w-0 sm:w-fit"
          />

          <Separator
            orientation="vertical"
            className="mx-0.5 h-5 shrink-0 data-vertical:self-center"
          />

          <Button
            type="button"
            variant={viewport === null ? "default" : "outline"}
            aria-pressed={viewport === null}
            onClick={() => setViewport(null)}
            className="h-8 md:h-[34px] px-2.5 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
          >
            {t("dialog.chart_auto")}
          </Button>
        </div>

        {/* 2. Slim OHLCV & Active Indicators Legend Strip (zero collision with candles) */}
        {legendCandle &&
          (() => {
            const up = legendCandle.close >= legendCandle.open;
            const chg =
              legendCandle.open !== 0
                ? ((legendCandle.close - legendCandle.open) /
                    legendCandle.open) *
                  100
                : 0;
            const dirColor = up
              ? PALETTE.positive.text
              : PALETTE.negative.text;
            return (
              <div className="flex flex-col gap-0.5 border-b border-border bg-card px-3 py-1.5 tabular-nums">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[11px] leading-tight">
                  {[
                    {
                      label: t("dialog.ohlc_open"),
                      value: formatPrice(legendCandle.open, assetType),
                      ch: legendCh.price,
                    },
                    {
                      label: t("dialog.ohlc_high"),
                      value: formatPrice(legendCandle.high, assetType),
                      ch: legendCh.price,
                      className: PALETTE.positive.text,
                    },
                    {
                      label: t("dialog.ohlc_low"),
                      value: formatPrice(legendCandle.low, assetType),
                      ch: legendCh.price,
                      className: PALETTE.negative.text,
                    },
                    {
                      label: t("dialog.ohlc_close"),
                      value: formatPrice(legendCandle.close, assetType),
                      ch: legendCh.price,
                      className: dirColor,
                    },
                  ].map(({ label, value, ch, className }) => (
                    <span key={label} className="whitespace-nowrap">
                      <span className="text-muted-foreground">{label} </span>
                      <span
                        className={cn("inline-block font-medium", className)}
                        style={{ minWidth: `${ch}ch` }}
                      >
                        {value}
                      </span>
                    </span>
                  ))}
                  <span
                    className={cn(
                      "inline-block font-semibold whitespace-nowrap",
                      dirColor,
                    )}
                  >
                    {chg >= 0 ? "+" : ""}
                    {chg.toFixed(2)}%
                  </span>
                  <span className="whitespace-nowrap text-muted-foreground">
                    {t("table.volume").toUpperCase()}{" "}
                    <span
                      className="inline-block font-medium text-foreground/80"
                      style={{ minWidth: `${legendCh.volume}ch` }}
                    >
                      {legendCandle.volume > 0
                        ? formatVolume(legendCandle.volume)
                        : "—"}
                    </span>
                  </span>
                </div>

                {activeOverlayItems.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] leading-tight">
                    {activeOverlayItems.map((item) => (
                      <span key={item.key} className="whitespace-nowrap">
                        <span className="text-muted-foreground">
                          {item.label}{" "}
                        </span>
                        <span className={cn("font-semibold", item.colorClass)}>
                          {item.value}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

        {/* 3. Edge-to-edge TradingView Plot Canvas */}
        <div
          ref={chartRef}
          className={cn(
            "relative w-full overflow-x-auto bg-card select-none overscroll-x-none active:cursor-grabbing",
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
          <div ref={plotRef} className={plotHeightClass}>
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

                  {/* Price axis: subtle hairline horizontal gridlines + labels */}
                  {niceTicks(
                    priceDomain.min,
                    priceDomain.max,
                    Math.max(3, Math.round(CHART_H / 60)),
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
                              strokeDasharray="2 3"
                              opacity={0.35}
                            />
                          )}
                          <text
                            x={PROJ_X + 6}
                            y={py}
                            dominantBaseline="central"
                            textAnchor="start"
                            className="fill-muted-foreground"
                            fontSize={10.5}
                          >
                            {formatPrice(p, assetType)}
                          </text>
                        </g>
                      );
                    })}

                  {/* Date axis: vertical gridlines spanning both panes + bottom labels */}
                  {dateTickIndices(
                    view.length,
                    Math.max(2, Math.floor((PROJ_X - CHART_LEFT) / 80)),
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
                            y2={FULL_PLOT_BOTTOM}
                            className="stroke-border"
                            strokeWidth={1}
                            strokeDasharray="2 3"
                            opacity={0.35}
                          />
                        )}
                        <text
                          x={cx}
                          y={FULL_PLOT_BOTTOM + 12}
                          textAnchor={anchor}
                          className="fill-muted-foreground"
                          fontSize={10.5}
                        >
                          {formatDayMonth(view[idx].timestamp, i18n.language)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Vertical right-axis divider */}
                  <line
                    x1={PROJ_X}
                    y1={CHART_TOP}
                    x2={PROJ_X}
                    y2={FULL_PLOT_BOTTOM}
                    className="stroke-border"
                    strokeWidth={1}
                    opacity={0.5}
                  />

                  {/* Profit / risk zone shading (active plan only) */}
                  {showZones && profit && (
                    <>
                      <rect
                        x={CHART_LEFT}
                        y={profit.top}
                        width={PROJ_X - CHART_LEFT}
                        height={profit.height}
                        className="fill-emerald-400/8"
                      />
                      {risk && (
                        <rect
                          x={CHART_LEFT}
                          y={risk.top}
                          width={PROJ_X - CHART_LEFT}
                          height={risk.height}
                          className="fill-rose-400/8"
                        />
                      )}
                    </>
                  )}

                  {/* Volume bars at the base of the price pane */}
                  {showVolume &&
                    maxVolume > 0 &&
                    candleGeo.map((g, i) => {
                      const vol = g.candle.volume ?? 0;
                      if (vol <= 0) return null;
                      const barH = (vol / maxVolume) * (CHART_H * 0.18);
                      const barY = CHART_BOTTOM - barH;
                      return (
                        <rect
                          key={`vol-${i}`}
                          x={g.cx - g.bodyW / 2}
                          y={barY}
                          width={g.bodyW}
                          height={barH}
                          className={cn(
                            "pointer-events-none opacity-20",
                            g.up ? "fill-emerald-400" : "fill-rose-400",
                          )}
                        />
                      );
                    })}

                  {/* Tradoor EMA 12/25 Ribbon (behind candles so price stays crisp) */}
                  {ribbonSegments.map((seg, i) => (
                    <g key={`ribbon-${i}`} className="pointer-events-none">
                      <path
                        d={seg.areaPath}
                        className={
                          seg.side === "bull"
                            ? "fill-emerald-400/18"
                            : "fill-rose-400/18"
                        }
                      />
                      <path
                        d={seg.fastEdge}
                        className={cn(
                          "fill-none",
                          seg.side === "bull"
                            ? "stroke-emerald-400/75"
                            : "stroke-rose-400/75",
                        )}
                        strokeWidth={1.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={seg.slowEdge}
                        className={cn(
                          "fill-none",
                          seg.side === "bull"
                            ? "stroke-emerald-400/50"
                            : "stroke-rose-400/50",
                        )}
                        strokeWidth={1}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  ))}

                  {/* Crosshair guide lines (vertical spans both panes) */}
                  {crosshair && (
                    <g className="pointer-events-none">
                      <line
                        x1={crosshair.cx}
                        y1={CHART_TOP}
                        x2={crosshair.cx}
                        y2={FULL_PLOT_BOTTOM}
                        className="stroke-muted-foreground"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        opacity={0.65}
                      />
                      {crosshair.showHorizontal && (
                        <line
                          x1={CHART_LEFT}
                          y1={crosshair.crossY}
                          x2={PROJ_X}
                          y2={crosshair.crossY}
                          className="stroke-muted-foreground"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                          opacity={0.65}
                        />
                      )}
                    </g>
                  )}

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

                  {/* Candlesticks */}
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
                        strokeWidth={1.1}
                      />
                      <rect
                        x={g.cx - g.bodyW / 2}
                        y={g.bodyTop}
                        width={g.bodyW}
                        height={g.bodyH}
                        rx={0.5}
                        className="fill-current"
                      />
                    </g>
                  ))}

                  {/* Optional extra EMA overlays (20 / 50 / 200) */}
                  {emaFastPath && (
                    <path
                      d={emaFastPath}
                      className="pointer-events-none fill-none stroke-chart-2"
                      strokeWidth={1.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {emaSlowPath && (
                    <path
                      d={emaSlowPath}
                      className="pointer-events-none fill-none"
                      stroke={PALETTE.warning.fill}
                      strokeWidth={1.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {emaMacroPath && (
                    <path
                      d={emaMacroPath}
                      className="pointer-events-none fill-none stroke-foreground/85"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* Osiris Key Structural Levels (dmax / dmin / wmax / wmin) */}
                  {visibleKeyLevels.map(({ kl, lineY }, idx) => {
                    const py = pillYs[levelMarks.length + idx];
                    const cells: PillCell[] = [
                      { text: kl.label, emphasis: true },
                      { text: formatPrice(kl.price, assetType) },
                    ];
                    const bx = VB_W - PAD_X - pillCellsWidth(cells);
                    return (
                      <g
                        key={`osiris-${kl.id}`}
                        className={cn(
                          "pointer-events-none",
                          KEY_LEVEL_COLOR[kl.kind],
                        )}
                      >
                        <line
                          x1={CHART_LEFT}
                          y1={lineY}
                          x2={PROJ_X}
                          y2={lineY}
                          className="stroke-current"
                          strokeWidth={1}
                          strokeDasharray={kl.horizon === "week" ? "6 4" : "2 3"}
                          opacity={0.55}
                        />
                        <ChartPill cells={cells} x={bx} cy={py} opacity={0.9} />
                      </g>
                    );
                  })}

                  {/* Trade plan level lines + right-axis pills (active plan only) */}
                  {levelMarks.map(({ lvl, lineY, dir }, i) => {
                    const py = pillYs[i];
                    const active = hoveredLevel === lvl.key;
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
                              strokeWidth={active ? 2 : 1.1}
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

                  {/* Entry / close markers (journal view) */}
                  {markerGeo.map((m, i) => {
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
                    const word =
                      m.label ??
                      (m.kind === "entry"
                        ? t("journal.entry_marker")
                        : t("journal.close_marker"));
                    const cells: PillCell[] = [{ text: word, emphasis: true }];
                    const bw = pillCellsWidth(cells);
                    const clampCy = (v: number) =>
                      Math.min(
                        CHART_BOTTOM - PILL_H / 2,
                        Math.max(CHART_TOP + PILL_H / 2, v),
                      );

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

                  {/* Tradoor-style high-contrast Bull / Bear crossover badges */}
                  {visibleFlips.map((flip) => {
                    const isBull = flip.side === "bull";
                    const pillW = 46;
                    const pillH = 20;
                    const triH = 6;
                    const gap = 1.5;
                    const tri = isBull
                      ? `${flip.cx},${flip.anchorY} ${flip.cx - 5},${flip.anchorY + triH} ${flip.cx + 5},${flip.anchorY + triH}`
                      : `${flip.cx},${flip.anchorY} ${flip.cx - 5},${flip.anchorY - triH} ${flip.cx + 5},${flip.anchorY - triH}`;
                    const pillX = Math.min(
                      PROJ_X - pillW - 2,
                      Math.max(CHART_LEFT + 2, flip.cx - pillW / 2),
                    );
                    const pillY = isBull
                      ? flip.anchorY + triH + gap
                      : flip.anchorY - triH - gap - pillH;
                    const toneClass = isBull
                      ? PALETTE.positive.text
                      : PALETTE.negative.text;
                    return (
                      <g
                        key={`flip-${flip.index}`}
                        className={cn("pointer-events-none", toneClass)}
                      >
                        <polygon
                          points={tri}
                          strokeWidth={0.8}
                          className="fill-current stroke-background"
                        />
                        <rect
                          x={pillX}
                          y={pillY}
                          width={pillW}
                          height={pillH}
                          rx={4}
                          strokeWidth={1.25}
                          className="fill-current stroke-background"
                        />
                        <text
                          x={pillX + pillW / 2}
                          y={pillY + pillH / 2}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="fill-zinc-950"
                          fontSize={12}
                          fontWeight={800}
                          style={{ letterSpacing: "0.05em" }}
                        >
                          {isBull ? "BULL" : "BEAR"}
                        </text>
                      </g>
                    );
                  })}

                  {/* Last price dotted guide + solid axis pill */}
                  {lastCandle &&
                    lastY !== null &&
                    (() => {
                      const ly = lastY;
                      const py = pillYs[levelMarks.length + visibleKeyLevels.length];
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
                            fontSize={11.5}
                            fontWeight={600}
                          >
                            {text}
                          </text>
                        </g>
                      );
                    })()}

                  {/* Dedicated Lower Oscillator Sub-Pane (RSI 14 + StochRSI 14,14,3,3) */}
                  {hasOscPane && (
                    <g className="pointer-events-none">
                      {/* Pane separator */}
                      <line
                        x1={CHART_LEFT}
                        y1={OSC_TOP - PANE_GAP / 2}
                        x2={VB_W - PAD_X}
                        y2={OSC_TOP - PANE_GAP / 2}
                        className="stroke-border"
                        strokeWidth={1}
                        opacity={0.7}
                      />
                      {/* Soft overbought/oversold zone band (20..80) */}
                      <rect
                        x={CHART_LEFT}
                        y={oscY(80)}
                        width={PROJ_X - CHART_LEFT}
                        height={oscY(20) - oscY(80)}
                        className="fill-muted/25"
                      />
                      {(
                        [
                          [80, "stroke-rose-400/45", "80"],
                          [50, "stroke-border", "50"],
                          [20, "stroke-emerald-400/45", "20"],
                        ] as const
                      ).map(([level, color, label]) => (
                        <g key={`osc-lvl-${level}`}>
                          <line
                            x1={CHART_LEFT}
                            y1={oscY(level)}
                            x2={PROJ_X}
                            y2={oscY(level)}
                            className={color}
                            strokeWidth={1}
                            strokeDasharray={level === 50 ? "1 3" : "3 3"}
                          />
                          {level !== 50 && (
                            <text
                              x={PROJ_X + 6}
                              y={oscY(level)}
                              dominantBaseline="central"
                              className="fill-muted-foreground/70"
                              fontSize={9.5}
                            >
                              {label}
                            </text>
                          )}
                        </g>
                      ))}

                      {/* Oscillator curves: StochRSI D (amber), K (violet), RSI (sky) */}
                      {stochDPath && (
                        <path
                          d={stochDPath}
                          className="fill-none stroke-amber-400/85"
                          strokeWidth={1.15}
                        />
                      )}
                      {stochKPath && (
                        <path
                          d={stochKPath}
                          className="fill-none stroke-violet-400"
                          strokeWidth={1.3}
                        />
                      )}
                      {rsiPath && (
                        <path
                          d={rsiPath}
                          className="fill-none stroke-sky-400"
                          strokeWidth={1.5}
                        />
                      )}

                      {/* Live oscillator legend at top-left of sub-pane */}
                      <text
                        x={CHART_LEFT + 4}
                        y={OSC_TOP + 8}
                        fontSize={10}
                        className="tabular-nums"
                      >
                        {showRsi && (
                          <>
                            <tspan className="fill-muted-foreground">RSI 14 </tspan>
                            <tspan className="fill-sky-400" fontWeight={700}>
                              {legendRsi !== null ? legendRsi.toFixed(1) : "—"}
                            </tspan>
                          </>
                        )}
                        {showStochRsi && (
                          <>
                            <tspan
                              dx={showRsi ? 10 : 0}
                              className="fill-muted-foreground"
                            >
                              StochRSI{" "}
                            </tspan>
                            <tspan className="fill-violet-400" fontWeight={700}>
                              {legendStochK !== null ? legendStochK.toFixed(1) : "—"}
                            </tspan>
                            <tspan className="fill-muted-foreground"> / </tspan>
                            <tspan className="fill-amber-400" fontWeight={700}>
                              {legendStochD !== null ? legendStochD.toFixed(1) : "—"}
                            </tspan>
                          </>
                        )}
                      </text>

                      {/* Tradoor-style colored right-axis oscillator value pills */}
                      {oscReadoutPills.map((pill) => {
                        const txt = pill.value.toFixed(1);
                        const pw = Math.max(36, txt.length * 6.5 + 10);
                        const px = VB_W - PAD_X - pw;
                        return (
                          <g key={`osc-pill-${pill.key}`}>
                            <rect
                              x={px}
                              y={pill.cy - 7}
                              width={pw}
                              height={14}
                              rx={2.5}
                              className={pill.bg}
                            />
                            <text
                              x={px + pw / 2}
                              y={pill.cy}
                              textAnchor="middle"
                              dominantBaseline="central"
                              className={pill.text}
                              fontSize={9.5}
                              fontWeight={700}
                            >
                              {txt}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* Candle hover hit areas spanning both panes */}
                  {candleGeo.map((g, i) => (
                    <rect
                      key={`hit-${i}`}
                      x={g.cx - slot / 2}
                      y={CHART_TOP}
                      width={slot}
                      height={FULL_PLOT_BOTTOM - CHART_TOP}
                      fill="transparent"
                      onMouseEnter={() => setHoveredCandle(i)}
                      onMouseLeave={() => setHoveredCandle(null)}
                    />
                  ))}

                  {/* Crosshair value pills — drawn LAST on top of everything */}
                  {crosshair && (
                    <g className="pointer-events-none">
                      {crosshair.showHorizontal && (
                        <>
                          <rect
                            x={PROJ_X}
                            y={crosshair.crossY - 9}
                            width={VB_W - PAD_X - PROJ_X}
                            height={18}
                            rx={2}
                            className="fill-foreground"
                          />
                          <text
                            x={PROJ_X + 6}
                            y={crosshair.crossY}
                            dominantBaseline="central"
                            textAnchor="start"
                            className="fill-background"
                            fontSize={10.5}
                            fontWeight={600}
                          >
                            {crosshair.priceStr}
                          </text>
                        </>
                      )}
                      <rect
                        x={crosshair.timeCx - crosshair.timeW / 2}
                        y={FULL_PLOT_BOTTOM + 2}
                        width={crosshair.timeW}
                        height={AXIS_B - 2}
                        rx={2}
                        className="fill-foreground"
                      />
                      <text
                        x={crosshair.timeCx}
                        y={FULL_PLOT_BOTTOM + 2 + (AXIS_B - 2) / 2}
                        dominantBaseline="central"
                        textAnchor="middle"
                        className="fill-background"
                        fontSize={10.5}
                        fontWeight={600}
                      >
                        {crosshair.timeStr}
                      </text>
                    </g>
                  )}
                </svg>
              )}
          </div>
        </div>
      </Card>

      {/* Slim 1-Row Execution Strip (Entry · SL · TP1 · TP2 · TP3) — hover syncs to chart */}
      {model && (
        <Card className="gap-0 overflow-hidden ring-0 border border-border bg-muted/50 py-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {planTitle ?? t("dialog.trading_plan")}
            </span>
            <Badge
              variant="outline"
              className={cn(
                "rounded-md text-[10px] font-bold uppercase tracking-wider tabular-nums",
                badgeClass(BADGE.neutral),
              )}
            >
              {t("dialog.risk_reward")} 1 : {formatRatio(model.riskReward)}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
            {model.levels.map((lvl) => {
              const active = hoveredLevel === lvl.key;
              return (
                <div
                  key={lvl.key}
                  onMouseEnter={() => setHoveredLevel(lvl.key)}
                  onMouseLeave={() => setHoveredLevel(null)}
                  className={cn(
                    "flex flex-col gap-1 bg-card px-3 py-2.5 transition-colors cursor-default",
                    active && "bg-muted/80 ring-1 ring-inset ring-primary/50",
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "text-[10px] font-bold uppercase tracking-wider",
                        LEVEL_COLOR[lvl.kind],
                      )}
                    >
                      {lvl.kind === "profit"
                        ? `TP${lvl.key.slice(2)}`
                        : t(`dialog.${lvl.labelKey}`)}
                    </span>
                    {lvl.kind === "entry" ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-md text-[10px] font-bold uppercase tracking-wider",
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
                          "rounded-md text-[10px] font-bold uppercase tracking-wider tabular-nums",
                          lvl.kind === "risk"
                            ? badgeClass(BADGE.negative)
                            : badgeClass(BADGE.positive),
                        )}
                      >
                        {lvl.kind === "risk" ? "-" : "+"}
                        {lvl.rMultiple.toFixed(1)}R
                      </Badge>
                    )}
                  </div>
                  <span className="text-sm font-bold leading-tight tabular-nums text-foreground">
                    {formatPrice(lvl.price, assetType)}
                  </span>
                  <span
                    className={cn(
                      "text-[10px] font-medium tabular-nums",
                      lvl.kind === "entry"
                        ? "text-muted-foreground"
                        : LEVEL_COLOR[lvl.kind],
                    )}
                  >
                    {lvl.pctFromCurrent >= 0 ? "+" : ""}
                    {lvl.pctFromCurrent.toFixed(2)}%
                  </span>
                </div>
              );
            })}
          </div>
          {planFooter && (
            <div className="border-t border-border px-3 py-2">
              {planFooter}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
