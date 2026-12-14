import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { collectPaginatedRows } from "@/features/journal/model/paginated-rows";
import { supabase } from "@/services/supabase/client";
import { monthlyActivity } from "../model/monthly-activity";

type Opening = { id: string; opened_at: string };

/** Lifetime total, without downloading the full position history every minute. */
async function fetchActivity(monthStart: number) {
  const start = new Date(monthStart).toISOString();
  const [prior, openings] = await Promise.all([
    supabase
      .from("journal_trades")
      .select("id", { count: "exact", head: true })
      .lt("opened_at", start),
    collectPaginatedRows<Opening>(async (from, to) => {
      const { data, error } = await supabase
        .from("journal_trades")
        .select("id, opened_at")
        .gte("opened_at", start)
        .order("opened_at")
        .order("id")
        .range(from, to);
      if (error) throw error;
      return (data ?? []) as Opening[];
    }),
  ]);
  if (prior.error) throw prior.error;
  if (prior.count == null) throw new Error("Missing prior journal count");
  return {
    total: prior.count + openings.length,
    series: monthlyActivity(openings, monthStart, prior.count),
  };
}

export function useJournalActivity(monthStart: number) {
  const { user } = useAuth();
  const { isAdmin, hasAccess } = usePremiumAccess();
  const enabled = !!user && isAdmin && hasAccess;
  const query = useQuery({
    queryKey: ["journal-trades", user?.id, "activity", monthStart],
    queryFn: () => fetchActivity(monthStart),
    enabled,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
  return {
    enabled,
    data: enabled ? query.data : undefined,
    isLoading: enabled && query.isLoading,
    isError: enabled && query.isError,
    refetch: query.refetch,
  };
}
