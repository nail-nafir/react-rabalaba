import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { supabase } from "@/services/supabase/client";
import type {
  FeaturedTestimonialRow,
  PublicTestimonialSummaryRow,
  TestimonialSubmissionRow,
} from "@/services/supabase/database.types";
import type { TestimonialFormValues } from "@/features/testimonials/schemas/testimonial-schema";

const FEATURED_TESTIMONIALS_KEY = ["featured-testimonials"] as const;
const TESTIMONIAL_SUMMARY_KEY = ["public-testimonial-summary"] as const;
const EMPTY_FEATURED: FeaturedTestimonialRow[] = [];

export type RatingBucket = 1 | 2 | 3 | 4 | 5;

export interface TestimonialRatingSummary {
  totalCount: number;
  averageRating: number;
  distribution: Record<RatingBucket, number>;
  verifiedCount: number;
  positivePercent: number;
  source: "all" | "featured";
}

function toSafeCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function normalizeTestimonialSummaryRow(
  row: PublicTestimonialSummaryRow | null | undefined,
): TestimonialRatingSummary {
  const distribution: Record<RatingBucket, number> = {
    5: toSafeCount(row?.rating_5_count),
    4: toSafeCount(row?.rating_4_count),
    3: toSafeCount(row?.rating_3_count),
    2: toSafeCount(row?.rating_2_count),
    1: toSafeCount(row?.rating_1_count),
  };
  const totalCount = toSafeCount(row?.total_count);
  const rawAvg = Number(row?.average_rating ?? 0);
  const averageRating =
    totalCount > 0 && Number.isFinite(rawAvg)
      ? Math.max(1, Math.min(5, Math.round(rawAvg * 100) / 100))
      : 0;
  const positiveCount = distribution[5] + distribution[4];
  const positivePercent =
    totalCount > 0 ? Math.round((positiveCount / totalCount) * 100) : 0;

  return {
    totalCount,
    averageRating,
    distribution,
    verifiedCount: toSafeCount(row?.verified_count),
    positivePercent,
    source: "all",
  };
}

export function summarizeFeaturedTestimonials(
  rows: readonly FeaturedTestimonialRow[],
): TestimonialRatingSummary {
  const distribution: Record<RatingBucket, number> = {
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  };
  let sum = 0;
  let verifiedCount = 0;

  for (const row of rows) {
    const bucket = Math.max(
      1,
      Math.min(5, Math.round(row.rating)),
    ) as RatingBucket;
    distribution[bucket] += 1;
    sum += bucket;
    if (row.verified_purchase) verifiedCount += 1;
  }

  const totalCount = rows.length;
  const averageRating =
    totalCount > 0 ? Math.round((sum / totalCount) * 100) / 100 : 0;
  const positivePercent =
    totalCount > 0
      ? Math.round(((distribution[5] + distribution[4]) / totalCount) * 100)
      : 0;

  return {
    totalCount,
    averageRating,
    distribution,
    verifiedCount,
    positivePercent,
    source: "featured",
  };
}

function myTestimonialKey(userId: string | null) {
  return ["my-testimonial", userId] as const;
}

export function useFeaturedTestimonials() {
  const query = useQuery({
    queryKey: FEATURED_TESTIMONIALS_KEY,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("featured_testimonials")
        .select("*")
        .order("slot", { ascending: true })
        .limit(6);

      if (error) throw error;
      return data as FeaturedTestimonialRow[];
    },
  });

  return {
    testimonials: query.data ?? EMPTY_FEATURED,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useTestimonialSummary(
  fallbackFeatured: readonly FeaturedTestimonialRow[],
) {
  const query = useQuery({
    queryKey: TESTIMONIAL_SUMMARY_KEY,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(
        "get_public_testimonial_summary",
      );
      if (error) throw error;
      const rows = Array.isArray(data)
        ? (data as PublicTestimonialSummaryRow[])
        : data
          ? [data as PublicTestimonialSummaryRow]
          : [];
      return normalizeTestimonialSummaryRow(rows[0]);
    },
  });

  const summary = useMemo<TestimonialRatingSummary>(() => {
    if (query.data) return query.data;
    return summarizeFeaturedTestimonials(fallbackFeatured);
  }, [query.data, fallbackFeatured]);

  return {
    summary,
    isLoading: query.isLoading && fallbackFeatured.length === 0,
    refetch: query.refetch,
  };
}

export function useMyTestimonial(enabled = true) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const queryKey = myTestimonialKey(userId);

  const query = useQuery({
    queryKey,
    enabled: !!userId && enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("testimonial_submissions")
        .select("*")
        .eq("user_id", userId!)
        .maybeSingle();

      if (error) throw error;
      return data as TestimonialSubmissionRow | null;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (
      values: TestimonialFormValues,
    ): Promise<TestimonialSubmissionRow> => {
      if (!userId) throw new Error("Authentication required");

      const payload = {
        body: values.body,
        rating: values.rating,
      };

      if (query.data) {
        const { data, error } = await supabase
          .from("testimonial_submissions")
          .update(payload as never)
          .eq("id", query.data.id)
          .eq("user_id", userId)
          .select("*")
          .single();

        if (error) throw error;
        return data as TestimonialSubmissionRow;
      }

      const insertResult = await supabase
        .from("testimonial_submissions")
        .insert({ ...payload, user_id: userId } as never)
        .select("*")
        .single();

      if (!insertResult.error) {
        return insertResult.data as TestimonialSubmissionRow;
      }

      // Another tab may have created the user's single row after this query.
      // Resolve that harmless race as an edit instead of surfacing a duplicate.
      if (insertResult.error.code === "23505") {
        const { data, error } = await supabase
          .from("testimonial_submissions")
          .update(payload as never)
          .eq("user_id", userId)
          .select("*")
          .single();

        if (error) throw error;
        return data as TestimonialSubmissionRow;
      }

      throw insertResult.error;
    },
    onSuccess: async (row) => {
      queryClient.setQueryData(queryKey, row);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: FEATURED_TESTIMONIALS_KEY }),
        queryClient.invalidateQueries({ queryKey: TESTIMONIAL_SUMMARY_KEY }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!userId || !query.data) throw new Error("Testimonial not found");

      const { error } = await supabase
        .from("testimonial_submissions")
        .delete()
        .eq("id", query.data.id)
        .eq("user_id", userId);

      if (error) throw error;
    },
    onSuccess: async () => {
      queryClient.setQueryData(queryKey, null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: FEATURED_TESTIMONIALS_KEY }),
        queryClient.invalidateQueries({ queryKey: TESTIMONIAL_SUMMARY_KEY }),
      ]);
    },
  });

  return {
    submission: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    saveTestimonial: saveMutation.mutateAsync,
    isSaving: saveMutation.isPending,
    deleteTestimonial: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
  };
}
