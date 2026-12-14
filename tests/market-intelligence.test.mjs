import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

process.on("unhandledRejection", () => {});

let server;
let model;
let fundamentalsAdapter;
let derivativesRoute;
let sentimentRoute;
let cotRoute;

const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;
const NO_CACHE = {
  default: {
    async match() {},
    async put() {},
    async delete() {
      return false;
    },
  },
};

test.before(async () => {
  server = await createServer({
    appType: "custom",
    configFile: "vite.config.ts",
    logLevel: "silent",
    server: { middlewareMode: true, watch: null },
  });
  model = await server.ssrLoadModule(
    "/src/features/market/model/market-intelligence.ts",
  );
  fundamentalsAdapter = await server.ssrLoadModule(
    "/src/services/adapters/yahoo-fundamentals.ts",
  );
  derivativesRoute = await server.ssrLoadModule(
    "/functions/api/crypto-derivatives.ts",
  );
  sentimentRoute = await server.ssrLoadModule(
    "/functions/api/crypto-sentiment.ts",
  );
  cotRoute = await server.ssrLoadModule("/functions/api/cot.ts");
});

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalCaches === undefined) delete globalThis.caches;
  else globalThis.caches = originalCaches;
});

test.after(async () => {
  try {
    await server?.close();
  } catch {
    /* Vite SSR teardown */
  }
});

test("normalizeHyperliquidDerivatives sorts by OI USD, skips delisted, and maps k-prefixed memes", () => {
  const payload = [
    {
      universe: [
        { name: "ETH" },
        { name: "BTC" },
        { name: "OLD", isDelisted: true },
        { name: "kPEPE" },
      ],
    },
    [
      {
        funding: "0.0000125",
        openInterest: "10000",
        markPx: "3000",
        oraclePx: "2997",
        dayNtlVlm: "50000000",
      },
      {
        funding: "0.00002",
        openInterest: "5000",
        markPx: "90000",
        oraclePx: "89910",
        dayNtlVlm: "250000000",
        premium: "0.001",
      },
      {
        funding: "0.0001",
        openInterest: "999999",
        markPx: "10",
        oraclePx: "10",
        dayNtlVlm: "100",
      },
      {
        funding: "-0.00005",
        openInterest: "1000000",
        markPx: "0.02",
        oraclePx: "0.02",
        dayNtlVlm: "1200000",
      },
    ],
  ];

  const items = model.normalizeHyperliquidDerivatives(payload);
  assert.deepEqual(
    items.map((x) => x.coin),
    ["BTC", "ETH", "KPEPE"],
  );
  assert.equal(items[0].openInterestUsd, 450_000_000);
  assert.ok(Math.abs(items[0].fundingRate8hPct - 0.016) < 1e-6);
  assert.ok(Math.abs(items[0].markPremiumPct - 0.1) < 1e-6);

  assert.equal(model.findCryptoDerivative(items, "BTC-USD")?.coin, "BTC");
  assert.equal(model.findCryptoDerivative(items, "PEPE24478-USD")?.coin, "KPEPE");
  assert.equal(model.findCryptoDerivative(items, "UNKNOWN-USD"), null);
});

test("normalizeFearAndGreed and normalizeDefiLlamaStablecoins parse valid snapshots and reject garbage", () => {
  const fng = model.normalizeFearAndGreed({
    data: [
      { value: "68", value_classification: "Greed", timestamp: "1765065600" },
      { value: "62", value_classification: "Greed", timestamp: "1764979200" },
    ],
  });
  assert.deepEqual(fng, {
    value: 68,
    classification: "Greed",
    previousValue: 62,
    updatedAt: 1765065600 * 1000,
  });
  assert.equal(model.normalizeFearAndGreed({}), null);

  const stable = model.normalizeDefiLlamaStablecoins({
    peggedAssets: [
      {
        circulating: { peggedUSD: 140_000_000_000 },
        circulatingPrevWeek: { peggedUSD: 138_000_000_000 },
      },
      {
        circulating: { peggedUSD: 60_000_000_000 },
        circulatingPrevWeek: { peggedUSD: 60_000_000_000 },
      },
    ],
  });
  assert.ok(stable);
  assert.equal(stable.totalUsd, 200_000_000_000);
  assert.equal(stable.change7dUsd, 2_000_000_000);
  assert.ok(Math.abs(stable.change7dPct - (2 / 198) * 100) < 1e-6);
  assert.equal(model.normalizeDefiLlamaStablecoins({ peggedAssets: [] }), null);
});

