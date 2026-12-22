import { benchmarkSymbolsFor } from "../../src/constants/benchmarks";
import { applySignalEpisode, signalEpisodeKey } from "../../src/core/automation/signal-episode";
import { buildEngineContexts } from "../../src/core/engine/context-pipeline";
import { enrichAsset } from "../../src/core/engine/enrichment";
import type { UnifiedAsset } from "../../src/types/asset";
import type { JournalSignalStateRow } from "../../src/types/journal";
import { isTerminalSymbol, mentionedSymbols } from "./_shared/chat-scope";
import type { TerminalReader } from "./_shared/chat-research";
import { TIMEFRAME_PRESETS, canonicalTimeframe } from "../../src/constants/timeframes";
import { normalizeYahooCandles, resampleCandles } from "../../src/core/market/candles";
import { adaptYahooChart } from "../../src/services/adapters/yahoo-adapter";
import type {
  YahooChartResult,
  YahooSearchQuote,
} from "../../src/services/api/yahoo-finance";
import {
  MAX_RESEARCH_CONTEXT_CANDLES,
  type MarketResearchContext,
} from "../../src/features/chat/terminal-context";

const YAHOO_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requestedTimeframe(value?: string) {
  const normalized = value?.toLowerCase() ?? "";
  if (/^(?:scalp|5m|15m|30m|5min)$/.test(normalized)) return "scalp";
  if (/position|daily|1d|day/.test(normalized)) return "position";
  return canonicalTimeframe(normalized);
}

function resampleFactor(value?: string, preset: string = "swing") {
  const match = value?.toLowerCase().match(/^(\d+)\s*(m|min|h|hr)$/);
  if (!match) return 1;
  const count = Number(match[1]);
  const baseMinutes = preset === "scalp" ? 5 : preset === "position" ? 1_440 : 60;
  const requestedMinutes = count * (match[2]!.startsWith("h") ? 60 : 1);
  return requestedMinutes > baseMinutes && requestedMinutes % baseMinutes === 0
    ? requestedMinutes / baseMinutes
    : 1;
}

function staleAfterMs(assetType: string) {
  return (assetType === "crypto" ? 6 : 72) * 60 * 60_000;
}

async function yahooJson(url: URL, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": YAHOO_USER_AGENT },
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  if (!response.ok) throw new Error(`Yahoo Finance returned ${response.status}`);
  return response.json();
}

async function searchYahoo(query: string, signal: AbortSignal) {
  const url = new URL("https://query1.finance.yahoo.com/v1/finance/search");
  url.searchParams.set("q", query);
  url.searchParams.set("quotesCount", "10");
  url.searchParams.set("newsCount", "0");
  url.searchParams.set("enableFuzzyQuery", "false");
  const data = await yahooJson(url, signal);
  const quotes = isRecord(data) && Array.isArray(data.quotes) ? data.quotes : [];
  return quotes.filter(
    (quote): quote is YahooSearchQuote =>
      isRecord(quote) &&
      typeof quote.symbol === "string" &&
      /^[A-Za-z0-9._^=-]{1,64}$/.test(quote.symbol) &&
      [quote.shortname, quote.longname].every((name) => name == null || typeof name === "string"),
  );
}

function resolveQuote(query: string, quotes: YahooSearchQuote[]) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  const wanted = normalize(query.replace(/^\$/, ""));
  const exactSymbol = quotes.filter((quote) => normalize(quote.symbol) === wanted);
  if (exactSymbol.length === 1) return { quote: exactSymbol[0], candidates: [] };

  const usdPair = quotes.filter((quote) => normalize(quote.symbol) === `${wanted}-usd`);
  if (usdPair.length === 1) return { quote: usdPair[0], candidates: [] };

  const exactName = quotes.filter((quote) =>
    [quote.shortname, quote.longname].some((name) => name && normalize(name) === wanted),
  );
  if (exactName.length === 1) return { quote: exactName[0], candidates: [] };

  const prefixName = quotes.filter((quote) =>
    [quote.shortname, quote.longname].some(
      (name) => name && normalize(name).startsWith(`${wanted} `),
    ),
  );
  if (prefixName.length === 1) return { quote: prefixName[0], candidates: [] };

  const possible = quotes.filter((quote) => {
    const symbol = normalize(quote.symbol);
    return (
      symbol.startsWith(`${wanted}-`) ||
      symbol.startsWith(`${wanted}=`) ||
      [quote.shortname, quote.longname].some(
        (name) => name && normalize(name).startsWith(`${wanted} `),
      )
    );
  });
  const candidates = [...new Map(
    possible.map((quote) => [quote.symbol, {
      symbol: quote.symbol,
      name: quote.longname || quote.shortname || quote.symbol,
    }]),
  ).values()].slice(0, 5);
  return { quote: null, candidates };
}

