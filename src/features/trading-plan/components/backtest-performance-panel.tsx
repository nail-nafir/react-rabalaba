import { useTranslation } from "react-i18next";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { BADGE, PALETTE, REGIME_LABEL_KEYS, badgeClass } from "@/constants";
import type { BacktestMetrics } from "@/core/engine/backtest";
import type { CalibratedConfidence } from "@/core/engine/calibration";
import type { SignalTier } from "@/types/asset";
import type { MarketRegime } from "@/types/market";
import { cn } from "@/lib/utils";

const BADGE_CLASS =
  "rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap";

const TIERS: readonly SignalTier[] = ["A", "B", "C"];
const DONUT_RADIUS = 46;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const DONUT_ARC_GAP = 10;

export interface BacktestPerformancePanelProps {
  backtest?: BacktestMetrics;
  backtestLoading: boolean;
  backtestFetching: boolean;
  backtestError: boolean;
  onRetry: () => void;
  calibration: CalibratedConfidence | null;
  activeTier?: SignalTier;
  activeRegime?: MarketRegime;
}

function formatSignedR(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}R`;
}

function CenteredMetricTile({
  label,
  value,
  valueClass,
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-center">
      <div className="truncate text-[11px] font-medium text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 truncate text-base font-bold tracking-tight tabular-nums",
          valueClass ?? "text-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

/**
 * Full-width centered Historical Performance panel for AssetDetailDialog:
 * 1. Centered 136px SVG Donut Chart spotlight + Win/Loss pills + 3-col R metrics.
 * 2. Full-width Tier Breakdown subgrid rows with 50% tick + Regime footer.
 * Uses canonical PALETTE.positive / PALETTE.negative (emerald-400 / rose-400) uniformly.
 */
export function BacktestPerformancePanel({
  backtest,
  backtestLoading,
  backtestFetching,
  backtestError,
  onRetry,
  calibration,
  activeTier,
  activeRegime,
}: BacktestPerformancePanelProps) {
  const { t } = useTranslation();

  if (backtestLoading) {
    return (
      <div className="@container space-y-3" role="status">
        <p className="text-xs text-muted-foreground">{t("dialog.bt_loading")}</p>
        <Card
          size="sm"
          className="gap-4 ring-0 border border-border bg-card p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-7 w-28" />
          </div>
          <div className="flex flex-col items-center gap-3 py-1">
            <Skeleton className="size-[136px] rounded-full" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-5 w-20 rounded-md" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2.5 border-t border-border pt-3 @sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-3 py-2.5"
              >
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-5 w-14" />
              </div>
            ))}
          </div>
        </Card>
        <Card size="sm" className="gap-2.5 ring-0 border border-border bg-card p-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="h-2 w-4/5 rounded-full" />
        </Card>
      </div>
    );
  }

  if (backtestError) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <AlertCircle aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t("dialog.bt_error")}</EmptyTitle>
          <EmptyDescription>{t("dialog.bt_error_desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            type="button"
            size="sm"
            onClick={onRetry}
            disabled={backtestFetching}
            aria-busy={backtestFetching}
          >
            <RefreshCw data-icon="inline-start" />
            {t("common.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  if (!backtest || backtest.trades <= 0) {
    return (
      <Card
        size="sm"
        className="ring-0 border border-border bg-card px-4 py-3 text-xs leading-relaxed text-muted-foreground"
      >
        {t("dialog.bt_insufficient")}
      </Card>
    );
  }

  const clampedWr = Math.min(1, Math.max(0, backtest.winRate));
  const winPct = Math.round(clampedWr * 100);
  const wins = Math.round(clampedWr * backtest.trades);
  const losses = Math.max(0, backtest.trades - wins);

  const winArcRaw = DONUT_CIRCUMFERENCE * clampedWr;
  const lossArcRaw = DONUT_CIRCUMFERENCE * (1 - clampedWr);
  const splitGap = clampedWr >= 0.06 && clampedWr <= 0.94 ? DONUT_ARC_GAP : 0;
  const winArcLen = Math.max(0, winArcRaw - splitGap);
  const lossArcLen = Math.max(0, lossArcRaw - splitGap);

  const edgeLabel =
    backtest.expectancy > 0
      ? t("dialog.bt_edge_positive")
      : backtest.expectancy < 0
        ? t("dialog.bt_edge_negative")
        : t("dialog.bt_edge_flat");
  const edgeBadge =
    backtest.expectancy > 0
      ? badgeClass(BADGE.positive)
      : backtest.expectancy < 0
        ? badgeClass(BADGE.negative)
        : badgeClass(BADGE.neutral);

  const tierColumns = TIERS.map((tier) => ({
    tier,
    stat: backtest.perTier?.[tier],
  }));
  const hasAnyTierData = tierColumns.some((col) => (col.stat?.trades ?? 0) > 0);
  const regimeStat = activeRegime ? backtest.perRegime?.[activeRegime] : undefined;
  const showRegimeFooter = Boolean(
    calibration || (regimeStat && regimeStat.trades > 0 && activeRegime),
  );
  const showBreakdownCard = Boolean(calibration || hasAnyTierData || showRegimeFooter);

  return (
    <div className="@container space-y-3">
      {/* Card 1: Full-Width Centered Donut Chart Spotlight + 3 Core R Metrics */}
      <Card
        size="sm"
        className="gap-4 ring-0 border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {t("dialog.bt_win_rate")}
          </span>
          <Badge variant="outline" className={cn(BADGE_CLASS, edgeBadge)}>
            {edgeLabel}
          </Badge>
        </div>

        <div className="flex flex-col items-center gap-3 py-1">
          <div
            role="img"
            aria-label={`${winPct}% ${t("dialog.bt_win_rate")} (${t("dialog.bt_win_loss_ratio", { wins, losses })})`}
            className="relative size-[136px] shrink-0"
          >
            <svg
              viewBox="0 0 120 120"
              className="size-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="60"
                cy="60"
                r={DONUT_RADIUS}
                fill="none"
                className="stroke-zinc-400/15"
                strokeWidth="11"
              />
              {lossArcLen > 0 && (
                <circle
                  cx="60"
                  cy="60"
                  r={DONUT_RADIUS}
                  fill="none"
                  className="stroke-rose-400"
                  strokeWidth="11"
                  strokeLinecap={splitGap > 0 ? "round" : "butt"}
                  strokeDasharray={`${lossArcLen} ${DONUT_CIRCUMFERENCE}`}
                  strokeDashoffset={-(winArcRaw + splitGap / 2)}
                />
              )}
              {winArcLen > 0 && (
                <circle
                  cx="60"
                  cy="60"
                  r={DONUT_RADIUS}
                  fill="none"
                  className="stroke-emerald-400"
                  strokeWidth="11"
                  strokeLinecap={splitGap > 0 ? "round" : "butt"}
                  strokeDasharray={`${winArcLen} ${DONUT_CIRCUMFERENCE}`}
                  strokeDashoffset={-(splitGap / 2)}
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center tabular-nums">
              <span
                className={cn(
                  "text-3xl font-extrabold tracking-tight leading-none",
                  clampedWr >= 0.5
                    ? PALETTE.positive.text
                    : PALETTE.negative.text,
                )}
              >
                {winPct}%
              </span>
              <span className="mt-1 text-[11px] text-muted-foreground">
                {t("dialog.bt_trades", { count: backtest.trades })}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                BADGE_CLASS,
                "gap-1.5 tabular-nums",
                badgeClass(BADGE.positive),
              )}
            >
              <span>{t("dialog.bt_wins")}</span>
              <strong className="font-bold">{wins}</strong>
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                BADGE_CLASS,
                "gap-1.5 tabular-nums",
                badgeClass(BADGE.negative),
              )}
            >
              <span>{t("dialog.bt_losses")}</span>
              <strong className="font-bold">{losses}</strong>
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 border-t border-border pt-3.5 @sm:grid-cols-3">
          <CenteredMetricTile
            label={t("dialog.bt_expectancy")}
            value={formatSignedR(backtest.expectancy)}
            valueClass={
              backtest.expectancy > 0
                ? PALETTE.positive.text
                : backtest.expectancy < 0
                  ? PALETTE.negative.text
                  : "text-foreground"
            }
          />
          <CenteredMetricTile
            label={t("dialog.bt_profit_factor")}
            value={
              Number.isFinite(backtest.profitFactor)
                ? `${backtest.profitFactor.toFixed(2)}x`
                : "∞"
            }
            valueClass={
              backtest.profitFactor >= 1
                ? PALETTE.positive.text
                : PALETTE.negative.text
            }
          />
          <CenteredMetricTile
            label={t("dialog.bt_max_drawdown")}
            value={`-${backtest.maxDrawdownR.toFixed(2)}R`}
            valueClass={PALETTE.negative.text}
          />
        </div>
      </Card>

      {/* Card 2: Full-Width Tier Breakdown (Subgrid Horizontal Rows) + Regime Strip */}
      {showBreakdownCard && (
        <Card
          size="sm"
          className="gap-3 ring-0 border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t("dialog.bt_tier_breakdown")}
            </span>
            {calibration && (
              <Badge
                variant="outline"
                className={cn(
                  BADGE_CLASS,
                  "tabular-nums",
                  calibration.winRate == null
                    ? badgeClass(BADGE.neutral)
                    : calibration.winRate >= 0.5
                      ? badgeClass(BADGE.positive)
                      : badgeClass(BADGE.negative),
                )}
              >
                {t("dialog.grade_label")} {calibration.tier} ·{" "}
                {calibration.winRate == null
                  ? t("dialog.low_sample")
                  : `${Math.round(calibration.winRate * 100)}%${
                      calibration.expectancy != null
                        ? ` (${formatSignedR(calibration.expectancy)})`
                        : ""
                    }`}
              </Badge>
            )}
          </div>

          {hasAnyTierData && (
            <div className="grid grid-cols-1 gap-1.5 @md:grid-cols-[minmax(124px,auto)_minmax(76px,auto)_1fr_44px_62px] tabular-nums">
              {tierColumns.map(({ tier, stat }) => {
                const count = stat?.trades ?? 0;
                const hasTrades = count > 0 && stat != null;
                const rowWrPct = hasTrades
                  ? Math.round(Math.min(1, Math.max(0, stat.winRate)) * 100)
                  : 0;
                const isCurrent = activeTier === tier;

                return (
                  <div
                    key={tier}
                    className={cn(
                      "grid grid-cols-2 items-center gap-x-3 gap-y-1.5 rounded-lg border px-3 py-2 text-xs @md:col-span-5 @md:grid-cols-subgrid",
                      isCurrent || hasTrades
                        ? "border-border bg-muted/50"
                        : "border-transparent bg-transparent opacity-60",
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                      <span>
                        {t("dialog.grade_label")} {tier}
                      </span>
                      {isCurrent && (
                        <Badge
                          variant="outline"
                          className={cn(
                            BADGE_CLASS,
                            !hasTrades
                              ? badgeClass(BADGE.neutral)
                              : rowWrPct >= 50
                                ? badgeClass(BADGE.positive)
                                : badgeClass(BADGE.negative),
                          )}
                        >
                          {t("dialog.bt_tier_active")}
                        </Badge>
                      )}
                    </span>

                    <span
                      className={cn(
                        "text-right text-[11px] @md:text-left",
                        isCurrent
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {t("dialog.bt_trades", { count })}
                    </span>

                    <div className="col-span-2 @md:col-span-1">
                      {hasTrades ? (
                        <div
                          aria-hidden="true"
                          className="relative h-2 w-full overflow-hidden rounded-full bg-zinc-400/15"
                        >
                          <span className="absolute inset-y-0 left-1/2 z-10 w-px bg-zinc-400/40" />
                          {rowWrPct > 0 && (
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                rowWrPct >= 50
                                  ? "bg-emerald-400"
                                  : "bg-rose-400",
                              )}
                              style={{ width: `${rowWrPct}%` }}
                            />
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          {t("dialog.bt_tier_empty")}
                        </span>
                      )}
                    </div>

                    <span
                      className={cn(
                        "font-bold @md:text-right",
                        !hasTrades
                          ? "text-muted-foreground"
                          : rowWrPct >= 50
                            ? PALETTE.positive.text
                            : PALETTE.negative.text,
                      )}
                    >
                      {hasTrades ? `${rowWrPct}%` : "-"}
                    </span>

                    <span
                      className={cn(
                        "text-right font-semibold",
                        !hasTrades
                          ? "text-muted-foreground"
                          : stat.expectancy > 0
                            ? PALETTE.positive.text
                            : stat.expectancy < 0
                              ? PALETTE.negative.text
                              : "text-muted-foreground",
                      )}
                    >
                      {hasTrades ? formatSignedR(stat.expectancy) : "-"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {showRegimeFooter && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2.5 text-[11px] tabular-nums">
              {regimeStat && regimeStat.trades > 0 && activeRegime ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      regimeStat.winRate >= 0.5
                        ? "bg-emerald-400"
                        : "bg-rose-400",
                    )}
                  />
                  {t("dialog.bt_regime_current", {
                    regime: t(REGIME_LABEL_KEYS[activeRegime]),
                    pct: Math.round(regimeStat.winRate * 100),
                    count: regimeStat.trades,
                  })}
                </span>
              ) : (
                <span />
              )}
              {calibration && (
                <span className="text-muted-foreground">
                  {calibration.sufficient
                    ? t("dialog.calib_sufficient", {
                        count: calibration.sample,
                      })
                    : t("dialog.calib_insufficient", {
                        count: calibration.sample,
                      })}
                </span>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
