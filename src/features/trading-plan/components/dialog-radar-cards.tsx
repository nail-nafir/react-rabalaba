import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PercentageChange } from "@/components/shared/percentage-change";
import { BADGE, PALETTE, badgeClass } from "@/constants";
import { BEI_SHORTABLE_SYMBOLS, isBeiShortable } from "@/constants/idx";
import { BTC_HALVING_DATES, MSCI_INDEX_REVIEWS } from "@/constants/macro";
import { calendarDate } from "@/features/economic-calendar/model/calendar";
import type { summarizeEtfFlows } from "@/features/market/model/etf-flows";
import type {
  CotPositionMetric,
  CryptoDerivativeMetric,
  CryptoSentimentPayload,
} from "@/features/market/model/market-intelligence";
import type { UnifiedAsset } from "@/types/asset";
import type { CalendarEvent } from "@/types/calendar";
import type {
  Dominance,
  MarketContextByAssetClass,
  UsContext,
} from "@/types/market";
import type { IdxContext } from "@/types/market";
import type { MacroContext } from "@/services/queries/use-macro-context";
import {
  EventRiskBadge,
} from "./macro-context";
import { CardSourceFooter } from "./card-source-footer";
import {
  dayDate,
  eventDate,
  eventLabel,
  untilLabel,
} from "../model/macro-format";
import { cn } from "@/lib/utils";

const BADGE_CLASS =
  "rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap";

const TOP_PERP_COINS = ["BTC", "ETH", "SOL"] as const;

const COT_LABEL_KEYS: Record<string, string> = {
  "GC=F": "intelligence.cot_gold",
  "SI=F": "intelligence.cot_silver",
  "CL=F": "intelligence.cot_oil",
  "NG=F": "intelligence.cot_natgas",
  "HG=F": "intelligence.cot_copper",
  "EURUSD=X": "intelligence.cot_eur",
  "GBPUSD=X": "intelligence.cot_gbp",
  "USDJPY=X": "intelligence.cot_jpy",
  "AUDUSD=X": "intelligence.cot_aud",
  "USDCAD=X": "intelligence.cot_cad",
  "USDCHF=X": "intelligence.cot_chf",
};

function compactUsd(value: number, locale: string, signed = false): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    notation: "compact",
    maximumFractionDigits: 1,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(value);
}

function compactContracts(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    notation: "compact",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value);
}

function valueTone(value: number | undefined | null): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value === 0) {
    return "text-foreground";
  }
  return value > 0 ? PALETTE.positive.text : PALETTE.negative.text;
}

function fundingTone(rate8hPct: number): string {
  if (Math.abs(rate8hPct) >= 0.03) return PALETTE.warning.text;
  return rate8hPct >= 0 ? PALETTE.positive.text : PALETTE.negative.text;
}

function fngTone(value: number): string {
  if (value >= 60) return PALETTE.positive.text;
  if (value <= 40) return PALETTE.negative.text;
  return PALETTE.warning.text;
}

function Tile({
  label,
  value,
  sub,
  valueClass,
  hint,
  loading = false,
  trailing,
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
  hint?: string;
  loading?: boolean;
  trailing?: React.ReactNode;
}) {
  const tile = (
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
      {loading ? (
        <Skeleton className="mt-1.5 h-5 w-16" />
      ) : (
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
          {trailing}
        </div>
      )}
    </div>
  );

  if (!hint) return tile;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{tile}</TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}

function shortAgendaTitle(event: CalendarEvent, t: TFunction): string {
  const short = eventLabel(event.title, event.country, t);
  const genericRate = t("dialog.macro_rate_decision");
  const genericRelease = t("dialog.macro_release");
  if (short !== genericRate && short !== genericRelease) {
    return `${event.country} ${short}`;
  }
  return event.title.length > 28
    ? `${event.title.slice(0, 27)}...`
    : event.title;
}

