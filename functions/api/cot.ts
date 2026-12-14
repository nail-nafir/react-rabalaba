import {
  COT_COMMODITY_CONTRACTS,
  COT_FOREX_CONTRACTS,
  normalizeCftcCotRows,
} from "../../src/features/market/model/market-intelligence";
import {
  fetchWithTimeout,
  jsonErrorResponse,
  jsonOptionsResponse,
  proxyJsonRequest,
} from "./_shared/proxy";

/** Official US CFTC Commitments of Traders public Socrata JSON feeds (free, keyless). */
const DISAGGREGATED_FEED =
  "https://publicreporting.cftc.gov/resource/72hh-3qpy.json";
const TFF_FEED =
  "https://publicreporting.cftc.gov/resource/gpe5-46if.json";
const UPSTREAM_TIMEOUT_MS = 12_000;

function buildCftcUrl(
  baseUrl: string,
  contracts: ReadonlyArray<{ cftcCode: string }>,
  fields: readonly string[],
  limit: number,
): string {
  const codes = contracts.map((item) => `'${item.cftcCode}'`).join(",");
  const url = new URL(baseUrl);
  url.searchParams.set("$select", fields.join(","));
  url.searchParams.set("$where", `cftc_contract_market_code in (${codes})`);
  url.searchParams.set("$order", "report_date_as_yyyy_mm_dd DESC");
  url.searchParams.set("$limit", String(limit));
  return url.toString();
}

async function fetchCftcRows(url: string): Promise<unknown> {
  const response = await fetchWithTimeout(
    url,
    {
      headers: { Accept: "application/json", "User-Agent": "RabaLaba/1.0" },
    },
    UPSTREAM_TIMEOUT_MS,
  );
  if (!response.ok) throw new Error(`CFTC returned ${response.status}`);
  return response.json();
}

export const onRequest: PagesFunction = async (context) => {
  if (context.request.method === "OPTIONS") return jsonOptionsResponse();
  if (context.request.method !== "GET") {
    return jsonErrorResponse("Method not allowed", 405);
  }

  const commodityUrl = buildCftcUrl(
    DISAGGREGATED_FEED,
    COT_COMMODITY_CONTRACTS,
    [
      "cftc_contract_market_code",
      "report_date_as_yyyy_mm_dd",
      "m_money_positions_long_all",
      "m_money_positions_short_all",
    ],
    400,
  );
  const forexUrl = buildCftcUrl(
    TFF_FEED,
    COT_FOREX_CONTRACTS,
    [
      "cftc_contract_market_code",
      "report_date_as_yyyy_mm_dd",
      "lev_money_positions_long",
      "lev_money_positions_short",
    ],
    500,
  );

  return proxyJsonRequest(context, {
    serviceName: "CFTC-COT",
    upstreamUrl: new URL(DISAGGREGATED_FEED),
    cachePolicy: { freshTtlSeconds: 43_200, staleTtlSeconds: 604_800 },
    fetchUpstream: async () => {
      const [commodityRes, forexRes] = await Promise.allSettled([
        fetchCftcRows(commodityUrl),
        fetchCftcRows(forexUrl),
      ]);

      const commodities =
        commodityRes.status === "fulfilled"
          ? normalizeCftcCotRows(
              commodityRes.value,
              COT_COMMODITY_CONTRACTS,
              "managed_money",
            )
          : [];
      const forex =
        forexRes.status === "fulfilled"
          ? normalizeCftcCotRows(
              forexRes.value,
              COT_FOREX_CONTRACTS,
              "leveraged_funds",
            )
          : [];

      const items = [...commodities, ...forex];
      if (items.length === 0) {
        throw new Error("Both CFTC COT feeds returned empty data");
      }

      return Response.json({ items, checkedAt: Date.now() });
    },
  });
};
