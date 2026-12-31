/**
 * Admin-only invitation management — list every invite (with redemption count),
 * mint new ones (server-generated code), and revoke/un-revoke. All via the
 * SECURITY DEFINER + is_admin()-gated RPCs in 20260625000003_invitations.sql.
 * Same react-query shape as [[use-console-users]]; disabled unless isAdmin.
 */
import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/services/supabase/client";
import type { InvitationRow } from "@/services/supabase/database.types";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { useAuth } from "@/features/auth/hooks/use-auth";

const EMPTY: InvitationRow[] = [];

export function useConsoleInvitations() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryKey = useMemo(() => ["console-invitations", userId], [userId]);
  const { isAdmin } = usePremiumAccess();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    enabled: isAdmin,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_list_invitations" as never);
      if (error) throw error;
      return data as InvitationRow[];
    },
  });

  const createInvitation = useCallback(
    async (
      kind: "full" | "trial",
      trialDays: number | null,
      maxRedemptions: number | null,
      recipientLabel: string | null,
      expiresAt: string | null,
    ): Promise<string | null> => {
      const { data, error } = await supabase.rpc("admin_create_invitation", {
        p_kind: kind,
        p_trial_days: trialDays,
        p_max_redemptions: maxRedemptions,
        p_recipient_label: recipientLabel,
        p_expires_at: expiresAt,
      } as never);
      if (error) return null;
      await queryClient.invalidateQueries({ queryKey });
      return data as string;
    },
    [queryClient, queryKey],
  );

  const revokeInvitation = useCallback(
    async (code: string, revoked: boolean): Promise<boolean> => {
      const { error } = await supabase.rpc("admin_revoke_invitation", {
        p_code: code,
        p_revoked: revoked,
      } as never);
      if (error) return false;
      await queryClient.invalidateQueries({ queryKey });
      return true;
    },
    [queryClient, queryKey],
  );

  const deleteInvitation = useCallback(
    async (code: string): Promise<boolean> => {
      const { error } = await supabase.rpc("admin_delete_invitation", {
        p_code: code,
      } as never);
      if (error) return false;
      await queryClient.invalidateQueries({ queryKey });
      return true;
    },
    [queryClient, queryKey],
  );

  return {
    invitations: data ?? EMPTY,
    isLoading,
    isError,
    refetch,
    createInvitation,
    revokeInvitation,
    deleteInvitation,
  };
}