/** Shared Row 1 card for ALL asset types: upcoming macro agenda + US 10Y Yield + CBOE VIX + asset seasonality. */
export function GlobalMacroAgendaCard({
  macro,
  upcomingEvents,
  eventsLoading,
  us10y,
  us10yLoading,
  vix,
  vixLoading,
}: {
  macro: MacroContext;
  upcomingEvents: CalendarEvent[];
  eventsLoading: boolean;
  us10y?: UnifiedAsset;
  us10yLoading: boolean;
  vix?: UnifiedAsset;
  vixLoading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const seasonality = macro.seasonality;

  const monthName = (month: number) =>
    new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
      Date.UTC(2000, month, 1),
    );
  const median = seasonality
    ? `${new Intl.NumberFormat(locale, {
        signDisplay: "exceptZero",
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }).format(seasonality.medianPct)}%`
    : "";
  const seasonalityLabel = t("dialog.macro_seasonality", {
    month: monthName(seasonality?.month ?? new Date(macro.now).getUTCMonth()),
  });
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

  return (
    <Card
      size="sm"
      className="flex flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.card_global_macro")}
        </span>
        {macro.eventSoon ? (
          <EventRiskBadge context={macro} />
        ) : (
          <Badge
            variant="outline"
            className={cn(BADGE_CLASS, badgeClass(BADGE.neutral))}
          >
            {t("dialog.macro_not_signal")}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 @lg:grid-cols-2">
        <div className="min-w-0 rounded-lg border border-border bg-muted/50 px-3 py-2.5">
          <div className="mb-2 text-[11px] font-medium text-muted-foreground">
            {t("intelligence.macro_agenda_sub")}
          </div>
          {eventsLoading ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-7 w-full rounded-md" />
              <Skeleton className="h-7 w-full rounded-md" />
            </div>
          ) : upcomingEvents.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("intelligence.card_macro_agenda_empty")}
            </p>
          ) : (
            <div className="divide-y divide-border/50">
              {upcomingEvents.map((event) => {
                const label = shortAgendaTitle(event, t);
                return (
                  <Tooltip key={event.id}>
                    <TooltipTrigger asChild>
                      <div
                        tabIndex={0}
                        className="flex cursor-help items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate font-semibold text-foreground">
                              {label}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "shrink-0 rounded-md px-1.5 py-0 text-[9px] font-bold uppercase",
                                badgeClass(BADGE.neutral),
                              )}
                            >
                              {event.country}
                            </Badge>
                          </div>
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            {event.timestamp != null
                              ? eventDate(event.timestamp, locale)
                              : event.date}
                          </div>
                        </div>
                        {event.timestamp != null && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "shrink-0 rounded-md text-[10px] font-semibold tabular-nums",
                              badgeClass(BADGE.warning),
                            )}
                          >
                            {untilLabel(event.timestamp - macro.now, t)}
                          </Badge>
                        )}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
                      {t("dialog.macro_event_note", {
                        title: event.title,
                        date:
                          event.timestamp != null
                            ? eventDate(event.timestamp, locale)
                            : event.date,
                      })}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-2">
          <Tile
            label={t("intelligence.metric_us10y")}
            value={us10y ? `${us10y.price.toFixed(2)}%` : "-"}
            loading={us10yLoading}
            trailing={
              us10y ? (
                <PercentageChange
                  value={us10y.changePercent}
                  className="text-[11px] font-semibold"
                />
              ) : undefined
            }
          />
          <Tile
            label={t("intelligence.metric_vix")}
            value={vix ? vix.price.toFixed(1) : "-"}
            sub={
              vix
                ? t(
                    vix.price >= 20
                      ? "intelligence.vix_elevated"
                      : "intelligence.vix_calm",
                  )
                : undefined
            }
            valueClass={
              vix
                ? vix.price >= 20
                  ? PALETTE.negative.text
                  : PALETTE.positive.text
                : undefined
            }
            loading={vixLoading}
            trailing={
              vix ? (
                <PercentageChange
                  value={vix.changePercent}
                  className="text-[11px] font-semibold"
                />
              ) : undefined
            }
          />
          <Tile
            label={seasonalityLabel}
            value={seasonality ? `${seasonality.up}/${seasonality.years}` : "-"}
            sub={seasonality ? median : undefined}
            hint={seasonalityHint}
          />
        </div>
      </div>

      <CardSourceFooter>{t("intelligence.source_global_macro")}</CardSourceFooter>
    </Card>
  );
}

