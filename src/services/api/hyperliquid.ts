import { apiClient } from "./client";

/** Public Hyperliquid info API: free, keyless and CORS-open. Indonesian ISPs
 *  block the CEX derivatives hosts (Binance, Bybit, Bitget, OKX) by DNS, and
 *  Binance also refuses the Cloudflare proxy, so positioning comes from here. */
const INFO_URL = "https://api.hyperliquid.xyz/info";

/** Fail fast: positioning is enrichment, never worth stalling the screener. */
const TIMEOUT = 8_000;

/** Yahoo bases Hyperliquid lists as 1000× ("k") contracts. */
const K_CONTRACTS = new Set(["PEPE", "SHIB", "BONK", "FLOKI", "LUNC"]);

/** Yahoo crypto symbol → Hyperliquid perp name, or null for non-crypto. */
export function yahooToHyperliquidCoin(symbol: string): string | null {
  const s = symbol.toUpperCase();
  if (!s.endsWith("-USD")) return null;
  // Yahoo suffixes colliding tickers with a numeric id (PEPE24478-USD is the
  // real Pepe); real bases never end in 4+ digits (C98 stays C98).
  const base = s.slice(0, -4).replace(/\d{4,}$/, "");
  if (!base) return null;
  return K_CONTRACTS.has(base) ? `k${base}` : base;
}

/** One perp's snapshot. Every field is optional: a missing value contributes
 *  nothing to positioning instead of reading as a fake zero. */
export interface PerpContext {
  openInterest?: number;
  /** Funding as an 8-hour-equivalent fraction (Hyperliquid settles hourly),
   *  so `SMART_MONEY.FUNDING_EXTREME` keeps its meaning. */
  fundingRate?: number;
}

type MetaAndAssetCtxs = [
  { universe: { name: string; isDelisted?: boolean }[] },
  { funding?: string; openInterest?: string }[],
];

/** Every listed perp in one call, keyed by Hyperliquid coin name. */
export async function fetchHyperliquidContexts(): Promise<Record<string, PerpContext>> {
  const [meta, contexts] = await apiClient.post<MetaAndAssetCtxs>(
    INFO_URL,
    { type: "metaAndAssetCtxs" },
    { timeout: TIMEOUT },
  );
  const out: Record<string, PerpContext> = {};
  meta.universe.forEach(({ name, isDelisted }, i) => {
    const ctx = contexts[i];
    if (isDelisted || !ctx) return;
    const funding = Number(ctx.funding);
    const openInterest = Number(ctx.openInterest);
    out[name] = {
      ...(Number.isFinite(funding) ? { fundingRate: funding * 8 } : {}),
      ...(Number.isFinite(openInterest) ? { openInterest } : {}),
    };
  });
  return out;
}
