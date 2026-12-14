import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { BADGE, PALETTE, badgeClass } from "@/constants";
import { formatPrice } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { AssetType } from "@/types/asset";
import type { ChartStats } from "../model/chart-indicators";

export interface DayRangeCardProps {
  stats: ChartStats;
  assetType?: AssetType;
  support?: number;
  resistance?: number;
  currentPrice?: number;
  embedded?: boolean;
}

function formatDistancePct(target: number, currentPrice?: number): string | null {
  if (typeof currentPrice !== "number" || currentPrice <= 0) return null;
  const pct = ((target - currentPrice) / currentPrice) * 100;
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

/**
 * Spatial price map inside the Technical Indicators accordion:
 * unites intraday range gauge, Support/Resistance anchor levels,
 * and 7D / 30D / vs EMA 200 momentum readouts in one container-responsive card.
 */
export function DayRangeCard({
  stats,
  assetType,
  support,
  resistance,
  currentPrice,
}: DayRangeCardProps) {
  const { t } = useTranslation();

  const hasDayRange = stats.dayHigh !== null && stats.dayLow !== null;
  const hasLevels =
    typeof support === "number" &&
    Number.isFinite(support) &&
    typeof resistance === "number" &&
    Number.isFinite(resistance);
  const hasMomentum =
    stats.return7d !== null ||
    stats.return30d !== null ||
    stats.ema200DistancePct !== null;

  if (!hasDayRange && !hasLevels && !hasMomentum) {
    return null;
  }

  const rawRangePct = stats.dayRangePct ?? 50;
  const clampedMarkerPct = Math.max(4, Math.min(96, rawRangePct));
  const atrNominal =
    stats.atr14d !== null ? formatPrice(stats.atr14d, assetType) : null;

  const atrBadge =
    stats.atrUsagePct !== null ? (
      <Badge
        variant="outline"
        tabIndex={atrNominal ? 0 : undefined}
        className={cn(
          "rounded-md text-[10px] font-bold uppercase tracking-wider tabular-nums",
          atrNominal &&
            "cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          stats.atrUsagePct >= 100
            ? badgeClass(BADGE.warning)
            : badgeClass(BADGE.neutral),
        )}
      >
        {t("dialog.chart_atr_usage", { pct: stats.atrUsagePct })}
      </Badge>
    ) : null;

  const atrControl = atrBadge
    ? atrNominal ? (
        <Tooltip>
          <TooltipTrigger asChild>{atrBadge}</TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
            {t("dialog.chart_atr_tooltip", { value: atrNominal })}
          </TooltipContent>
        </Tooltip>
      ) : (
        atrBadge
      )
    : null;

  const momentumStats = [
    { label: t("dialog.chart_ret_7d"), value: stats.return7d },
    { label: t("dialog.chart_ret_30d"), value: stats.return30d },
    { label: t("dialog.chart_vs_ema200"), value: stats.ema200DistancePct },
  ];

  const supDist =
    typeof support === "number" ? formatDistancePct(support, currentPrice) : null;
  const resDist =
    typeof resistance === "number"
      ? formatDistancePct(resistance, currentPrice)
      : null;

  return (
    <div className="@container">
      <Card
        size="sm"
        className="gap-3.5 ring-0 border border-border bg-card p-4"
      >
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t("dialog.chart_day_range")}
            </span>
            {hasDayRange && stats.dayRangePct !== null && (
              <Badge
                variant="outline"
                className={cn(
                  "rounded-md text-[10px] font-bold uppercase tracking-wider tabular-nums",
                  badgeClass(BADGE.neutral),
                )}
              >
                {t("dialog.chart_range_pos", {
                  pct: Math.round(stats.dayRangePct),
                })}
              </Badge>
            )}
          </div>
          {atrControl}
        </div>

        {/* Full-Width Intraday Range Rail */}
        {hasDayRange && stats.dayHigh !== null && stats.dayLow !== null && (
          <div className="space-y-1.5 tabular-nums">
            <div
              role="img"
              aria-label={`${t("dialog.chart_day_range")}: ${t("dialog.chart_range_pos", { pct: Math.round(rawRangePct) })}`}
              className="relative flex h-3.5 items-center"
            >
              <div className="relative h-2 w-full rounded-full bg-zinc-400/15">
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-1/2 z-10 w-px bg-zinc-400/40"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-y-0 left-0 rounded-full",
                    rawRangePct >= 50 ? "bg-emerald-400" : "bg-rose-400",
                  )}
                  style={{
                    width: `${Math.max(0, Math.min(100, rawRangePct))}%`,
                  }}
                />
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 z-20 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
                  style={{ left: `${clampedMarkerPct}%` }}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("dialog.ohlc_low")}
                </span>
                <span className="font-bold text-foreground">
                  {formatPrice(stats.dayLow, assetType)}
                </span>
              </div>
              {atrNominal && (
                <span className="hidden text-[11px] text-muted-foreground @sm:inline">
                  {t("dialog.chart_atr_nominal", { value: atrNominal })}
                </span>
              )}
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("dialog.ohlc_high")}
                </span>
                <span className="font-bold text-foreground">
                  {formatPrice(stats.dayHigh, assetType)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Unified Bottom Spatial Row: Support / Resistance Anchors + Momentum Deltas */}
        {(hasLevels || hasMomentum) && (
          <div
            className={cn(
              "grid grid-cols-1 gap-3 tabular-nums",
              hasDayRange && "border-t border-border pt-3.5",
              hasLevels && hasMomentum && "@xl:grid-cols-12 @xl:items-center",
            )}
          >
            {hasLevels && (
              <div
                className={cn(
                  "grid grid-cols-2 gap-2.5",
                  hasMomentum && "@xl:col-span-6",
                )}
              >
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span
                        aria-hidden="true"
                        className="size-1.5 shrink-0 rounded-full bg-emerald-400"
                      />
                      <span className="truncate">{t("dialog.support")}</span>
                    </div>
                    <div className="mt-0.5 truncate text-sm font-bold text-foreground">
                      {formatPrice(support, assetType)}
                    </div>
                  </div>
                  {supDist && (
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-semibold",
                        PALETTE.positive.text,
                      )}
                    >
                      {supDist}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span
                        aria-hidden="true"
                        className="size-1.5 shrink-0 rounded-full bg-rose-400"
                      />
                      <span className="truncate">{t("dialog.resistance")}</span>
                    </div>
                    <div className="mt-0.5 truncate text-sm font-bold text-foreground">
                      {formatPrice(resistance, assetType)}
                    </div>
                  </div>
                  {resDist && (
                    <span
                      className={cn(
                        "shrink-0 text-[11px] font-semibold",
                        PALETTE.negative.text,
                      )}
                    >
                      {resDist}
                    </span>
                  )}
                </div>
              </div>
            )}

            {hasMomentum && (
              <div
                className={cn(
                  "grid grid-cols-3 divide-x divide-border",
                  hasLevels &&
                    "border-t border-border pt-3 @xl:col-span-6 @xl:border-t-0 @xl:border-l @xl:pt-0 @xl:pl-3",
                )}
              >
                {momentumStats.map((stat, idx) => (
                  <div
                    key={stat.label}
                    className={cn(
                      "min-w-0",
                      idx === 0 && "pr-2.5",
                      idx === 1 && "px-2.5",
                      idx === 2 && "pl-2.5",
                    )}
                  >
                    <div className="truncate text-[11px] font-medium text-muted-foreground">
                      {stat.label}
                    </div>
                    <div
                      className={cn(
                        "mt-0.5 text-sm font-bold leading-tight",
                        stat.value === null
                          ? "text-muted-foreground"
                          : stat.value > 0
                            ? PALETTE.positive.text
                            : stat.value < 0
                              ? PALETTE.negative.text
                              : "text-muted-foreground",
                      )}
                    >
                      {stat.value === null
                        ? "-"
                        : `${stat.value > 0 ? "+" : ""}${stat.value.toFixed(1)}%`}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
