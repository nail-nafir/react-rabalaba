import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BADGE, PALETTE, badgeClass } from "@/constants";
import { releaseFamily } from "@/features/economic-calendar/model/calendar";
import { cn } from "@/lib/utils";
import type { MacroContext } from "@/services/queries/use-macro-context";

const RELEASE_LABELS: Record<string, string> = {
  fomc: "FOMC", "fomc-press": "FOMC", "fomc-minutes": "FOMC", cpi: "CPI", jobs: "NFP",
  ppi: "PPI", gdp: "GDP", pce: "PCE", jolts: "JOLTS",
};

function eventLabel(title: string, country: string, t: TFunction): string {
  const family = country === "US" ? releaseFamily(title) : null;
  if (family) return RELEASE_LABELS[family];
  return t(/interest rate/i.test(title) ? "dialog.macro_rate_decision" : "dialog.macro_release");
}

function untilLabel(ms: number, t: TFunction): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return t("dialog.macro_in_minutes", { count: minutes });
  if (minutes < 48 * 60) return t("dialog.macro_in_hours", { count: Math.round(minutes / 60) });
  return t("dialog.macro_in_days", { count: Math.round(minutes / 1440) });
}

const eventDate = (timestamp: number, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Jakarta", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(timestamp);
const dayDate = (date: string, locale: string, withYear = false) =>
  new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) })
    .format(Date.parse(`${date}T00:00:00Z`));
const usdFlow = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: 1, signDisplay: "exceptZero",
  }).format(value);
const flowTone = (value: number) => (value > 0 ? PALETTE.positive.text : value < 0 ? PALETTE.negative.text : "");

/** Badge-row chip for a high-impact release within 24 hours; the label alone carries the meaning. */
export function EventRiskBadge({ context }: { context: MacroContext }) {
  const { t, i18n } = useTranslation();
  const event = context.nextEvent;
  if (!context.eventSoon || !event) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          tabIndex={0}
          className={cn("font-semibold uppercase tracking-wider text-[10px] rounded-md whitespace-nowrap tabular-nums cursor-help", badgeClass(BADGE.warning))}
        >
          {t("dialog.macro_event_badge", { event: eventLabel(event.title, event.country, t), time: untilLabel(event.timestamp - context.now, t) })}
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
        {t("dialog.macro_event_tooltip", { title: event.title, date: eventDate(event.timestamp, i18n.language) })}
      </TooltipContent>
    </Tooltip>
  );
}

function StatCell({ value, label, className }: { value: string; label: string; className?: string }) {
  return (
    <Card className="min-w-0 border-border border">
      <CardContent>
        <div className={cn("text-sm font-bold tracking-tight tabular-nums wrap-break-word", className)}>{value}</div>
        <CardDescription className="text-[10px] text-muted-foreground">{label}</CardDescription>
      </CardContent>
    </Card>
  );
}

/** Supporting-score card: macro agenda, month seasonality and the asset class's flow reference. */
export function MacroContextCard({ context }: { context: MacroContext }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { nextEvent, seasonality, etfFlow, halving, msciReview } = context;
  if (!nextEvent && !seasonality && !etfFlow && !halving && !msciReview) return null;
  const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, month, 1));
  const median = seasonality
    ? `${new Intl.NumberFormat(locale, { signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(seasonality.medianPct)}%`
    : "";

  return (
    <Card className="border border-border bg-muted/50">
      <CardContent className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t("dialog.macro_title")}</CardTitle>
          <Badge variant="outline" className="font-bold uppercase tracking-wider text-[10px] rounded-md text-muted-foreground border-muted-foreground/30">
            {t("dialog.macro_not_signal")}
          </Badge>
        </div>
        {/* Wraps to two columns on phones instead of clipping a value. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
          <StatCell
            value={nextEvent ? eventLabel(nextEvent.title, nextEvent.country, t) : "—"}
            label={nextEvent ? untilLabel(nextEvent.timestamp - context.now, t) : t("dialog.macro_next_event")}
          />
          <StatCell
            value={seasonality ? `${seasonality.up}/${seasonality.years}` : "—"}
            label={t("dialog.macro_seasonality", { month: monthName(seasonality?.month ?? new Date(context.now).getUTCMonth()) })}
          />
          {etfFlow ? (
            <StatCell value={usdFlow(etfFlow.day1Usd, locale)} label={t("dialog.macro_etf_day", { asset: etfFlow.asset })} className={flowTone(etfFlow.day1Usd)} />
          ) : halving ? (
            <StatCell value={String(halving.days)} label={t("dialog.macro_halving_days")} />
          ) : msciReview ? (
            <StatCell value={dayDate(msciReview.announcement, locale)} label={t("dialog.macro_msci")} />
          ) : null}
        </div>
        {nextEvent && (
          <p className="text-[10px] text-muted-foreground">
            {t("dialog.macro_event_note", { title: nextEvent.title, date: eventDate(nextEvent.timestamp, locale) })}
          </p>
        )}
        {seasonality && (
          <p className="text-[10px] text-muted-foreground">
            {t("dialog.macro_seasonality_note", {
              month: monthName(seasonality.month), up: seasonality.up, years: seasonality.years,
              from: seasonality.firstYear, to: seasonality.lastYear, median,
            })}
          </p>
        )}
        {etfFlow && (
          <p className="text-[10px] text-muted-foreground">
            {t("dialog.macro_etf_note", { asset: etfFlow.asset, flow: usdFlow(etfFlow.day5Usd, locale), date: dayDate(etfFlow.date, locale) })}{" "}
            {/* CC BY 4.0 asks for a credit linking back to the tracker. */}
            <a href="https://www.tftc.io/bitcoin-etf-flows" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              {t("calendar.source_link", { source: "TFTC" })}
            </a>
          </p>
        )}
        {halving && (
          <p className="text-[10px] text-muted-foreground">
            {t("dialog.macro_halving_note", { days: halving.days, date: dayDate(halving.date, locale, true) })}
          </p>
        )}
        {msciReview && (
          <p className="text-[10px] text-muted-foreground">
            {t("dialog.macro_msci_note", { announcement: dayDate(msciReview.announcement, locale, true), effective: dayDate(msciReview.effective, locale, true) })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
