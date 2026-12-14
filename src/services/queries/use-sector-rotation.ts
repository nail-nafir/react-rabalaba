import { useQuery } from "@tanstack/react-query";
import { fetchYahooChart, type YahooChartResult } from "@/services/api/yahoo-finance";
import {
  closedCandlesForSignal,
  normalizeYahooCandles,
  type NormalizedYahooCandle,
} from "@/core/market/candles";
import {
  IDX_SECTOR_DEFINITIONS,
  US_SECTOR_DEFINITIONS,
  buildSectorRotation,
  uniqueSectorSymbols,
  type SectorRotationRow,
} from "@/features/market/model/sector-rotation";

const HALF_HOUR_MS = 30 * 60_000;
const CONCURRENCY = 5;

async function fetchChartSeries(
  symbols: readonly string[],
): Promise<Map<string, NormalizedYahooCandle[]>> {
  const results = new Map<string, NormalizedYahooCandle[]>();
  let cursor = 0;

  async function worker() {
    while (cursor < symbols.length) {
      const symbol = symbols[cursor++];
      try {
        const raw: YahooChartResult | null = await fetchYahooChart(
          symbol,
          "1y",
          "1d",
        );
        // Never coerce weekly coarsened bars into daily sector calculations.
        if (!raw || raw.meta.dataGranularity !== "1d") continue;
        const candles = normalizeYahooCandles(
          raw.indicators?.quote?.[0],
          raw.timestamp,
          { requireTimestamps: true },
        );
        const closed = closedCandlesForSignal(candles, {
          interval: "1d",
          regularSessionEnd: raw.meta.currentTradingPeriod?.regular?.end,
        });
        if (closed.length >= 2) {
          results.set(symbol, closed);
        }
      } catch {
        /* One failing constituent degrades only its own sector, not the board. */
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, symbols.length) }, () => worker()),
  );
  return results;
}

/**
 * Lazy multi-horizon (1M / 3M / 1Y) sector rotation feed for US SPDR ETFs or
 * IDX-IC equal-weight proxies. Only executes when the dialog Context accordion
 * is open for an equity asset.
 */
export function useSectorRotation(
  market: "us" | "id" | null,
  enabled: boolean,
) {
  return useQuery<SectorRotationRow[]>({
    queryKey: ["market-intelligence", "sector-rotation", market],
    enabled: Boolean(market && enabled),
    queryFn: async () => {
      const definitions =
        market === "us" ? US_SECTOR_DEFINITIONS : IDX_SECTOR_DEFINITIONS;
      const symbols = uniqueSectorSymbols(definitions);
      const series = await fetchChartSeries(symbols);
      return buildSectorRotation(definitions, series);
    },
    staleTime: HALF_HOUR_MS,
    gcTime: 4 * HALF_HOUR_MS,
    refetchInterval: HALF_HOUR_MS,
    retry: 1,
  });
}
