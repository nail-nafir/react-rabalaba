import { normalizeHyperliquidDerivatives } from "../../src/features/market/model/market-intelligence";
import {
  fetchWithTimeout,
  jsonErrorResponse,
  jsonOptionsResponse,
  proxyJsonRequest,
} from "./_shared/proxy";

/** Hyperliquid public perpetuals context (OI, hourly funding, mark/oracle premium), free and keyless. */
const FEED = "https://api.hyperliquid.xyz/info";
const UPSTREAM_TIMEOUT_MS = 10_000;

export const onRequest: PagesFunction = async (context) => {
  if (context.request.method === "OPTIONS") return jsonOptionsResponse();
  if (context.request.method !== "GET") {
    return jsonErrorResponse("Method not allowed", 405);
  }

  // Fixed upstream target: request query params never leave the worker.
  const upstreamUrl = new URL(FEED);

  return proxyJsonRequest(context, {
    serviceName: "Hyperliquid-derivatives",
    upstreamUrl,
    cachePolicy: { freshTtlSeconds: 300, staleTtlSeconds: 3_600 },
    fetchUpstream: async () => {
      const upstream = await fetchWithTimeout(
        upstreamUrl,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "User-Agent": "RabaLaba/1.0",
          },
          body: JSON.stringify({ type: "metaAndAssetCtxs" }),
        },
        UPSTREAM_TIMEOUT_MS,
      );
      if (!upstream.ok) {
        throw new Error(`Hyperliquid returned ${upstream.status}`);
      }
      const items = normalizeHyperliquidDerivatives(await upstream.json());
      return Response.json({ items, checkedAt: Date.now() });
    },
  });
};