async function fetchChart(symbol: string, range: string, interval: string, signal: AbortSignal) {
  const url = new URL(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`,
  );
  url.searchParams.set("range", range);
  url.searchParams.set("interval", interval);
  url.searchParams.set("includePrePost", "false");
  const data = await yahooJson(url, signal);
  const chart = isRecord(data) && isRecord(data.chart) ? data.chart : null;
  const result = chart && Array.isArray(chart.result) ? chart.result[0] : null;
  if (!isRecord(result) || !isRecord(result.meta) || !Array.isArray(result.timestamp)) {
    return null;
  }
  return result as unknown as YahooChartResult;
}

async function resolveMarketContext(
  query: string,
  timeframe: string | undefined,
  signal: AbortSignal,
  fact?: "price" | "change",
): Promise<{ status: string; asset?: UnifiedAsset; context?: MarketResearchContext; candidates?: unknown[] }> {
  try {
    // Yahoo search can omit symbols that its chart endpoint serves. Only skip
    // discovery for exact terminal tickers, and still verify the chart symbol.
    const symbol = query.toUpperCase();
    const resolved = isTerminalSymbol(symbol) ? { quote: { symbol } } : resolveQuote(query, await searchYahoo(query, signal));
    if (!resolved.quote) {
      return {
        status: resolved.candidates.length ? "ambiguous" : "not_found",
        candidates: resolved.candidates,
      };
    }

    const presetKey = requestedTimeframe(timeframe);
    const preset = TIMEFRAME_PRESETS[presetKey];
    const result = await fetchChart(resolved.quote.symbol, preset.range, preset.interval, signal);
    const asset = adaptYahooChart(result);
    if (!result || result.meta.dataGranularity !== preset.interval || asset?.symbol !== resolved.quote.symbol || !asset?.quoteIndicators || !asset.timestamps?.length || !Number.isFinite(asset.price) || asset.price <= 0) {
      return { status: "unavailable" };
    }

    const series = normalizeYahooCandles(asset.quoteIndicators, asset.timestamps, { requirePhysical: true });
    if (fact && (!asset.quoteTime || !result.meta.currency)) return { status: "unavailable" };
    if (fact === "change") {
      // Only label a move when the adapter had its actual baseline, not a range fallback.
      const previous = result.meta.previousClose ?? result.meta.regularMarketPreviousClose;
      const baseline = asset.assetType === "crypto"
        ? series.some(c => c.timestamp <= asset.quoteTime! / 1000 - 86_400 && c.close > 0)
        : typeof previous === "number" && Number.isFinite(previous) && previous > 0;
      if (!baseline) return { status: "no_baseline" };
    }
    const candles = resampleCandles(
      series,
      resampleFactor(timeframe, presetKey),
    ).slice(-MAX_RESEARCH_CONTEXT_CANDLES);
    if (candles.length < 2) return { status: "insufficient_data" };

    const quoteTime = asset.quoteTime ?? candles.at(-1)!.timestamp * 1_000;
    const capturedAt = Date.now();
    if (quoteTime > capturedAt + 300_000) return { status: "unavailable" };
    return {
      status: "ok",
      asset,
      context: {
        source: "Yahoo Finance",
        currency: result?.meta.currency,
        symbol: asset.symbol,
        name: asset.name,
        assetType: asset.assetType,
        price: asset.price,
        changePercent: asset.changePercent,
        quoteTime,
        capturedAt,
        stale: capturedAt - quoteTime > staleAfterMs(asset.assetType),
        timeframe: timeframe || presetKey,
        outlook: null,
        tradingPlan: null,
        recentCandles: candles,
      },
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return { status: "unavailable" };
  }
}

export async function lookupMarketData(
  args: unknown,
  timeframe: string | undefined,
  signal: AbortSignal,
  read: TerminalReader,
  fact?: "price" | "change",
) {
  if (
    !isRecord(args) ||
    Object.keys(args).some((key) => key !== "queries" && key !== "interval") ||
    (args.interval !== undefined && (typeof args.interval !== "string" || !["5m", "15m", "30m", "1h", "4h", "1d"].includes(args.interval))) ||
    !Array.isArray(args.queries) ||
    args.queries.length < 1 ||
    args.queries.length > 3 ||
    !args.queries.every(
      (query) =>
        typeof query === "string" &&
        /^[\p{L}\p{N} $.'^=_/-]{2,64}$/u.test(query.trim()),
    )
  ) {
    return {
      result: { error: "Market lookup requires one to three valid asset names or symbols." },
      contexts: [] as MarketResearchContext[],
    };
  }

  const queries = [...new Set((args.queries as string[]).map((query) => query.trim()))];
  const interval = typeof args.interval === "string" ? args.interval : timeframe;
  const results = await Promise.all(
    queries.map((query) => resolveMarketContext(query, interval, signal, fact)),
  );
  const assets = new Map<string, UnifiedAsset>();
  for (const { asset } of results) if (asset) assets.set(asset.symbol, asset);
  if (!fact && assets.size) {
    const symbols = [...assets.keys()].filter((symbol) => /^[A-Za-z0-9._^=-]{1,64}$/.test(symbol));
    const benchmarks = new Set([...assets.values()].flatMap((asset) => benchmarkSymbolsFor(asset.assetType)));
    const preset = TIMEFRAME_PRESETS[requestedTimeframe(interval)];
    const [states] = await Promise.all([
      read<JournalSignalStateRow>("journal_signal_states", {
        select: "*", symbol: "in.(" + symbols.join(",") + ")",
      }).catch(() => null),
      ...[...benchmarks].filter((symbol) => !assets.has(symbol)).map(async (symbol) => {
        const chart = await fetchChart(symbol, preset.range, preset.interval, signal).catch(() => null);
        const benchmark = adaptYahooChart(chart);
        if (benchmark) assets.set(symbol, benchmark);
      }),
    ]);
    signal.throwIfAborted();
    const inputs = buildEngineContexts(assets);
    for (const { asset, context } of results) {
      if (!asset || !context) continue;
      const state = states?.find((row) =>
        signalEpisodeKey(row.symbol, row.timeframe) === signalEpisodeKey(asset.symbol, asset.timeframe));
      const terminal = applySignalEpisode(
        enrichAsset(asset, inputs, { applyOptionalOverlays: false }), state, states !== null,
      );
      context.signalStatus = terminal.signalStatus;
      context.outlook = terminal.outlook;
      context.tradingPlan = terminal.tradingPlan;
    }
  }
  return {
    result: {
      source: "Yahoo Finance",
      results: results.map(({ status, candidates, context }, index) =>
        ({ query: queries[index], status, candidates, symbol: context?.symbol, stale: context?.stale })),
    },
    contexts: results.flatMap((result) => result.context ? [result.context] : []),
  };
}

// Produce the numerical comparison from checked values, independently of model prose.
export function comparisonTable(assets: MarketResearchContext[], english: boolean) {
  const locale = english ? "en-US" : "id-ID";
  const price = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 8 });
  const change = new Intl.NumberFormat(locale, { signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const header = english ? "| Asset | Price | Change | Signal |" : "| Aset | Harga | Perubahan | Sinyal |";
  const rows = assets.map((item) => {
    const direction = isRecord(item.outlook) ? item.outlook.signal : null;
    const signal = item.signalStatus === "unavailable" || !direction ? "—" :
      direction === "neutral" && !english ? "NETRAL" : String(direction).toUpperCase();
    const value = [item.currency, item.price < 1e-8 ? item.price : price.format(item.price)].filter(Boolean).join(" ");
    return `| ${item.symbol} | ${value} | ${change.format(item.changePercent)}% | \`${signal}\` |`;
  });
  return [header, "| --- | ---: | ---: | --- |", ...rows].join("\n") + "\n\n";
}

