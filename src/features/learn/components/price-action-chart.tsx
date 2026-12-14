import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FilterGroup } from "@/components/shared/filter-group";
import { BADGE, PALETTE, badgeClass } from "@/constants/taxonomy/palette";
import { useIsMobile } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import {
  SNAP_RR_RATIOS,
  buildContextCandles,
  canvasPctToPrice,
  clampDraggedPrice,
  computeCanvasDomain,
  computeKeyboardPriceStep,
  formatCalculatorCurrency,
  formatCompactPrice,
  priceToCanvasPct,
  type CalculatorCurrency,
  type CalculatorViewModel,
  type CanvasDomain,
  type PresetCategory,
  type TradeDirection,
} from "@/features/learn/model/calculator-model";

const COMPACT_BADGE_CLASS =
  "rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider leading-tight whitespace-nowrap shrink-0";

type ChartHandle = "tp" | "sl";

interface PriceActionChartProps {
  currency: CalculatorCurrency;
  direction: TradeDirection;
  presetCategory?: PresetCategory | null;
  entryPrice: number;
  stopLossPrice: number;
  targetPrice: number;
  viewModel: CalculatorViewModel;
  validationHintId?: string;
  onAdjustLevel: (target: ChartHandle, nextPrice: number) => void;
  onSnapRR: (ratio: number) => void;
}

const CHART_VIEWBOX_W = 640;
const CHART_VIEWBOX_H = 420;
const CHART_PAD_X = 12;
const GRID_LEVELS = [20, 40, 60, 80] as const;
const TIME_GRID_INDICES = [18, 38, 58, 78, 96] as const;

