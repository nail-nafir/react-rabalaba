/**
 * Admin-only user & access-code lists — fetches every registered user with
 * their entitlement + redeemed access-code via the admin_list_users() RPC, and
 * every access code with its redemption count via admin_list_access_codes().
 * Follows the same react-query pattern as [[use-journal-assets]].
 *
 * Both RPCs are SECURITY DEFINER + gated by is_admin(); each list is
 * queried only on the admin screens that consume it.
 */
import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/services/supabase/client";
import type {
  AdminUserRow,
  AccessCodeRow,
} from "@/services/supabase/database.types";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { useAuth } from "@/features/auth/hooks/use-auth";

const EMPTY_USERS: AdminUserRow[] = [];
const EMPTY_CODES: AccessCodeRow[] = [];

export type AddUserResult = "added" | "duplicate" | "invalid";

export function useConsoleUsers() {
  const { isAdmin } = usePremiumAccess();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const usersKey = useMemo(() => ["console-users", userId] as const, [userId]);
  const queryClient = useQueryClient();

  const addUser = useCallback(
    async (
      email: string,
      password: string,
      tier: "free" | "trial" | "premium" = "free",
      role: "user" | "admin" | "owner" = "user",
      trialExpiresAt: string | null = null,
      isBlocked: boolean = false,
    ): Promise<AddUserResult> => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || password.length < 12) return "invalid";

      const existing = queryClient.getQueryData<AdminUserRow[]>(usersKey) ?? [];
      if (existing.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return "duplicate";
      }

      const isOwner = role === "owner";
      const is_admin = role === "admin" || role === "owner";

      const { error } = await supabase.rpc("admin_create_user", {
        p_email: cleanEmail,
        p_password: password,
        p_tier: tier,
        p_is_admin: is_admin,
        p_is_owner: isOwner,
        p_trial_expires_at: trialExpiresAt,
        p_is_blocked: isBlocked,
      } as never);

      if (error) {
        if (
          error.code === "23505" ||
          error.message?.includes("already exists")
        ) {
          return "duplicate";
        }
        return "invalid";
      }

      await queryClient.invalidateQueries({ queryKey: usersKey });
      return "added";
    },
    [queryClient, usersKey],
  );

  const {
    data: usersData,
    isLoading: isLoadingUsers,
    isFetching: isFetchingUsers,
    isError: isErrorUsers,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: usersKey,
    enabled: isAdmin,
    staleTime: 60_000,
    queryFn: async () => {
      // Hand-written Database type doesn't resolve no-arg rpc() shapes; cast.
      const { data, error } = await supabase.rpc("admin_list_users" as never);
      if (error) throw error;
      return data as AdminUserRow[];
    },
  });

  const toggleBlockUser = useCallback(
    async (userId: string, blocked: boolean): Promise<boolean> => {
      const { error } = await supabase.rpc("admin_toggle_block_user", {
        p_user_id: userId,
        p_blocked: blocked,
      } as never);

      if (error) {
        return false;
      }

      await queryClient.invalidateQueries({ queryKey: usersKey });
      return true;
    },
    [queryClient, usersKey],
  );

  const deleteUser = useCallback(
    async (userId: string): Promise<boolean> => {
      const { error } = await supabase.rpc("admin_delete_user", {
        p_user_id: userId,
      } as never);

      if (error) {
        return false;
      }

      await queryClient.invalidateQueries({ queryKey: usersKey });
      return true;
    },
    [queryClient, usersKey],
  );

  const updateUser = useCallback(
    async (
      userId: string,
      tier: "free" | "trial" | "premium",
      role: "user" | "admin" | "owner",
      trialExpiresAt: string | null = null,
      isBlocked: boolean = false,
    ): Promise<boolean> => {
      const isOwner = role === "owner";
      const is_admin = role === "admin" || role === "owner";

      const { error } = await supabase.rpc("admin_update_user", {
        p_user_id: userId,
        p_tier: tier,
        p_is_admin: is_admin,
        p_is_owner: isOwner,
        p_trial_expires_at: trialExpiresAt,
        p_is_blocked: isBlocked,
      } as never);

      if (error) {
        return false;
      }

      await queryClient.invalidateQueries({ queryKey: usersKey });
      return true;
    },
    [queryClient, usersKey],
  );

  return {
    users: usersData ?? EMPTY_USERS,
    isLoadingUsers,
    isFetchingUsers,
    isErrorUsers,
    refetchUsers,
    addUser,
    toggleBlockUser,
    deleteUser,
    updateUser,
  };
}

export function useConsoleAccessCodes() {
  const { isAdmin } = usePremiumAccess();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const codesKey = useMemo(
    () => ["console-access-codes", userId] as const,
    [userId],
  );
  const queryClient = useQueryClient();

  const {
    data: codesData,
    isLoading: isLoadingCodes,
    isError: isErrorCodes,
    refetch: refetchCodes,
  } = useQuery({
    queryKey: codesKey,
    enabled: isAdmin,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "admin_list_access_codes" as never,
      );
      if (error) throw error;
      return data as AccessCodeRow[];
    },
  });

  const addAccessCode = useCallback(
    async (
      code: string,
      kind: "full" | "trial" = "full",
      maxRedemptions: number | null = null,
      trialDays: number | null = null,
      note: string | null = null,
    ): Promise<"added" | "duplicate" | "invalid"> => {
      const cleanCode = code.trim();
      if (!cleanCode) return "invalid";

      const { error } = await supabase.rpc("admin_create_access_code", {
        p_code: cleanCode,
        p_kind: kind,
        p_max_redemptions: maxRedemptions,
        p_trial_days: trialDays,
        p_note: note,
      } as never);

      if (error) {
        if (
          error.code === "23505" ||
          error.message?.includes("already exists")
        ) {
          return "duplicate";
        }
        return "invalid";
      }

      await queryClient.invalidateQueries({ queryKey: codesKey });
      return "added";
    },
    [queryClient, codesKey],
  );

  const deleteAccessCode = useCallback(
    async (code: string): Promise<boolean> => {
      const { error } = await supabase.rpc("admin_delete_access_code", {
        p_code: code,
      } as never);

      if (error) {
        return false;
      }

      await queryClient.invalidateQueries({ queryKey: codesKey });
      return true;
    },
    [queryClient, codesKey],
  );

  return {
    accessCodes: codesData ?? EMPTY_CODES,
    isLoadingCodes,
    isErrorCodes,
    refetchCodes,
    addAccessCode,
    deleteAccessCode,
  };
}
