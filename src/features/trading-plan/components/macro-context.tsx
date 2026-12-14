import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BADGE, badgeClass } from "@/constants";
import { cn } from "@/lib/utils";
import type { MacroContext } from "@/services/queries/use-macro-context";
import {
  dayDate,
  eventDate,
  eventLabel,
  flowTone,
  untilLabel,
  usdFlow,
} from "../model/macro-format";
import { CardSourceFooter } from "./card-source-footer";

/** Badge-row chip for a high-impact release within 24 hours; the label alone carries the meaning. */
export function EventRiskBadge({
  context,
  withTooltip = true,
}: {
  context: MacroContext;
  withTooltip?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const event = context.nextEvent;
  if (!context.eventSoon || !event) return null;
  const chip = (
    <Badge
      variant="outline"
      tabIndex={withTooltip ? 0 : undefined}
      className={cn(
        "font-semibold uppercase tracking-wider text-[10px] rounded-md whitespace-nowrap tabular-nums",
        withTooltip && "cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        badgeClass(BADGE.warning),
      )}
    >
      {t("dialog.macro_event_badge", {
        event: eventLabel(event.title, event.country, t),
        time: untilLabel(event.timestamp - context.now, t),
      })}
    </Badge>
  );
  if (!withTooltip) return chip;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
        {t("dialog.macro_event_tooltip", {
          title: event.title,
          date: eventDate(event.timestamp, i18n.language),
        })}
      </TooltipContent>
    </Tooltip>
  );
}

