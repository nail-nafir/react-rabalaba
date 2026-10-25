import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchHyperliquidContexts,
  yahooToHyperliquidCoin,
} from "@/services/api/hyperliquid";
import { derivePositioning } from "@/core/engine/smart-money";
import type { SmartMoney, UnifiedAsset } from "@/types/asset";

export type SmartMoneyMap = Record<string, SmartMoney>;

export interface SmartMoneyResult {
  /** Positioning keyed by Yahoo symbol (only symbols that returned data). */
  data: SmartMoneyMap;
  /** The derivatives snapshot is still loading. */
  isPending: boolean;
  /**
   * True when ≥1 crypto asset was asked for but none came back (feed down or
   * no listed perp). The UI shows an explicit "data unavailable" alert instead
   * of silently hiding the smart-money panel.
   */
  isUnavailable: boolean;
}

/**
 * Crypto derivatives positioning ("smart money") keyed by Yahoo symbol. One
 * Hyperliquid call returns every perp, so the snapshot is cached once and
 * positioning (which needs live price direction) is derived per asset from its
 * current changePercent. Callers must pass a memoized `assets` array so the
 * returned object keeps its reference between renders.
 */
export function useSmartMoney(assets: UnifiedAsset[]): SmartMoneyResult {
  const hasCrypto = assets.some(
    (a) => a.assetType === "crypto" && yahooToHyperliquidCoin(a.symbol) !== null,
  );
  const { data: contexts, isPending } = useQuery({
    queryKey: ["smart-money", "hyperliquid"],
    queryFn: fetchHyperliquidContexts,
    enabled: hasCrypto,
    staleTime: 1_800_000, // 30 minutes: enrichment, not a live ticker
    retry: 0,
    refetchInterval: 1_800_000,
    refetchOnReconnect: false,
  });

  return useMemo(() => {
    const data: SmartMoneyMap = {};
    for (const asset of assets) {
      const coin =
        asset.assetType === "crypto" ? yahooToHyperliquidCoin(asset.symbol) : null;
      const ctx = coin ? contexts?.[coin] : undefined;
      if (ctx) {
        data[asset.symbol] = derivePositioning({
          ...ctx,
          priceChangePercent: asset.changePercent,
        });
      }
    }
    const pending = hasCrypto && isPending;
    return {
      data,
      isPending: pending,
      isUnavailable: hasCrypto && !pending && Object.keys(data).length === 0,
    };
  }, [assets, contexts, hasCrypto, isPending]);
}