test("normalizeCftcCotRows computes net, weekly change, 52W index, and inverts USD-base FX pairs", () => {
  const commodityRows = [
    {
      cftc_contract_market_code: "088691",
      report_date_as_yyyy_mm_dd: "2026-12-01T00:00:00.000",
      m_money_positions_long_all: "200000",
      m_money_positions_short_all: "20000",
    },
    {
      cftc_contract_market_code: "088691",
      report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000",
      m_money_positions_long_all: "190000",
      m_money_positions_short_all: "30000",
    },
    {
      cftc_contract_market_code: "088691",
      report_date_as_yyyy_mm_dd: "2026-11-17T00:00:00.000",
      m_money_positions_long_all: "120000",
      m_money_positions_short_all: "40000",
    },
  ];
  const [gold] = model.normalizeCftcCotRows(
    commodityRows,
    model.COT_COMMODITY_CONTRACTS,
    "managed_money",
  );
  assert.equal(gold.symbol, "GC=F");
  assert.equal(gold.netPosition, 180_000);
  assert.equal(gold.weeklyChange, 20_000);
  assert.equal(gold.cotIndex52w, 100);
  assert.equal(gold.reportDate, "2026-12-01");

  // CME JPY futures net long +40,000 JPY means net SHORT -40,000 on USDJPY=X.
  const fxRows = [
    {
      cftc_contract_market_code: "097741",
      report_date_as_yyyy_mm_dd: "2026-12-01",
      lev_money_positions_long: "70000",
      lev_money_positions_short: "30000",
    },
    {
      cftc_contract_market_code: "097741",
      report_date_as_yyyy_mm_dd: "2026-11-24",
      lev_money_positions_long: "60000",
      lev_money_positions_short: "30000",
    },
  ];
  const [usdjpy] = model.normalizeCftcCotRows(
    fxRows,
    model.COT_FOREX_CONTRACTS,
    "leveraged_funds",
  );
  assert.equal(usdjpy.symbol, "USDJPY=X");
  assert.equal(usdjpy.netPosition, -40_000);
  assert.equal(usdjpy.weeklyChange, -10_000);
  assert.equal(usdjpy.cotIndex52w, 0);
});

test("isEarningsSoon and computeAvgDailyTurnover enforce clean bounds", () => {
  const now = Date.parse("2026-12-07T00:00:00Z");
  assert.equal(model.isEarningsSoon(now + 24 * 3600 * 1000, now), true);
  assert.equal(model.isEarningsSoon(now + 72 * 3600 * 1000, now), false);
  assert.equal(model.isEarningsSoon(now - 3600 * 1000, now), false);
  assert.equal(model.isEarningsSoon(undefined, now), false);

  const candles = Array.from({ length: 10 }, () => ({
    close: 10_000,
    volume: 50_000,
  }));
  assert.equal(model.computeAvgDailyTurnover(candles, 10), 500_000_000);
  assert.equal(model.computeAvgDailyTurnover(candles.slice(0, 3), 20), null);
});

test("adaptYahooFundamentals parses short interest, ownership, insider activity, and recent trades", () => {
  const f = fundamentalsAdapter.adaptYahooFundamentals({
    defaultKeyStatistics: {
      shortPercentOfFloat: { raw: 0.142 },
      shortRatio: { raw: 3.6 },
    },
    majorHoldersBreakdown: {
      insidersPercentHeld: { raw: 0.045 },
      institutionsPercentHeld: { raw: 0.684 },
    },
    netSharePurchaseActivity: {
      buyInfoCount: { raw: 4 },
      sellInfoCount: { raw: 1 },
      netInfoShares: { raw: 120_000 },
      netPercentInsiderShares: { raw: 0.032 },
    },
    insiderTransactions: {
      transactions: [
        {
          filerName: "Jane Doe",
          filerRelation: "CFO",
          transactionText: "Purchase at price 125.00 per share.",
          shares: { raw: 10_000 },
          value: { raw: 1_250_000 },
          startDate: { raw: 1764547200 },
        },
        {
          filerName: "Grant Only",
          transactionText: "Stock Gift",
          shares: { raw: 500 },
        },
        {
          filerName: "John Roe",
          filerRelation: "Director",
          transactionText: "Sale at price 130.00 per share.",
          shares: { raw: 2_000 },
          value: { raw: 260_000 },
          startDate: { raw: 1764460800 },
        },
      ],
    },
  });

  assert.ok(f);
  assert.equal(f.shortPercentOfFloat, 0.142);
  assert.equal(f.shortRatio, 3.6);
  assert.equal(f.heldPercentInsiders, 0.045);
  assert.equal(f.heldPercentInstitutions, 0.684);
  assert.equal(f.insiderBuyCount6m, 4);
  assert.equal(f.insiderSellCount6m, 1);
  assert.equal(f.insiderNetShares6m, 120_000);
  assert.equal(f.insiderNetPercent6m, 0.032);
  assert.equal(f.recentInsiderTrades?.length, 2);
  assert.equal(f.recentInsiderTrades?.[0].side, "buy");
  assert.equal(f.recentInsiderTrades?.[1].side, "sell");
});