function CatalystSlot({
  label,
  value,
  sub,
  hint,
  valueClass,
  className,
}: {
  label: string;
  value: string;
  sub?: string;
  hint?: string;
  valueClass?: string;
  className?: string;
}) {
  const slot = (
    <div
      tabIndex={hint ? 0 : undefined}
      className={cn(
        "min-w-0",
        hint &&
          "cursor-help rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <div className="truncate text-[11px] font-medium text-muted-foreground">
        {label}
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
        <span
          className={cn(
            "truncate text-sm font-bold tracking-tight",
            valueClass ?? "text-foreground",
          )}
        >
          {value}
        </span>
        {sub && (
          <span className="truncate text-[11px] text-muted-foreground">
            {sub}
          </span>
        )}
      </div>
    </div>
  );

  if (!hint) return slot;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{slot}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}

function MacroChip({
  label,
  value,
  sub,
  hint,
  valueClass,
}: {
  label: string;
  value: string;
  sub?: string;
  hint?: string;
  valueClass?: string;
}) {
  const chip = (
    <div
      tabIndex={hint ? 0 : undefined}
      className={cn(
        "min-w-0 rounded-lg border border-border bg-muted/50 px-3 py-2",
        hint &&
          "cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      <div className="truncate text-[11px] font-medium text-muted-foreground">
        {label}
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
        <span
          className={cn(
            "truncate text-sm font-bold tracking-tight",
            valueClass ?? "text-foreground",
          )}
        >
          {value}
        </span>
        {sub && (
          <span className="truncate text-[11px] text-muted-foreground">
            {sub}
          </span>
        )}
      </div>
    </div>
  );

  if (!hint) return chip;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{chip}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}

/** Macro context card supporting 2-column quadrant ("card") and full-width Row 1 ("banner") layouts. */
export function MacroContextCard({
  context,
  className,
  layout = "card",
}: {
  context: MacroContext;
  className?: string;
  embedded?: boolean;
  layout?: "card" | "banner";
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { nextEvent, seasonality, etfFlow, halving, msciReview } = context;
  if (!nextEvent && !seasonality && !etfFlow && !halving && !msciReview) return null;

  const monthName = (month: number) =>
    new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
      Date.UTC(2000, month, 1),
    );
  const median = seasonality
    ? `${new Intl.NumberFormat(locale, { signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(seasonality.medianPct)}%`
    : "";

  const eventHint = nextEvent
    ? t("dialog.macro_event_note", {
        title: nextEvent.title,
        date: eventDate(nextEvent.timestamp, locale),
      })
    : undefined;
  const seasonalityHint = seasonality
    ? t("dialog.macro_seasonality_note", {
        month: monthName(seasonality.month),
        up: seasonality.up,
        years: seasonality.years,
        from: seasonality.firstYear,
        to: seasonality.lastYear,
        median,
      })
    : undefined;
  const etfHint = etfFlow
    ? t("dialog.macro_etf_note", {
        asset: etfFlow.asset,
        flow: usdFlow(etfFlow.day5Usd, locale),
        date: dayDate(etfFlow.date, locale),
      })
    : undefined;
  const halvingHint = halving
    ? t("dialog.macro_halving_note", {
        days: halving.days,
        date: dayDate(halving.date, locale, true),
      })
    : undefined;
  const msciHint = msciReview
    ? t("dialog.macro_msci_note", {
        announcement: dayDate(msciReview.announcement, locale, true),
        effective: dayDate(msciReview.effective, locale, true),
      })
    : undefined;

  const badge = context.eventSoon ? (
    <EventRiskBadge context={context} />
  ) : (
    <Badge
      variant="outline"
      className={cn(
        "rounded-md text-[10px] font-bold uppercase tracking-wider",
        badgeClass(BADGE.neutral),
      )}
    >
      {t("dialog.macro_not_signal")}
    </Badge>
  );

  const hasFlowSlot = Boolean(etfFlow || halving || msciReview);
  const seasonalityLabel = t("dialog.macro_seasonality", {
    month: monthName(seasonality?.month ?? new Date(context.now).getUTCMonth()),
  });
  const seasonalityValue = seasonality
    ? `${seasonality.up}/${seasonality.years}`
    : "-";
  const flowChip = etfFlow
    ? {
        label: t("dialog.macro_etf_day", { asset: etfFlow.asset }),
        value: usdFlow(etfFlow.day1Usd, locale),
        hint: etfHint,
        valueClass: flowTone(etfFlow.day1Usd),
      }
    : halving
      ? {
          label: t("dialog.macro_halving_days"),
          value: String(halving.days),
          hint: halvingHint,
          valueClass: undefined,
        }
      : msciReview
        ? {
            label: t("dialog.macro_msci"),
            value: dayDate(msciReview.announcement, locale),
            hint: msciHint,
            valueClass: undefined,
          }
        : null;

  const tftcLink = etfFlow ? (
    /* CC BY 4.0 asks for a credit linking back to the tracker. */
    <a
      href="https://www.tftc.io/bitcoin-etf-flows"
      target="_blank"
      rel="noopener noreferrer"
      className="text-[11px] text-muted-foreground underline underline-offset-4 hover:text-foreground"
    >
      {t("calendar.source_link", { source: "TFTC" })}
    </a>
  ) : null;

  if (layout === "card") {
    const eventCallout = (
      <div
        tabIndex={eventHint ? 0 : undefined}
        className={cn(
          "flex items-baseline justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2.5 tabular-nums",
          eventHint &&
            "cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        <div className="min-w-0">
          <div className="truncate text-[11px] font-medium text-muted-foreground">
            {t("dialog.macro_next_event")}
          </div>
          <div className="mt-0.5 truncate text-base font-bold tracking-tight leading-tight text-foreground">
            {nextEvent ? eventLabel(nextEvent.title, nextEvent.country, t) : "-"}
          </div>
        </div>
        {nextEvent && (
          <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
            {untilLabel(nextEvent.timestamp - context.now, t)}
          </span>
        )}
      </div>
    );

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
            {t("dialog.macro_title")}
          </span>
          {badge}
        </div>

        <div className="space-y-2">
          {eventHint ? (
            <Tooltip>
              <TooltipTrigger asChild>{eventCallout}</TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
                {eventHint}
              </TooltipContent>
            </Tooltip>
          ) : (
            eventCallout
          )}

          <div
            className={cn(
              "grid gap-2",
              flowChip ? "grid-cols-2" : "grid-cols-1",
            )}
          >
            <MacroChip
              label={seasonalityLabel}
              value={seasonalityValue}
              sub={seasonality ? median : undefined}
              hint={seasonalityHint}
            />
            {flowChip && (
              <MacroChip
                label={flowChip.label}
                value={flowChip.value}
                hint={flowChip.hint}
                valueClass={flowChip.valueClass}
              />
            )}
          </div>
        </div>

        {tftcLink && <CardSourceFooter>{tftcLink}</CardSourceFooter>}
      </Card>
    );
  }

  return (
    <Card
      size="sm"
      className={cn(
        "gap-3 ring-0 border border-border bg-card p-3.5",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("dialog.macro_title")}
        </span>
        <div className="flex items-center gap-2">
          {tftcLink}
          {badge}
        </div>
      </div>

      <div
        className={cn(
          "grid grid-cols-1 gap-2.5 @sm:gap-0 @sm:divide-x @sm:divide-border",
          hasFlowSlot ? "@sm:grid-cols-3" : "@sm:grid-cols-2",
        )}
      >
        <CatalystSlot
          label={
            nextEvent
              ? `${t("dialog.macro_next_event")} · ${untilLabel(nextEvent.timestamp - context.now, t)}`
              : t("dialog.macro_next_event")
          }
          value={nextEvent ? eventLabel(nextEvent.title, nextEvent.country, t) : "-"}
          sub={nextEvent ? eventDate(nextEvent.timestamp, locale) : undefined}
          hint={eventHint}
          className="@sm:pr-3"
        />
        <CatalystSlot
          label={seasonalityLabel}
          value={seasonalityValue}
          sub={seasonality ? median : undefined}
          hint={seasonalityHint}
          className={hasFlowSlot ? "@sm:px-3" : "@sm:pl-3"}
        />
        {flowChip && (
          <CatalystSlot
            label={flowChip.label}
            value={flowChip.value}
            hint={flowChip.hint}
            valueClass={flowChip.valueClass}
            className="@sm:pl-3"
          />
        )}
      </div>
    </Card>
  );
}