export function PriceActionChart({
  currency,
  direction,
  presetCategory,
  entryPrice,
  stopLossPrice,
  targetPrice,
  viewModel,
  validationHintId,
  onAdjustLevel,
  onSnapRR,
}: PriceActionChartProps) {
  const { t } = useTranslation();
  const plotRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();

  const [draggingHandle, setDraggingHandle] = useState<ChartHandle | null>(
    null,
  );
  const [lockedDomain, setLockedDomain] = useState<CanvasDomain | null>(null);
  const [announcement, setAnnouncement] = useState<string>("");

  useEffect(() => {
    if (!announcement) return;
    const timer = setTimeout(() => setAnnouncement(""), 1200);
    return () => clearTimeout(timer);
  }, [announcement]);

  const announceMove = (target: ChartHandle, nextPrice: number) => {
    const label = target === "tp" ? "TP" : "SL";
    const priceText = formatCompactPrice(nextPrice, currency);
    setAnnouncement(
      t("calculator.drag_moved_announce", { label, price: priceText }),
    );
  };

  const domain =
    lockedDomain ?? computeCanvasDomain(entryPrice, stopLossPrice, targetPrice);

  const canRenderGeometry = viewModel.canCalculate && entryPrice > 0;
  const tpY = canRenderGeometry ? priceToCanvasPct(targetPrice, domain) : 18;
  const entryY = canRenderGeometry ? priceToCanvasPct(entryPrice, domain) : 60;
  const slY = canRenderGeometry ? priceToCanvasPct(stopLossPrice, domain) : 76;

  const entryCollides =
    Math.abs(tpY - entryY) < 8 || Math.abs(slY - entryY) < 8;

  const profitTop = Math.min(entryY, tpY);
  const profitHeight = Math.max(2, Math.abs(tpY - entryY));
  const riskTop = Math.min(entryY, slY);
  const riskHeight = Math.max(2, Math.abs(slY - entryY));

  const candles = canRenderGeometry
    ? buildContextCandles({
        entryPrice,
        stopDistance: viewModel.stopDistance,
        targetDistance: viewModel.targetDistance,
        isLong: viewModel.isLong,
        presetCategory,
      })
    : [];

  const priceToSvgY = (price: number) =>
    (priceToCanvasPct(price, domain) / 100) * CHART_VIEWBOX_H;

  const usableW = CHART_VIEWBOX_W - CHART_PAD_X * 2;
  const stepX = candles.length > 0 ? usableW / candles.length : usableW;
  const barCenterX = (index: number) => CHART_PAD_X + index * stepX + stepX / 2;

  const applyPointerY = (
    plotEl: HTMLDivElement | null,
    target: ChartHandle,
    clientY: number,
    activeDomain: CanvasDomain,
  ): number | null => {
    if (!plotEl) return null;
    const rect = plotEl.getBoundingClientRect();
    if (rect.height <= 0) return null;
    const pct = ((clientY - rect.top) / rect.height) * 100;
    const rawPrice = canvasPctToPrice(pct, activeDomain);
    const nextPrice = clampDraggedPrice(
      target,
      rawPrice,
      entryPrice,
      direction,
      currency,
    );
    onAdjustLevel(target, nextPrice);
    return nextPrice;
  };

  const handleLinePointerDown = (
    target: ChartHandle,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const snapshot = computeCanvasDomain(entryPrice, stopLossPrice, targetPrice);
    setDraggingHandle(target);
    setLockedDomain(snapshot);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleLinePointerMove = (
    target: ChartHandle,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    applyPointerY(
      plotRef.current,
      target,
      event.clientY,
      lockedDomain ?? domain,
    );
  };

  const handleLineLostCapture = (target: ChartHandle) => {
    setDraggingHandle(null);
    setLockedDomain(null);
    announceMove(target, target === "tp" ? targetPrice : stopLossPrice);
  };

  const handleLineKeyDown = (
    target: ChartHandle,
    event: React.KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const mult = event.shiftKey ? 5 : 1;
    const step = computeKeyboardPriceStep(entryPrice, currency) * mult;
    const current = target === "tp" ? targetPrice : stopLossPrice;
    const delta = event.key === "ArrowUp" ? step : -step;
    const nextPrice = clampDraggedPrice(
      target,
      current + delta,
      entryPrice,
      direction,
      currency,
    );
    onAdjustLevel(target, nextPrice);
    announceMove(target, nextPrice);
  };

  const handlePlotClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    if (!canRenderGeometry) return;
    const plotEl = plotRef.current;
    if (!plotEl) return;
    const rect = plotEl.getBoundingClientRect();
    if (rect.height <= 0) return;
    const pct = ((event.clientY - rect.top) / rect.height) * 100;
    const clickedPrice = canvasPctToPrice(pct, domain);
    const isLong = direction === "long";
    const target: ChartHandle = isLong
      ? clickedPrice >= entryPrice
        ? "tp"
        : "sl"
      : clickedPrice <= entryPrice
        ? "tp"
        : "sl";
    const nextPrice = applyPointerY(plotEl, target, event.clientY, domain);
    if (nextPrice !== null) {
      announceMove(target, nextPrice);
    }
  };

  const tpText = formatCompactPrice(targetPrice, currency);
  const entryText = formatCompactPrice(entryPrice, currency);
  const slText = formatCompactPrice(stopLossPrice, currency);

  const directionBadgeTone = viewModel.canCalculate
    ? viewModel.isLong
      ? badgeClass(BADGE.positive)
      : badgeClass(BADGE.negative)
    : badgeClass(BADGE.neutral);

  const directionLabel = viewModel.canCalculate
    ? viewModel.isLong
      ? t("calculator.direction_long")
      : t("calculator.direction_short")
    : t("calculator.direction_setup");

  const rrBadgeTone = !viewModel.canCalculate
    ? badgeClass(BADGE.neutral)
    : viewModel.riskRewardRatio >= 2
      ? badgeClass(BADGE.positive)
      : badgeClass(BADGE.warning);

  const canSnap = Boolean(
    entryPrice && stopLossPrice && entryPrice !== stopLossPrice,
  );
  const matchedRatio = viewModel.isValidSetup
    ? SNAP_RR_RATIOS.find(
        (ratio) => Math.abs(viewModel.riskRewardRatio - ratio) < 0.08,
      )
    : undefined;
  const matchedSnapValue = matchedRatio ? String(matchedRatio) : "";
  const snapOptions = SNAP_RR_RATIOS.map((ratio) => ({
    value: String(ratio),
    label: `1:${ratio.toFixed(1)}`,
  }));
  if (isMobile && !matchedSnapValue) {
    snapOptions.push({
      value: "custom",
      label: viewModel.canCalculate
        ? `1:${viewModel.riskRewardRatio.toFixed(1)}`
        : t("calculator.custom_badge"),
    });
  }
  const snapFilterValue = matchedSnapValue || (isMobile ? "custom" : "");

  return (
    <Card className="relative flex h-full flex-col gap-0 overflow-hidden ring-0 border border-border bg-muted/50 py-0">
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      {/* Top Chart Bar (TradeSetupChart Shell): Status Badges + Snap Target R:R FilterGroup */}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={cn(COMPACT_BADGE_CLASS, directionBadgeTone)}
          >
            {directionLabel}
          </Badge>
          <Badge
            variant="outline"
            className={cn(COMPACT_BADGE_CLASS, rrBadgeTone, "tabular-nums")}
          >
            {viewModel.canCalculate
              ? `R:R 1 : ${viewModel.riskRewardRatio.toFixed(2)}`
              : t("calculator.direction_setup")}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-muted-foreground">
            {t("calculator.snap_target_rr")}:
          </span>
          <FilterGroup
            value={snapFilterValue}
            options={snapOptions}
            disabled={!canSnap}
            onChange={(val) => {
              const next = Number(val);
              if (Number.isFinite(next) && next > 0) {
                onSnapRR(next);
              }
            }}
            aria-label={t("calculator.snap_target_rr")}
          />
        </div>
      </div>

      {/* Interactive Flush Candlestick Plot Canvas (104 Fractal Bars, TradeSetupChart bg-card Surface) */}
      <div
        ref={plotRef}
        onClick={handlePlotClick}
        className="relative h-84 min-h-84 sm:h-[420px] sm:min-h-[420px] lg:h-auto lg:flex-1 cursor-crosshair overflow-hidden bg-card touch-none [-webkit-user-select:none] select-none"
      >
        {/* Subtle Centered Brand Watermark matching TradeSetupChart */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-5xl font-black tracking-[0.02em] text-foreground opacity-[0.07] select-none"
        >
          RABALABA
        </div>

        {canRenderGeometry ? (
          <>
            {/* 104-Bar Multi-Regime Fractal Candlestick & Dashed Grid SVG */}
            <svg
              viewBox={`0 0 ${CHART_VIEWBOX_W} ${CHART_VIEWBOX_H}`}
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              role="img"
              aria-label={t("calculator.chart_aria_label")}
            >
              {GRID_LEVELS.map((yp) => (
                <line
                  key={`hgrid-${yp}`}
                  x1={0}
                  y1={(yp / 100) * CHART_VIEWBOX_H}
                  x2={CHART_VIEWBOX_W}
                  y2={(yp / 100) * CHART_VIEWBOX_H}
                  className="stroke-border"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  opacity={0.35}
                />
              ))}

              {TIME_GRID_INDICES.map((barIdx) => {
                const vx = barCenterX(barIdx);
                return (
                  <line
                    key={`vgrid-${barIdx}`}
                    x1={vx}
                    y1={0}
                    x2={vx}
                    y2={CHART_VIEWBOX_H}
                    className="stroke-border"
                    strokeWidth={1}
                    strokeDasharray="2 3"
                    opacity={0.35}
                  />
                );
              })}

              {/* 104 slender realistic fractal candlesticks */}
              {candles.map((candle) => {
                const xCenter = barCenterX(candle.index);
                const yOpen = priceToSvgY(candle.open);
                const yClose = priceToSvgY(candle.close);
                const yHigh = priceToSvgY(candle.high);
                const yLow = priceToSvgY(candle.low);
                const yTop = Math.min(yOpen, yClose);
                const bodyH = Math.max(1.6, Math.abs(yOpen - yClose));
                const bodyW = Math.max(2.6, stepX * 0.62);

                return (
                  <g
                    key={candle.index}
                    className={
                      candle.isBullish
                        ? PALETTE.positive.text
                        : PALETTE.negative.text
                    }
                  >
                    <line
                      x1={xCenter}
                      y1={yHigh}
                      x2={xCenter}
                      y2={yLow}
                      className="stroke-current"
                      strokeWidth={1}
                    />
                    <rect
                      x={xCenter - bodyW / 2}
                      y={yTop}
                      width={bodyW}
                      height={bodyH}
                      rx={0.4}
                      className="fill-current"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Full-Width Shaded Profit Zone */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 flex items-center justify-end bg-emerald-400/8 pr-3"
              style={{ top: `${profitTop}%`, height: `${profitHeight}%` }}
            >
              {profitHeight >= 12 && (
                <span
                  className={cn(
                    "rounded-[3px] border border-emerald-500/35 bg-background/90 px-2 py-0.5 text-xs font-bold tabular-nums",
                    PALETTE.positive.textStrong,
                  )}
                >
                  <span className="hidden sm:inline">
                    +{formatCalculatorCurrency(viewModel.potentialRewardDollar, currency)}{" "}
                    (+{viewModel.targetPercentDistance.toFixed(1)}%) ·{" "}
                  </span>
                  +{viewModel.riskRewardRatio.toFixed(2)}R
                </span>
              )}
            </div>

            {/* Full-Width Shaded Risk Zone */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 flex items-center justify-end bg-rose-400/8 pr-3"
              style={{ top: `${riskTop}%`, height: `${riskHeight}%` }}
            >
              {riskHeight >= 12 && (
                <span
                  className={cn(
                    "rounded-[3px] border border-rose-500/35 bg-background/90 px-2 py-0.5 text-xs font-bold tabular-nums",
                    PALETTE.negative.textStrong,
                  )}
                >
                  <span className="hidden sm:inline">
                    -{formatCalculatorCurrency(viewModel.maxRiskDollar, currency)}{" "}
                    (-{viewModel.stopPercentDistance.toFixed(1)}%) ·{" "}
                  </span>
                  -1.0R
                </span>
              )}
            </div>

            {/* ENTRY Line + Centered Divided ChartPill */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-10 -translate-y-1/2"
              style={{ top: `${entryY}%` }}
            >
              <div className="h-px w-full bg-muted-foreground/75" />
              <div
                className={cn(
                  "absolute top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center overflow-hidden rounded-[3px] border border-muted-foreground/70 bg-background text-xs whitespace-nowrap tabular-nums shadow-xs transition-[left] duration-150",
                  entryCollides ? "left-[22%]" : "left-1/2",
                )}
              >
                <span className="px-2 py-0.5 font-bold tracking-wide text-muted-foreground">
                  ENTRY
                </span>
                <span className="h-3.5 w-px bg-muted-foreground/45" />
                <span className="px-2 py-0.5 font-semibold text-foreground">
                  {entryText}
                </span>
              </div>
            </div>

            {/* TP Line + Centered Draggable Divided ChartPill */}
            <div
              className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2"
              style={{ top: `${tpY}%` }}
            >
              <div
                aria-hidden="true"
                className="w-full border-t border-dashed border-emerald-400"
              />
              <button
                id="chart-handle-tp"
                type="button"
                role="slider"
                aria-label={t("calculator.chart_handle_tp_aria", {
                  price: tpText,
                })}
                aria-valuemin={domain.min}
                aria-valuemax={domain.max}
                aria-valuenow={targetPrice}
                aria-valuetext={`TP ${tpText}`}
                onPointerDown={(e) => handleLinePointerDown("tp", e)}
                onPointerMove={(e) => handleLinePointerMove("tp", e)}
                onLostPointerCapture={() => handleLineLostCapture("tp")}
                onKeyDown={(e) => handleLineKeyDown("tp", e)}
                className={cn(
                  "pointer-events-auto absolute top-1/2 left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center overflow-hidden rounded-[3px] border border-emerald-400 bg-background text-xs whitespace-nowrap tabular-nums shadow-sm",
                  PALETTE.positive.textStrong,
                  "touch-none [-webkit-user-select:none] select-none transition-transform motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  draggingHandle === "tp"
                    ? "cursor-grabbing scale-[1.03]"
                    : "cursor-grab",
                )}
              >
                <span className="inline-flex items-center gap-1 px-2 py-0.5 font-bold tracking-wide">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 10 14"
                    fill="currentColor"
                    className="h-3 w-2 opacity-75"
                  >
                    <circle cx="3" cy="3" r="1.1" />
                    <circle cx="7" cy="3" r="1.1" />
                    <circle cx="3" cy="7" r="1.1" />
                    <circle cx="7" cy="7" r="1.1" />
                    <circle cx="3" cy="11" r="1.1" />
                    <circle cx="7" cy="11" r="1.1" />
                  </svg>
                  <span>TP</span>
                </span>
                <span className="h-3.5 w-px bg-emerald-400/45" />
                <span className="px-2 py-0.5 font-semibold">{tpText}</span>
              </button>
            </div>

            {/* SL Line + Centered Draggable Divided ChartPill */}
            <div
              className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2"
              style={{ top: `${slY}%` }}
            >
              <div
                aria-hidden="true"
                className="w-full border-t border-dashed border-rose-400"
              />
              <button
                id="chart-handle-sl"
                type="button"
                role="slider"
                aria-label={t("calculator.chart_handle_sl_aria", {
                  price: slText,
                })}
                aria-valuemin={domain.min}
                aria-valuemax={domain.max}
                aria-valuenow={stopLossPrice}
                aria-valuetext={`SL ${slText}`}
                onPointerDown={(e) => handleLinePointerDown("sl", e)}
                onPointerMove={(e) => handleLinePointerMove("sl", e)}
                onLostPointerCapture={() => handleLineLostCapture("sl")}
                onKeyDown={(e) => handleLineKeyDown("sl", e)}
                className={cn(
                  "pointer-events-auto absolute top-1/2 left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center overflow-hidden rounded-[3px] border border-rose-400 bg-background text-xs whitespace-nowrap tabular-nums shadow-sm",
                  PALETTE.negative.textStrong,
                  "touch-none [-webkit-user-select:none] select-none transition-transform motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  draggingHandle === "sl"
                    ? "cursor-grabbing scale-[1.03]"
                    : "cursor-grab",
                )}
              >
                <span className="inline-flex items-center gap-1 px-2 py-0.5 font-bold tracking-wide">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 10 14"
                    fill="currentColor"
                    className="h-3 w-2 opacity-75"
                  >
                    <circle cx="3" cy="3" r="1.1" />
                    <circle cx="7" cy="3" r="1.1" />
                    <circle cx="3" cy="7" r="1.1" />
                    <circle cx="7" cy="7" r="1.1" />
                    <circle cx="3" cy="11" r="1.1" />
                    <circle cx="7" cy="11" r="1.1" />
                  </svg>
                  <span>SL</span>
                </span>
                <span className="h-3.5 w-px bg-rose-400/45" />
                <span className="px-2 py-0.5 font-semibold">{slText}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="relative z-10 flex h-full items-center justify-center p-4">
            <p
              id={validationHintId}
              role="status"
              aria-live="polite"
              className={cn(
                "max-w-sm rounded-lg border px-4 py-3 text-center text-xs font-medium",
                badgeClass(BADGE.negative),
              )}
            >
              {t("calculator.calculate_invalid_hint")}
            </p>
          </div>
        )}
      </div>

      {/* Bottom Legend & Interaction Cue Footer matching TradeSetupChart Chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-emerald-400"
            />
            <span>{t("calculator.chart_candle_bull")}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-rose-400"
            />
            <span>{t("calculator.chart_candle_bear")}</span>
          </span>
        </div>
        <span>{t("calculator.chart_hint")}</span>
      </div>
    </Card>
  );
}