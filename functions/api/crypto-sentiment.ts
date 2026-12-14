import {
  normalizeDefiLlamaStablecoins,
  normalizeFearAndGreed,
} from "../../src/features/market/model/market-intelligence";
import {
  fetchWithTimeout,
  jsonErrorResponse,
  jsonOptionsResponse,
  proxyJsonRequest,
} from "./_shared/proxy";

/** Free, keyless crypto sentiment (Alternative.me) and stablecoin liquidity (DeFiLlama). */
const FNG_FEED = "https://api.alternative.me/fng/?limit=2";
const STABLECOINS_FEED =
  "https://stablecoins.llama.fi/stablecoins?includePrices=false";
const UPSTREAM_TIMEOUT_MS = 10_000;

async function fetchJson(url: string) {
  const response = await fetchWithTimeout(
    url,
    {
      headers: { Accept: "application/json", "User-Agent": "RabaLaba/1.0" },
    },
    UPSTREAM_TIMEOUT_MS,
  );
  if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
  return response.json();
}

export const onRequest: PagesFunction = async (context) => {
  if (context.request.method === "OPTIONS") return jsonOptionsResponse();
  if (context.request.method !== "GET") {
    return jsonErrorResponse("Method not allowed", 405);
  }

  return proxyJsonRequest(context, {
    serviceName: "Crypto-sentiment",
    upstreamUrl: new URL(FNG_FEED),
    cachePolicy: { freshTtlSeconds: 3_600, staleTtlSeconds: 86_400 },
    fetchUpstream: async () => {
      const [fngResult, stableResult] = await Promise.allSettled([
        fetchJson(FNG_FEED),
        fetchJson(STABLECOINS_FEED),
      ]);

      const fearAndGreed =
        fngResult.status === "fulfilled"
          ? normalizeFearAndGreed(fngResult.value)
          : null;
      const stablecoins =
        stableResult.status === "fulfilled"
          ? normalizeDefiLlamaStablecoins(stableResult.value)
          : null;

      if (!fearAndGreed && !stablecoins) {
        throw new Error("Both Alternative.me and DeFiLlama feeds failed");
      }

      return Response.json({
        fearAndGreed,
        stablecoins,
        checkedAt: Date.now(),
      });
    },
  });
};