/** Major crypto perpetual leaders (BTC, ETH, SOL) via Hyperliquid OI & 8H funding. */
export function CryptoMajorPerpsCard({
  items,
  activeSymbol,
  isLoading,
}: {
  items: readonly CryptoDerivativeMetric[] | undefined;
  activeSymbol?: string;
  isLoading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const fundingSuffix = locale.startsWith("id") ? "8J" : "8H";
  const topPerps = TOP_PERP_COINS.map((coin) =>
    items?.find((item) => item.coin === coin),
  ).filter((item): item is CryptoDerivativeMetric => Boolean(item));
  const cleanActive = activeSymbol?.toUpperCase().replace(/-USD$/, "");

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.perp_leaders_title")}
        </span>
        <Badge
          variant="outline"
          className={cn(BADGE_CLASS, badgeClass(BADGE.neutral))}
        >
          BTC · ETH · SOL
        </Badge>
      </div>

      {isLoading ? (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-4/5 rounded-md" />
        </div>
      ) : topPerps.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("intelligence.unavailable")}
        </p>
      ) : (
        <div className="space-y-1">
          {topPerps.map((item) => {
            const isActive = cleanActive === item.coin;
            return (
              <div
                key={item.coin}
                className={cn(
                  "flex items-center justify-between gap-3 text-xs",
                  isActive
                    ? "rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2"
                    : "border-b border-border/40 py-2 last:border-b-0 last:pb-0",
                )}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-foreground">{item.coin}</div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    {t("intelligence.perp_oi_sub", {
                      oi: compactUsd(item.openInterestUsd, locale),
                      premium: `${item.markPremiumPct >= 0 ? "+" : ""}${item.markPremiumPct.toFixed(2)}%`,
                    })}
                  </div>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-bold tabular-nums",
                    fundingTone(item.fundingRate8hPct),
                  )}
                >
                  {item.fundingRate8hPct >= 0 ? "+" : ""}
                  {item.fundingRate8hPct.toFixed(3)}% / {fundingSuffix}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <CardSourceFooter>
        {t("intelligence.source_hyperliquid_dated")}
      </CardSourceFooter>
    </Card>
  );
}

