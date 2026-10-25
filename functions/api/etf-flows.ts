import { normalizeEtfFlows } from "../../src/features/market/model/etf-flows";
import { fetchWithTimeout, jsonErrorResponse, jsonOptionsResponse, proxyJsonRequest } from "./_shared/proxy";

/** US spot Bitcoin ETF daily net flows, free and keyless under CC BY 4.0 (TFTC is credited in the macro card). */
const FEED = "https://www.tftc.io/bitcoin-etf-flows/data.json";

export const onRequest: PagesFunction = async (context) => {
  if (context.request.method === "OPTIONS") return jsonOptionsResponse();
  if (context.request.method !== "GET") return jsonErrorResponse("Method not allowed", 405);
  // One fixed feed: nothing from the request reaches upstream.
  const upstreamUrl = new URL(FEED);

  return proxyJsonRequest(context, {
    serviceName: "ETF-btc",
    upstreamUrl,
    // TFTC re-syncs every evening and again the next morning (ET); an hour fresh is plenty.
    cachePolicy: { freshTtlSeconds: 3_600, staleTtlSeconds: 86_400 },
    fetchUpstream: async () => {
      const upstream = await fetchWithTimeout(upstreamUrl, { headers: { Accept: "application/json" } });
      if (!upstream.ok) throw new Error(`TFTC returned ${upstream.status}`);
      return Response.json({ days: normalizeEtfFlows(await upstream.json()), checkedAt: Date.now() });
    },
  });
};
