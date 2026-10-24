import { z } from "zod";
import type { EtfFlowAsset, EtfFlowDay } from "@/features/market/model/etf-flows";

const etfFlowResponse = z.object({
  checkedAt: z.number().int().positive(),
  days: z.array(z.object({ date: z.iso.date(), netFlowUsd: z.number() })),
});

/** `null` means the feature is switched off upstream (no CoinGlass key), not an error worth retrying. */
export async function fetchEtfFlows(asset: EtfFlowAsset): Promise<EtfFlowDay[] | null> {
  const response = await fetch(`/api/etf-flows?asset=${asset}`, { signal: AbortSignal.timeout(12_000) });
  if (response.status === 503) return null;
  if (!response.ok) throw new Error(`ETF flows returned ${response.status}`);
  return etfFlowResponse.parse(await response.json()).days;
}