type Quote = Pick<MarketResearchContext, "symbol" | "price" | "outlook" | "signalStatus" | "stale">;

// "Harga terakhir per 18 Des 2026" carries a date, not a price of 18.
// Leave nearby price claims in the string so they still have to match the quote.
const nonPriceTime = /\b(?:\d{4}-\d\d-\d\d|\d{1,2}\s+(?:jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*(?:\s+\d{4})?|(?:[01]?\d|2[0-3])[:.]\d{2}\s*(?:WIB|UTC|GMT)|\d+\s*(?:menit|jam|hari|hours?|days?))\b/gi;

// Catch explicit current-price and signal claims even when the model ignores missing data.
// Only accept the same price in US/Indonesian notation, allowing display rounding.
export function supportsMarketClaims(text: string, assets: Quote[]) {
  const lines = text.replace(/[*`]/g, "").split("\n");
  for (const original of lines) {
    const line = original.replace(nonPriceTime, "time");
    const quote = /\b(?:harga(?:nya)?|price)\s+(?:(?:[a-z\d.^=-]+)\s+){0,4}?(?:[:=]\s*)?(?:(?:rp|idr|usd|\$)\s*)?(\d+(?:[.,]\d+)*)\b(?!\s*[%:])/i.exec(line);
    const signal = /\b(?:sinyal(?:nya)?|signal)\s*(?:[a-z\d.^=-]+\s+){0,4}?[:=]?\s*\b(long|short|netral|neutral)\b/i.exec(line);
    if (!quote && !signal) continue;
    if (!assets.length && !mentionedSymbols(line).length && !/\b(now|sekarang|saat ini|terkini|currently)\b/i.test(line)) continue;
    if (/\b(contoh|misal\w*|jika|kalau|andaikan|example|suppose|if|asumsi|simulasi|entry|entri)\b/i.test(line)) continue;
    const mentioned = mentionedSymbols(line);
    const candidates = assets.filter((asset) => !asset.stale && (!mentioned.length || mentioned.includes(asset.symbol)));
    if (quote && !candidates.some(({ price }) => [".", ","].some((decimal) => {
      const value = quote[1]!.replaceAll(decimal === "." ? "," : ".", "").replace(decimal, ".");
      const precision = value.split(".")[1]?.length ?? 0;
      return Number(value) > 0 && Number(price.toFixed(precision)) === Number(value);
    }))) return false;
    if (signal && !candidates.some(({ outlook, signalStatus }) =>
      signalStatus !== "unavailable" && isRecord(outlook) && outlook.signal === signal[1]!.toLowerCase().replace("netral", "neutral")
    )) return false;
  }
  return true;
}