/** Crypto spot liquidity: BTC Spot ETF 1D/5D net flows (TFTC CC BY 4.0) + Stablecoin supply (DeFiLlama). */
export function CryptoSpotLiquidityCard({
  btcEtf,
  etfLoading,
  sentiment,
  sentimentLoading,
}: {
  btcEtf: ReturnType<typeof summarizeEtfFlows>;
  etfLoading: boolean;
  sentiment: CryptoSentimentPayload | undefined;
  sentimentLoading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const stablecoins = sentiment?.stablecoins ?? null;

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.card_crypto_spot")}
        </span>
        {btcEtf && (
          <Badge
            variant="outline"
            className={cn(
              BADGE_CLASS,
              badgeClass(
                btcEtf.day5Usd > 0
                  ? BADGE.positive
                  : btcEtf.day5Usd < 0
                    ? BADGE.negative
                    : BADGE.neutral,
              ),
            )}
          >
            {compactUsd(btcEtf.day5Usd, locale, true)}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Tile
          label={t("intelligence.metric_etf_1d")}
          value={btcEtf ? compactUsd(btcEtf.day1Usd, locale, true) : "-"}
          valueClass={valueTone(btcEtf?.day1Usd)}
          loading={etfLoading}
        />
        <Tile
          label={t("intelligence.metric_etf_5d")}
          value={btcEtf ? compactUsd(btcEtf.day5Usd, locale, true) : "-"}
          valueClass={valueTone(btcEtf?.day5Usd)}
          hint={
            btcEtf
              ? t("dialog.macro_etf_note", {
                  asset: "BTC",
                  flow: compactUsd(btcEtf.day5Usd, locale, true),
                  date: dayDate(btcEtf.date, locale),
                })
              : undefined
          }
          loading={etfLoading}
        />
        <Tile
          label={t("intelligence.metric_stablecoin_total")}
          value={stablecoins ? compactUsd(stablecoins.totalUsd, locale) : "-"}
          loading={sentimentLoading}
        />
        <Tile
          label={t("intelligence.metric_stablecoin_7d")}
          value={
            stablecoins
              ? `${stablecoins.change7dPct >= 0 ? "+" : ""}${stablecoins.change7dPct.toFixed(2)}%`
              : "-"
          }
          valueClass={valueTone(stablecoins?.change7dPct)}
          loading={sentimentLoading}
        />
      </div>

      <CardSourceFooter>
        <span>{t("intelligence.source_prefix")}</span>
        <a
          href="https://www.tftc.io/bitcoin-etf-flows"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4 hover:text-foreground"
        >
          TFTC (CC BY 4.0)
        </a>
        <span>{t("intelligence.source_defillama_part")}</span>
      </CardSourceFooter>
    </Card>
  );
}

/** Crypto Fear & Greed, BTC Dominance, and Days Since Halving. */
export function CryptoSentimentCycleCard({
  sentiment,
  sentimentLoading,
  dominance,
  nowMs,
}: {
  sentiment: CryptoSentimentPayload | undefined;
  sentimentLoading: boolean;
  dominance: Dominance | undefined;
  nowMs: number;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const fng = sentiment?.fearAndGreed ?? null;
  const lastHalving = BTC_HALVING_DATES.at(-1)!;
  const halvingDays = Math.floor(
    (nowMs - Date.parse(`${lastHalving}T00:00:00Z`)) / 86_400_000,
  );

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.card_crypto_sentiment")}
        </span>
        {fng && (
          <Badge
            variant="outline"
            className={cn(
              BADGE_CLASS,
              badgeClass(
                fng.value >= 60
                  ? BADGE.positive
                  : fng.value <= 40
                    ? BADGE.negative
                    : BADGE.warning,
              ),
            )}
          >
            {fng.classification}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-3">
        <Tile
          label={t("intelligence.metric_fng")}
          value={fng ? `${fng.value}/100` : "-"}
          sub={fng?.classification}
          valueClass={fng ? fngTone(fng.value) : undefined}
          loading={sentimentLoading}
        />
        <Tile
          label={t("intelligence.metric_btcd")}
          value={dominance ? `${dominance.btc.toFixed(1)}%` : "-"}
          sub={
            dominance &&
            typeof dominance.btcDominanceChangePercent24h === "number" &&
            Number.isFinite(dominance.btcDominanceChangePercent24h)
              ? `${dominance.btcDominanceChangePercent24h >= 0 ? "+" : ""}${dominance.btcDominanceChangePercent24h.toFixed(2)}%`
              : undefined
          }
        />
        <Tile
          label={t("intelligence.metric_halving_days")}
          value={t("intelligence.days_label", { days: halvingDays })}
          sub={dayDate(lastHalving, locale, true)}
          hint={t("dialog.macro_halving_note", {
            days: halvingDays,
            date: dayDate(lastHalving, locale, true),
          })}
        />
      </div>

      <CardSourceFooter>
        {t("intelligence.source_crypto_cycle_full")}
      </CardSourceFooter>
    </Card>
  );
}

/** Unified IDX BEI execution rules + per-asset shortable badge & 20D turnover. */
export function IdxExecutionRulesCard({
  symbol,
  avgDailyValue20d,
}: {
  symbol: string;
  avgDailyValue20d: number | null;
}) {
  const { t, i18n } = useTranslation();
  const shortable = isBeiShortable(symbol);
  const turnoverText =
    avgDailyValue20d != null
      ? new Intl.NumberFormat(i18n.language, {
          style: "currency",
          currency: "IDR",
          currencyDisplay: "narrowSymbol",
          notation: "compact",
          maximumFractionDigits: 1,
        }).format(avgDailyValue20d)
      : "-";

  return (
    <Card
      size="sm"
      className="flex flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.bei_exec_title")}
        </span>
        <Badge
          variant="outline"
          className={cn(
            BADGE_CLASS,
            shortable ? badgeClass(BADGE.positive) : badgeClass(BADGE.neutral),
          )}
        >
          {t(shortable ? "dialog.acc_bei_shortable" : "dialog.acc_bei_long_only")}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-3">
        <Tile label={t("dialog.acc_turnover_20d")} value={turnoverText} />
        <Tile
          label={t("intelligence.bei_cost_title")}
          value={t("intelligence.bei_cost_value")}
          sub={t("intelligence.bei_cost_sub")}
        />
        <Tile
          label={t("intelligence.bei_flow_title")}
          value={t("intelligence.bei_flow_value")}
          sub={t("intelligence.bei_flow_sub")}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">
        <span className="text-[11px] font-medium text-muted-foreground">
          {t("intelligence.bei_short_list_title")} ({t("intelligence.bei_short_list_sub")})
        </span>
        <span className="font-mono text-[11px] font-semibold text-foreground">
          {[...BEI_SHORTABLE_SYMBOLS].map((s) => s.replace(".JK", "")).join(", ")}
        </span>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        {t(shortable ? "dialog.acc_bei_shortable_note" : "dialog.acc_bei_long_only_note")}
      </p>

      <CardSourceFooter>
        {t("intelligence.source_id_rules_full")}
      </CardSourceFooter>
    </Card>
  );
}

/** IDX foreign appetite proxy (EIDO NYSE ETF, LQ45, IHSG). */
export function IdxForeignFlowCard({
  eido,
  lq45,
  ihsg,
  isLoading,
}: {
  eido?: UnifiedAsset;
  lq45?: UnifiedAsset;
  ihsg?: UnifiedAsset;
  isLoading: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.card_id_foreign")}
        </span>
      </div>

      {isLoading && !eido && !lq45 && !ihsg ? (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-4/5 rounded-md" />
        </div>
      ) : (
        <div className="divide-y divide-border/40">
          <div className="flex items-center justify-between gap-3 py-2 first:pt-0 text-xs">
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  tabIndex={0}
                  className="min-w-0 cursor-help rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="truncate font-semibold text-foreground">
                    {t("intelligence.metric_eido")}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground tabular-nums">
                    {eido ? `$${eido.price.toFixed(2)}` : "-"}
                  </div>
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64 leading-relaxed">
                {t("intelligence.metric_eido_hint")}
              </TooltipContent>
            </Tooltip>
            {eido ? (
              <PercentageChange
                value={eido.changePercent}
                className="shrink-0 text-xs font-bold"
              />
            ) : (
              <span className="text-muted-foreground">-</span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="truncate font-semibold text-foreground">
                {t("intelligence.metric_lq45")}
              </div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                {lq45
                  ? lq45.price.toLocaleString("id-ID", { maximumFractionDigits: 1 })
                  : "-"}
              </div>
            </div>
            {lq45 ? (
              <PercentageChange
                value={lq45.changePercent}
                className="shrink-0 text-xs font-bold"
              />
            ) : (
              <span className="text-muted-foreground">-</span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 py-2 last:pb-0 text-xs">
            <div className="min-w-0">
              <div className="truncate font-semibold text-foreground">
                {t("intelligence.metric_ihsg")}
              </div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                {ihsg
                  ? ihsg.price.toLocaleString("id-ID", { maximumFractionDigits: 1 })
                  : "-"}
              </div>
            </div>
            {ihsg ? (
              <PercentageChange
                value={ihsg.changePercent}
                className="shrink-0 text-xs font-bold"
              />
            ) : (
              <span className="text-muted-foreground">-</span>
            )}
          </div>
        </div>
      )}

      <CardSourceFooter>
        {t("intelligence.source_id_foreign_full")}
      </CardSourceFooter>
    </Card>
  );
}

/** IDX macro pressure: USD/IDR 1W (IDR strengthening/weakening semantics), 30D IHSG volatility, and MSCI review. */
export function IdxMacroPressureCard({
  idxContext,
  marketContexts,
  nowMs,
}: {
  idxContext: IdxContext | null;
  marketContexts: MarketContextByAssetClass;
  nowMs: number;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const todayIso = calendarDate(nowMs);
  const nextMsci =
    MSCI_INDEX_REVIEWS.find((review) => review.effective >= todayIso) ?? null;
  const usdIdr1w = idxContext?.usdIdr1wChangePercent;
  const ihsgVol = marketContexts["id-stock"]?.value;

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.card_id_pressure")}
        </span>
        {idxContext && (
          <Badge
            variant="outline"
            className={cn(
              BADGE_CLASS,
              badgeClass(
                idxContext.riskState === "risk_on"
                  ? BADGE.positive
                  : idxContext.riskState === "risk_off"
                    ? BADGE.negative
                    : BADGE.neutral,
              ),
            )}
          >
            {t(
              idxContext.riskState === "risk_on"
                ? "dialog.idx_risk_on"
                : idxContext.riskState === "risk_off"
                  ? "dialog.idx_risk_off"
                  : "dialog.idx_risk_neutral",
            )}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-3">
        <Tile
          label={t("intelligence.metric_usdidr_1w")}
          value={
            typeof usdIdr1w === "number"
              ? `${usdIdr1w >= 0 ? "+" : ""}${usdIdr1w.toFixed(2)}%`
              : "-"
          }
          sub={
            typeof usdIdr1w === "number"
              ? t(
                  usdIdr1w > 0
                    ? "intelligence.rupiah_weakening"
                    : usdIdr1w < 0
                      ? "intelligence.rupiah_strengthening"
                      : "intelligence.rupiah_flat",
                )
              : undefined
          }
          valueClass={
            typeof usdIdr1w === "number"
              ? usdIdr1w > 0
                ? PALETTE.negative.text
                : usdIdr1w < 0
                  ? PALETTE.positive.text
                  : "text-foreground"
              : undefined
          }
        />
        <Tile
          label={t("intelligence.metric_ihsg_vol")}
          value={typeof ihsgVol === "number" ? `${ihsgVol.toFixed(1)}%` : "-"}
        />
        <Tile
          label={t("intelligence.metric_msci_next")}
          value={nextMsci ? dayDate(nextMsci.announcement, locale) : "-"}
          hint={
            nextMsci
              ? t("dialog.macro_msci_note", {
                  announcement: dayDate(nextMsci.announcement, locale, true),
                  effective: dayDate(nextMsci.effective, locale, true),
                })
              : undefined
          }
        />
      </div>

      <CardSourceFooter>
        {t("intelligence.source_id_macro_full")}
      </CardSourceFooter>
    </Card>
  );
}

/** US equities macro drivers (DXY, S&P 500, Market Regime). */
export function UsMacroCard({
  dxy,
  spx,
  usContext,
  isLoading,
}: {
  dxy?: UnifiedAsset;
  spx?: UnifiedAsset;
  usContext: UsContext | null;
  isLoading: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t("intelligence.card_us_macro")}
        </span>
        {usContext && (
          <Badge
            variant="outline"
            className={cn(
              BADGE_CLASS,
              badgeClass(
                usContext.riskState === "risk_on"
                  ? BADGE.positive
                  : usContext.riskState === "risk_off"
                    ? BADGE.negative
                    : BADGE.neutral,
              ),
            )}
          >
            {t(
              usContext.riskState === "risk_on"
                ? "dialog.us_risk_on"
                : usContext.riskState === "risk_off"
                  ? "dialog.us_risk_off"
                  : "dialog.us_risk_neutral",
            )}
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 @sm:grid-cols-2">
        <Tile
          label={t("intelligence.metric_dxy")}
          value={dxy ? dxy.price.toFixed(2) : "-"}
          loading={isLoading && !dxy}
          trailing={
            dxy ? (
              <PercentageChange
                value={dxy.changePercent}
                className="text-[11px] font-semibold"
              />
            ) : undefined
          }
        />
        <Tile
          label={t("intelligence.metric_spx")}
          value={
            spx ? spx.price.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "-"
          }
          loading={isLoading && !spx}
          trailing={
            spx ? (
              <PercentageChange
                value={spx.changePercent}
                className="text-[11px] font-semibold"
              />
            ) : undefined
          }
        />
      </div>

      <CardSourceFooter>
        {t("intelligence.source_us_macro_full")}
      </CardSourceFooter>
    </Card>
  );
}

/** Commodity or Forex sector-wide CFTC COT comparison list + optional DXY badge. */
export function CotOverviewCard({
  group,
  rows,
  activeSymbol,
  dxy,
  isLoading,
}: {
  group: "managed_money" | "leveraged_funds";
  rows: readonly CotPositionMetric[];
  activeSymbol?: string;
  dxy?: UnifiedAsset;
  isLoading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const titleKey =
    group === "managed_money"
      ? "intelligence.card_cot_commodities"
      : "intelligence.card_cot_forex";
  const latestDate = rows[0]?.reportDate
    ? dayDate(rows[0].reportDate, locale, true)
    : t("intelligence.unavailable");

  return (
    <Card
      size="sm"
      className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t(titleKey)}
        </span>
        {dxy && (
          <Badge
            variant="outline"
            className={cn(BADGE_CLASS, badgeClass(BADGE.neutral))}
          >
            {t("intelligence.dxy_pill", { value: dxy.price.toFixed(2) })}
          </Badge>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-4/5 rounded-md" />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("intelligence.unavailable")}
        </p>
      ) : (
        <div className="space-y-1">
          {rows.map((row) => {
            const isActive =
              activeSymbol?.toUpperCase() === row.symbol.toUpperCase();
            return (
              <div
                key={row.symbol}
                className={cn(
                  "flex items-center justify-between gap-3 text-xs",
                  isActive
                    ? "rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-2"
                    : "border-b border-border/40 py-2 last:border-b-0 last:pb-0",
                )}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">
                    {t(COT_LABEL_KEYS[row.symbol] ?? row.symbol)}
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    {t("intelligence.cot_index_short", {
                      index: row.cotIndex52w,
                    })}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <div className={cn("font-bold", valueTone(row.netPosition))}>
                    {compactContracts(row.netPosition, locale)}
                  </div>
                  <div className={cn("text-[11px]", valueTone(row.weeklyChange))}>
                    {compactContracts(row.weeklyChange, locale)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CardSourceFooter>
        {t("intelligence.source_cftc_overview", { date: latestDate })}
      </CardSourceFooter>
    </Card>
  );
}
