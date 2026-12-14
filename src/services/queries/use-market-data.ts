import { useMemo } from "react";
import {
  useQueries,
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  fetchYahooChart,
  searchYahooAssets,
} from "@/services/api/yahoo-finance";
import { adaptYahooChart } from "@/services/adapters/yahoo-adapter";
import { DEFAULT_TIMEFRAME } from "@/constants/timeframes";
import type { UnifiedAsset } from "@/types/asset";

function combineMarketData(results: UseQueryResult<UnifiedAsset | null>[]) {
  return {
    data: results
      .map((r) => r.data)
      .filter((asset): asset is UnifiedAsset => !!asset),
    dataUpdatedAt: Math.max(0, ...results.map((r) => r.dataUpdatedAt)),
    isLoading: results.some((r) => r.isLoading),
    isFetching: results.some((r) => r.isFetching),
    isError: results.some((r) => r.isError),
    error: results.find((r) => r.error)?.error,
    refetch: () => Promise.all(results.map((r) => r.refetch())),
  };
}

export function marketDataQuery(symbol: string) {
  const { range, interval } = DEFAULT_TIMEFRAME;
  return {
    queryKey: ["asset-data", symbol, range, interval],
    queryFn: async (): Promise<UnifiedAsset | null> => {
      const result = await fetchYahooChart(symbol, range, interval);
      return adaptYahooChart(result);
    },
    staleTime: 1_800_000,
    refetchInterval: 1_800_000,
    retry: 3,
  };
}

/**
 * Fetch market data for a batch of symbols.
 * Uses useQueries to cache each symbol individually, enabling synchronization
 * between different components (e.g., Table and Detail Dialog) that might
 * request the same asset at different times.
 */
export function useMarketData(symbols: string[]) {
  return useQueries({
    queries: symbols.map(marketDataQuery),
    combine: combineMarketData,
  });
}

// Admin waits for the whole list, but prices never affect its filters or sort.
export function combineMarketStatus(results: UseQueryResult<UnifiedAsset | null>[]) {
  return {
    isLoading: results.some((r) => r.isLoading),
    isFetching: results.some((r) => r.isFetching),
  };
}

const statusProps: (keyof UseQueryResult)[] = ["isLoading", "isFetching"];

export function useMarketDataStatus(symbols: string[]) {
  const queries = useMemo(
    () => symbols.map((symbol) => ({
      ...marketDataQuery(symbol),
      notifyOnChangeProps: statusProps,
    })),
    [symbols],
  );
  return useQueries({ queries, combine: combineMarketStatus });
}

/** Visible cells follow the same cache without fetching again on pagination. */
export function useCachedMarketAsset(symbol: string) {
  return useQuery({ ...marketDataQuery(symbol), enabled: false }).data;
}

/** Hook for searching assets by keyword. */
export function useYahooSearch(query: string) {
  return useQuery({
    queryKey: ["yahoo-search", query],
    queryFn: () => searchYahooAssets(query),
    enabled: query.length >= 2,
    staleTime: 300_000,
  });
}
