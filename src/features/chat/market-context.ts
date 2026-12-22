import type { MarketResearchContext } from "./terminal-context";

export function refreshMarketContext(context: MarketResearchContext) {
  return {
    ...context,
    stale:
      context.stale ||
      (context.quoteTime ?? context.capturedAt) > Date.now() + 300_000 ||
      Date.now() - (context.quoteTime ?? context.capturedAt) >
        (context.assetType === "crypto" ? 6 : 72) * 60 * 60_000,
  };
}