test("proxy routes pin upstream URLs, reject POST with 405, and survive partial upstream failure", async () => {
  globalThis.caches = NO_CACHE;

  // 1. Hyperliquid derivatives route
  const seenUrls = [];
  globalThis.fetch = async (url) => {
    seenUrls.push(String(url));
    return Response.json([
      { universe: [{ name: "BTC" }] },
      [
        {
          funding: "0.00001",
          openInterest: "100",
          markPx: "90000",
          oraclePx: "90000",
          dayNtlVlm: "1000000",
        },
      ],
    ]);
  };
  const postRejected = await derivativesRoute.onRequest({
    request: new Request("https://test.example/api/crypto-derivatives", {
      method: "POST",
    }),
    env: {},
    waitUntil() {},
  });
  assert.equal(postRejected.status, 405);

  const derivRes = await derivativesRoute.onRequest({
    request: new Request(
      "https://test.example/api/crypto-derivatives?url=https://evil.example",
    ),
    env: {},
    waitUntil() {},
  });
  assert.equal(derivRes.status, 200);
  assert.equal(seenUrls[0], "https://api.hyperliquid.xyz/info");
  assert.equal((await derivRes.json()).items[0].coin, "BTC");

  // 2. Sentiment route tolerates one feed failing (DeFiLlama down -> F&G still returns 200)
  globalThis.fetch = async (url) => {
    if (String(url).includes("alternative.me")) {
      return Response.json({
        data: [
          { value: "55", value_classification: "Greed", timestamp: "1765065600" },
        ],
      });
    }
    return new Response("upstream error", { status: 503 });
  };
  const sentRes = await sentimentRoute.onRequest({
    request: new Request("https://test.example/api/crypto-sentiment"),
    env: {},
    waitUntil() {},
  });
  assert.equal(sentRes.status, 200);
  const sentBody = await sentRes.json();
  assert.equal(sentBody.fearAndGreed.value, 55);
  assert.equal(sentBody.stablecoins, null);

  // 3. CFTC COT route tolerates one dataset failing
  globalThis.fetch = async (url) => {
    if (String(url).includes("72hh-3qpy.json")) {
      return Response.json([
        {
          cftc_contract_market_code: "088691",
          report_date_as_yyyy_mm_dd: "2026-12-01",
          m_money_positions_long_all: "150000",
          m_money_positions_short_all: "30000",
        },
      ]);
    }
    return new Response("down", { status: 500 });
  };
  const cotRes = await cotRoute.onRequest({
    request: new Request("https://test.example/api/cot"),
    env: {},
    waitUntil() {},
  });
  assert.equal(cotRes.status, 200);
  const cotBody = await cotRes.json();
  assert.equal(cotBody.items.length, 1);
  assert.equal(cotBody.items[0].symbol, "GC=F");

  // 4. CFTC COT route queries TFF forex using lev_money_positions_long/short and merges both feeds
  const cotUrls = [];
  globalThis.fetch = async (url) => {
    const rawUrl = String(url);
    cotUrls.push(rawUrl);
    if (rawUrl.includes("72hh-3qpy.json")) {
      return Response.json([
        {
          cftc_contract_market_code: "088691",
          report_date_as_yyyy_mm_dd: "2026-12-08",
          m_money_positions_long_all: "150000",
          m_money_positions_short_all: "30000",
        },
      ]);
    }
    return Response.json([
      {
        cftc_contract_market_code: "099741",
        report_date_as_yyyy_mm_dd: "2026-12-08",
        lev_money_positions_long: "110000",
        lev_money_positions_short: "180000",
      },
    ]);
  };
  const bothCotRes = await cotRoute.onRequest({
    request: new Request("https://test.example/api/cot"),
    env: {},
    waitUntil() {},
  });
  assert.equal(bothCotRes.status, 200);
  const tffUrl = cotUrls.find((u) => u.includes("gpe5-46if.json"));
  assert.ok(tffUrl);
  assert.match(tffUrl, /lev_money_positions_long/);
  assert.match(tffUrl, /lev_money_positions_short/);
  assert.doesNotMatch(tffUrl, /lev_money_positions_(long|short)_all/);
  const bothCotBody = await bothCotRes.json();
  assert.equal(bothCotBody.items.length, 2);
  assert.equal(bothCotBody.items[1].symbol, "EURUSD=X");
  assert.equal(bothCotBody.items[1].netPosition, -70_000);
});
