import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchCotPositions,
  fetchCryptoDerivatives,
  fetchCryptoSentiment,
} from "@/services/api/market-intelligence";
import { fetchEtfFlows } from "@/services/api/etf-flows";
import { summarizeEtfFlows } from "@/features/market/model/etf-flows";
import { useEconomicCalendar } from "@/services/queries/use-calendar-data";
import { calendarDate } from "@/features/economic-calendar/model/calendar";
import type { CalendarEvent } from "@/types/calendar";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function useCryptoDerivatives(enabled = true) {
  return useQuery({
    queryKey: ["market-intelligence", "crypto-derivatives"],
    enabled,
    queryFn: fetchCryptoDerivatives,
    staleTime: 5 * MINUTE_MS,
    gcTime: 30 * MINUTE_MS,
    refetchInterval: 5 * MINUTE_MS,
    retry: false,
  });
}

export function useCryptoSentiment(enabled = true) {
  return useQuery({
    queryKey: ["market-intelligence", "crypto-sentiment"],
    enabled,
    queryFn: fetchCryptoSentiment,
    staleTime: HOUR_MS,
    gcTime: 4 * HOUR_MS,
    refetchInterval: HOUR_MS,
    retry: false,
  });
}

export function useCotPositions(enabled = true) {
  return useQuery({
    queryKey: ["market-intelligence", "cftc-cot"],
    enabled,
    queryFn: fetchCotPositions,
    staleTime: 12 * HOUR_MS,
    gcTime: DAY_MS,
    refetchInterval: 12 * HOUR_MS,
    retry: false,
  });
}

export function useBtcEtfSummary(enabled = true) {
  const query = useQuery({
    queryKey: ["etf-flows"],
    enabled,
    queryFn: fetchEtfFlows,
    staleTime: HOUR_MS,
    retry: false,
  });

  const summary = useMemo(
    () => (query.data ? summarizeEtfFlows(query.data) : null),
    [query.data],
  );

  return { ...query, summary };
}

/** Next upcoming high-impact economic releases across the current and following month. */
export function useUpcomingHighImpactEvents(
  nowMs: number,
  options: { limit?: number; countries?: ReadonlySet<string> } = {},
) {
  const { limit = 3, countries } = options;
  const month = calendarDate(nowMs).slice(0, 7);
  const nextMonth = calendarDate(
    Date.parse(`${month}-28T00:00:00+07:00`) + 7 * DAY_MS,
  ).slice(0, 7);
  const thisMonthQuery = useEconomicCalendar(month);
  const nextMonthQuery = useEconomicCalendar(nextMonth);

  const events = useMemo(() => {
    const merged: CalendarEvent[] = [
      ...(thisMonthQuery.data?.events ?? []),
      ...(nextMonthQuery.data?.events ?? []),
    ];
    const seen = new Set<string>();
    return merged
      .filter((event) => {
        if (event.impact !== "high") return false;
        if (typeof event.timestamp !== "number" || event.timestamp < nowMs) {
          return false;
        }
        if (countries && !countries.has(event.country)) return false;
        if (seen.has(event.id)) return false;
        seen.add(event.id);
        return true;
      })
      .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
      .slice(0, limit);
  }, [countries, limit, nextMonthQuery.data, nowMs, thisMonthQuery.data]);

  return {
    events,
    isLoading: thisMonthQuery.isLoading && nextMonthQuery.isLoading,
  };
}
