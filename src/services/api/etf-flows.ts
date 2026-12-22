import { z } from "zod";
import type { EtfFlowDay } from "@/features/market/model/etf-flows";

export const etfFlowResponse = z.object({
  checkedAt: z.number().int().positive(),
  days: z.array(z.object({ date: z.iso.date(), netFlowUsd: z.number() })),
});

/** US spot Bitcoin ETF daily net flows through the caching proxy (TFTC feed, no key). */
export async function fetchEtfFlows(): Promise<EtfFlowDay[]> {
  const response = await fetch("/api/etf-flows", { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`ETF flows returned ${response.status}`);
  return etfFlowResponse.parse(await response.json()).days;
}
