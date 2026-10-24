import { ETF_FLOW_ASSETS, normalizeEtfFlows, type EtfFlowAsset } from "../../src/features/market/model/etf-flows";
import { fetchWithTimeout, jsonErrorResponse, jsonOptionsResponse, proxyJsonRequest } from "./_shared/proxy";

const FEED = "https://open-api-v4.coinglass.com/api/etf";

/** Daily US spot ETF net flows (CoinGlass v4). Without the paid key the feature reports unavailable. */
export const onRequest: PagesFunction<{ COINGLASS_API_KEY?: string }> = async (context) => {
  if (context.request.method === "OPTIONS") return jsonOptionsResponse();
  if (context.request.method !== "GET") return jsonErrorResponse("Method not allowed", 405);
  const asset = /^\?asset=(btc|eth)$/.exec(new URL(context.request.url).search)?.[1] as EtfFlowAsset | undefined;
  if (!asset) return jsonErrorResponse("ETF flows require ?asset=btc|eth", 400);
  const key = context.env?.COINGLASS_API_KEY;
  if (!key) return jsonErrorResponse("ETF flows unavailable", 503);
  const upstreamUrl = new URL(`${FEED}/${ETF_FLOW_ASSETS[asset]}/flow-history`);

  return proxyJsonRequest(context, {
    serviceName: `ETF-${asset}`,
    upstreamUrl,
    // Published once a day after the US close; an hour fresh keeps the paid quota tiny.
    cachePolicy: { freshTtlSeconds: 3_600, staleTtlSeconds: 86_400 },
    fetchUpstream: async () => {
      const upstream = await fetchWithTimeout(upstreamUrl, { headers: { Accept: "application/json", "CG-API-KEY": key } });
      if (!upstream.ok) throw new Error(`CoinGlass returned ${upstream.status}`);
      return Response.json({ days: normalizeEtfFlows(await upstream.json()), checkedAt: Date.now() });
    },
  });
};
