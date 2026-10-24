import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useEconomicCalendar } from "./use-calendar-data";
import { fetchYahooChartPeriod } from "@/services/api/yahoo-finance";
import { fetchEtfFlows } from "@/services/api/etf-flows";
import { normalizeYahooCandles } from "@/core/market/candles";
import { deriveSeasonality } from "@/core/engine/seasonality";
import { calendarDate, nextCalendarCatalyst } from "@/features/economic-calendar/model/calendar";
import { summarizeEtfFlows } from "@/features/market/model/etf-flows";
import { getCurrencyCode } from "@/lib/country";
import { BTC_HALVING_DATES, MSCI_INDEX_REVIEWS } from "@/constants/macro";
import type { UnifiedAsset } from "@/types/asset";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Daily history since 2010 is enough years for month statistics. */
const SEASONALITY_FROM = Date.UTC(2010, 0, 1) / 1000;

/** Releases that move this asset: USD for everything, plus its own currencies. */
function eventCurrencies({ symbol, assetType }: Pick<UnifiedAsset, "symbol" | "assetType">): Set<string> {
  const currencies = new Set(["USD"]);
  if (assetType === "id-stock") currencies.add("IDR");
  if (assetType === "forex") {
    const pair = symbol.replace("=X", "");
    currencies.add(pair.slice(0, 3)).add(pair.slice(3, 6));
  }
  return currencies;
}

/**
 * Display-only macro and flow context for one asset: the next high-impact
 * release, month seasonality, crypto ETF flow, halving cycle day and the next
 * MSCI review. Nothing here feeds the engine.
 */
export function useMacroContext(asset?: Pick<UnifiedAsset, "symbol" | "assetType">) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Near a month end the next release sits in the following month, so both are read.
  const month = calendarDate(now).slice(0, 7);
  const nextMonth = calendarDate(Date.parse(`${month}-28T00:00:00+07:00`) + 7 * DAY_MS).slice(0, 7);
  const { data: thisMonthEvents } = useEconomicCalendar(month);
  const { data: nextMonthEvents } = useEconomicCalendar(nextMonth);

  const symbol = asset?.symbol;
  const assetType = asset?.assetType;
  const crypto = assetType === "crypto";
  const etfAsset = symbol === "ETH-USD" ? "eth" : "btc";

  const { data: seasonality } = useQuery({
    queryKey: ["seasonality", symbol],
    enabled: !!symbol,
    staleTime: DAY_MS,
    queryFn: async () => {
      const result = await fetchYahooChartPeriod(symbol!, SEASONALITY_FROM, Math.floor(Date.now() / 1000), "1d");
      // Yahoo silently coarsens long daily ranges; weekly bars would mislabel months.
      if (!result || result.meta.dataGranularity !== "1d") return null;
      const candles = normalizeYahooCandles(result.indicators?.quote?.[0], result.timestamp, { requireTimestamps: true });
      const today = new Date();
      return deriveSeasonality(candles, today.getUTCMonth(), today.getUTCFullYear());
    },
  });

  const { data: etfDays } = useQuery({
    queryKey: ["etf-flows", etfAsset],
    enabled: crypto,
    staleTime: HOUR_MS,
    retry: false,
    queryFn: () => fetchEtfFlows(etfAsset),
  });

  return useMemo(() => {
    const currencies = asset ? eventCurrencies(asset) : new Set<string>();
    const events = [...(thisMonthEvents?.events ?? []), ...(nextMonthEvents?.events ?? [])]
      .filter((event) => currencies.has(getCurrencyCode(event.country)));
    const nextEvent = nextCalendarCatalyst(events, now);
    const today = calendarDate(now);
    const lastHalving = BTC_HALVING_DATES.at(-1)!;
    const etf = etfDays ? summarizeEtfFlows(etfDays) : null;
    return {
      now,
      nextEvent: nextEvent && { title: nextEvent.title, timestamp: nextEvent.timestamp!, country: nextEvent.country },
      /** A high-impact release inside the next 24 hours. */
      eventSoon: !!nextEvent && nextEvent.timestamp! - now <= DAY_MS,
      seasonality: seasonality ?? null,
      etfFlow: crypto && etf ? { asset: etfAsset.toUpperCase(), ...etf } : null,
      halving: crypto ? { date: lastHalving, days: Math.floor((now - Date.parse(`${lastHalving}T00:00:00Z`)) / DAY_MS) } : null,
      msciReview: assetType === "id-stock" ? (MSCI_INDEX_REVIEWS.find((review) => review.effective >= today) ?? null) : null,
    };
  }, [asset, assetType, crypto, etfAsset, etfDays, nextMonthEvents, now, seasonality, thisMonthEvents]);
}

export type MacroContext = ReturnType<typeof useMacroContext>;
