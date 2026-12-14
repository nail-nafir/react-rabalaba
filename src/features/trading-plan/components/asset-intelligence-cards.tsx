import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BADGE, PALETTE, badgeClass } from "@/constants";
import { CardSourceFooter } from "./card-source-footer";
import type {
  CotPositionMetric,
  CryptoDerivativeMetric,
} from "@/features/market/model/market-intelligence";
import { cn } from "@/lib/utils";

const BADGE_BASE =
  "rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap";

function compactUsd(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function compactSigned(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value);
}

/** Warning badge shown when a stock's next earnings date is within 48 hours. */
export function EarningsSoonBadge({
  nextEarningsMs,
  withTooltip = true,
}: {
  nextEarningsMs: number;
  withTooltip?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const dateLabel = new Date(nextEarningsMs).toLocaleDateString(i18n.language, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const chip = (
    <Badge
      variant="outline"
      tabIndex={withTooltip ? 0 : undefined}
      className={cn(
        BADGE_BASE,
        withTooltip && "cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        badgeClass(BADGE.warning),
      )}
    >
      {t("dialog.fund_earnings_soon_badge")}
    </Badge>
  );

  if (!withTooltip) return chip;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
        {t("dialog.fund_earnings_soon_tooltip", { date: dateLabel })}
      </TooltipContent>
    </Tooltip>
  );
}

function QuadrantChip({
  label,
  value,
  valueClass,
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-muted/50 px-3 py-2">
      <div className="truncate text-[11px] font-medium text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 truncate text-sm font-bold tracking-tight tabular-nums",
          valueClass ?? "text-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

/** Crypto per-symbol perpetual derivatives quadrant card (hero 8H funding + OI & premium chips). */
export function PerpDerivativesCard({
  metric,
  className,
}: {
  metric: CryptoDerivativeMetric;
  className?: string;
  embedded?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const crowdedLong = metric.fundingRate8hPct >= 0.03;
  const crowdedShort = metric.fundingRate8hPct <= -0.03;
  const statusLabel = crowdedLong
    ? t("dialog.perp_crowded_long")
    : crowdedShort
      ? t("dialog.perp_crowded_short")
      : t("dialog.perp_balanced");
  const statusBadge =
    crowdedLong || crowdedShort ? badgeClass(BADGE.warning) : badgeClass(BADGE.neutral);

  const fundingTone =
    crowdedLong || crowdedShort
      ? PALETTE.warning.text
      : metric.fundingRate8hPct >= 0
        ? PALETTE.positive.text
        : PALETTE.negative.text;
  const premiumTone =
    metric.markPremiumPct > 0
      ? PALETTE.positive.text
      : metric.markPremiumPct < 0
        ? PALETTE.negative.text
        : "text-muted-foreground";
  const oiText = compactUsd(metric.openInterestUsd, i18n.language);
  const fundingText = `${metric.fundingRate8hPct >= 0 ? "+" : ""}${metric.fundingRate8hPct.toFixed(3)}%`;
  const premiumText = `${metric.markPremiumPct >= 0 ? "+" : ""}${metric.markPremiumPct.toFixed(2)}%`;

  return (
    <Card
      size="sm"
      className={cn(
        "flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("dialog.perp_title")}
        </span>
        <Badge variant="outline" className={cn(BADGE_BASE, statusBadge)}>
          {statusLabel}
        </Badge>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5 tabular-nums">
          <span className="text-xs font-medium text-muted-foreground">
            {t("dialog.perp_funding_8h")}
          </span>
          <span className={cn("text-lg font-bold tracking-tight leading-none", fundingTone)}>
            {fundingText}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <QuadrantChip label={t("dialog.perp_oi")} value={oiText} />
          <QuadrantChip
            label={t("dialog.perp_premium")}
            value={premiumText}
            valueClass={premiumTone}
          />
        </div>
      </div>

      <CardSourceFooter>{t("dialog.perp_footer")}</CardSourceFooter>
    </Card>
  );
}

/** Commodity & Forex per-symbol institutional CFTC COT quadrant card with hero net position & 52W zone gauge. */
export function CotPositionCard({
  metric,
  className,
}: {
  metric: CotPositionMetric;
  className?: string;
  embedded?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const netLabel =
    metric.group === "managed_money"
      ? t("dialog.cot_net_managed")
      : t("dialog.cot_net_leveraged");
  const postureLabel =
    metric.netPosition > 0
      ? t("dialog.cot_bullish")
      : metric.netPosition < 0
        ? t("dialog.cot_bearish")
        : t("dialog.cot_neutral");
  const postureBadge =
    metric.netPosition > 0
      ? badgeClass(BADGE.positive)
      : metric.netPosition < 0
        ? badgeClass(BADGE.negative)
        : badgeClass(BADGE.neutral);

  const reportDate = new Intl.DateTimeFormat(i18n.language, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(Date.parse(`${metric.reportDate}T00:00:00Z`));

  const netTone =
    metric.netPosition > 0
      ? PALETTE.positive.text
      : metric.netPosition < 0
        ? PALETTE.negative.text
        : "text-muted-foreground";
  const weeklyTone =
    metric.weeklyChange > 0
      ? PALETTE.positive.text
      : metric.weeklyChange < 0
        ? PALETTE.negative.text
        : "text-muted-foreground";
  const isExtreme = metric.cotIndex52w >= 80 || metric.cotIndex52w <= 20;
  const indexTone = isExtreme ? PALETTE.warning.text : "text-foreground";
  const clampedCotPct = Math.max(4, Math.min(96, metric.cotIndex52w));

  return (
    <Card
      size="sm"
      className={cn(
        "flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("dialog.cot_title")}
        </span>
        <Badge variant="outline" className={cn(BADGE_BASE, postureBadge)}>
          {postureLabel}
        </Badge>
      </div>

      <div className="space-y-3 tabular-nums">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-medium text-muted-foreground">
              {netLabel}
            </div>
            <div className={cn("mt-0.5 text-lg font-bold tracking-tight leading-none", netTone)}>
              {compactSigned(metric.netPosition, i18n.language)}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-medium text-muted-foreground">
              {t("dialog.cot_weekly_change")}
            </div>
            <div className={cn("mt-0.5 text-xs font-bold", weeklyTone)}>
              {compactSigned(metric.weeklyChange, i18n.language)}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-[11px]">
            <span className="font-medium text-muted-foreground">
              {t("dialog.cot_index_52w")}
            </span>
            <span className={cn("font-bold", indexTone)}>
              {metric.cotIndex52w}/100
            </span>
          </div>
          <div
            role="img"
            aria-label={`${t("dialog.cot_index_52w")}: ${metric.cotIndex52w}/100`}
            className="relative flex h-3.5 items-center"
          >
            <div className="relative h-2 w-full rounded-full bg-zinc-400/15">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[20%] rounded-l-full bg-amber-400"
              />
              <span
                aria-hidden="true"
                className="absolute inset-y-0 right-0 w-[20%] rounded-r-full bg-amber-400"
              />
              <span
                aria-hidden="true"
                className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
                style={{ left: `${clampedCotPct}%` }}
              />
            </div>
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>0</span>
            <span>50</span>
            <span>100</span>
          </div>
        </div>
      </div>

      <CardSourceFooter>{t("dialog.cot_footer", { date: reportDate })}</CardSourceFooter>
    </Card>
  );
}
