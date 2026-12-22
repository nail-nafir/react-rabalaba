import { z } from "zod";
import type {
  CotPositionMetric,
  CryptoDerivativeMetric,
  CryptoSentimentPayload,
} from "@/features/market/model/market-intelligence";

export const derivativeResponseSchema = z.object({
  checkedAt: z.number().int().positive(),
  items: z.array(
    z.object({
      coin: z.string().min(1),
      openInterestUsd: z.number(),
      fundingRate8hPct: z.number(),
      markPremiumPct: z.number(),
      volume24hUsd: z.number(),
    }),
  ),
});

export const sentimentResponseSchema = z.object({
  checkedAt: z.number().int().positive(),
  fearAndGreed: z
    .object({
      value: z.number(),
      classification: z.string(),
      previousValue: z.number().optional(),
      updatedAt: z.number(),
    })
    .nullable(),
  stablecoins: z
    .object({
      totalUsd: z.number(),
      change7dUsd: z.number(),
      change7dPct: z.number(),
    })
    .nullable(),
});

export const cotResponseSchema = z.object({
  checkedAt: z.number().int().positive(),
  items: z.array(
    z.object({
      symbol: z.string().min(1),
      group: z.enum(["managed_money", "leveraged_funds"]),
      netPosition: z.number(),
      weeklyChange: z.number(),
      cotIndex52w: z.number(),
      reportDate: z.string(),
    }),
  ),
});

export async function fetchCryptoDerivatives(): Promise<{
  items: CryptoDerivativeMetric[];
  checkedAt: number;
}> {
  const response = await fetch("/api/crypto-derivatives", {
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`Crypto derivatives returned ${response.status}`);
  }
  return derivativeResponseSchema.parse(await response.json());
}

export async function fetchCryptoSentiment(): Promise<CryptoSentimentPayload> {
  const response = await fetch("/api/crypto-sentiment", {
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`Crypto sentiment returned ${response.status}`);
  }
  return sentimentResponseSchema.parse(await response.json());
}

export async function fetchCotPositions(): Promise<{
  items: CotPositionMetric[];
  checkedAt: number;
}> {
  const response = await fetch("/api/cot", {
    signal: AbortSignal.timeout(14_000),
  });
  if (!response.ok) {
    throw new Error(`CFTC COT returned ${response.status}`);
  }
  return cotResponseSchema.parse(await response.json());
}
