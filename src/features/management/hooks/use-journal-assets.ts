/** Admin writes to journal_assets also change the premium terminal universe. */
import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/services/supabase/client";
import type {
  JournalAssetRow,
  JournalAssetInsert,
} from "@/services/supabase/database.types";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { marketDataQuery } from "@/services/queries/use-market-data";

const EMPTY: JournalAssetRow[] = [];
const clean = (symbol: string) => symbol.trim().toUpperCase();

/** "added" — new row written. "duplicate" — symbol already tracked. "invalid" —
 *  Yahoo returned no data (typo / delisted), OR it's a commodity/forex symbol
 *  (those are constant-driven, not part of the DB-managed universe). */
export type AddAssetResult = "added" | "duplicate" | "invalid" | "failed";

export function useJournalAssets() {
  const { user } = useAuth();
  const { isAdmin } = usePremiumAccess();
  const userId = user?.id ?? null;
  const queryKey = useMemo(() => ["journal-assets", userId] as const, [userId]);
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey,
    enabled: isAdmin,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("journal_assets")
        .select("*")
        .order("asset_type", { ascending: true })
        .order("symbol", { ascending: true });
      if (error) throw error;
      // Hand-written Database type doesn't resolve select() shapes; assert it.
      return data as JournalAssetRow[];
    },
  });

  const assets = data ?? EMPTY;

  const refreshUniverse = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["screener-universe", userId] }),
    [queryClient, userId],
  );

  const addAssets = async (symbols: string[]): Promise<AddAssetResult[]> => {
    const tracked = new Set(assets.map((asset) => clean(asset.symbol)));
    const writes = await Promise.allSettled(
      symbols.map(async (raw): Promise<AddAssetResult> => {
        const symbol = clean(raw);
        if (!userId || !symbol) return "invalid";
        if (tracked.has(symbol)) return "duplicate";
        tracked.add(symbol);

        // Validate against Yahoo once and reuse this price when the new row appears.
        const asset = await queryClient
          .query({ ...marketDataQuery(symbol), staleTime: 0, retry: false })
          .catch(() => null);
        if (!asset || asset.assetType === "commodity" || asset.assetType === "forex") {
          return "invalid";
        }
        const row: JournalAssetInsert = {
          symbol,
          name: asset.name,
          asset_type: asset.assetType,
          sort_order: null,
          created_by: userId,
        };
        const { error } = await supabase.from("journal_assets").insert(row as never);
        if (error?.code === "23505") return "duplicate";
        return error ? "failed" : "added";
      }),
    );
    const results = writes.map((write) =>
      write.status === "fulfilled" ? write.value : "failed",
    );
    if (results.includes("added") || results.includes("duplicate")) {
      await Promise.all([queryClient.invalidateQueries({ queryKey }), refreshUniverse()]);
    }
    return results;
  };

  const toggleActive = useCallback(
    async (symbol: string, active: boolean): Promise<boolean> => {
      if (!userId) return false;
      // Optimistic: flip locally so the toggle responds instantly.
      queryClient.setQueryData<JournalAssetRow[]>(queryKey, (prev) =>
        (prev ?? []).map((a) =>
          a.symbol === symbol ? { ...a, active, source: "admin" } : a,
        ),
      );
      // Adopt-on-toggle: any admin touch flips source to 'admin', taking the
      // row permanently out of auto-discovery's reach — otherwise discovery
      // would re-activate a deliberately paused auto asset the next morning.
      const { error } = await supabase
        .from("journal_assets")
        .update({ active, source: "admin" } as never)
        .eq("symbol", symbol);
      if (error) {
        await queryClient.invalidateQueries({ queryKey });
        return false;
      }
      await refreshUniverse();
      return true;
    },
    [userId, queryClient, queryKey, refreshUniverse],
  );

  const removeAsset = useCallback(
    async (symbol: string): Promise<boolean> => {
      if (!userId) return false;
      // Optimistic: drop locally first.
      queryClient.setQueryData<JournalAssetRow[]>(queryKey, (prev) =>
        (prev ?? []).filter((a) => a.symbol !== symbol),
      );
      const { error } = await supabase
        .from("journal_assets")
        .delete()
        .eq("symbol", symbol);
      if (error) {
        await queryClient.invalidateQueries({ queryKey });
        return false;
      }
      await refreshUniverse();
      return true;
    },
    [userId, queryClient, queryKey, refreshUniverse],
  );

  return {
    assets,
    isLoading,
    isFetching,
    isError,
    refetch,
    addAssets,
    toggleActive,
    removeAsset,
  };
}
