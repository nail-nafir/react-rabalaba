import { z } from "zod";

/** Normalized live perpetual derivatives snapshot for one coin (Hyperliquid). */
export interface CryptoDerivativeMetric {
  coin: string;
  openInterestUsd: number;
  /** 8-hour funding rate in percentage points (e.g. 0.01 = +0.01% per 8h). */
  fundingRate8hPct: number;
  /** Mark vs oracle price premium in percentage points. */
  markPremiumPct: number;
  volume24hUsd: number;
}

/** Crypto sentiment + stablecoin liquidity summary (Alternative.me + DeFiLlama). */
export interface FearAndGreedSnapshot {
  value: number;
  classification: string;
  previousValue?: number;
  updatedAt: number;
}

export interface StablecoinSupplySnapshot {
  totalUsd: number;
  change7dUsd: number;
  change7dPct: number;
}

export interface CryptoSentimentPayload {
  fearAndGreed: FearAndGreedSnapshot | null;
  stablecoins: StablecoinSupplySnapshot | null;
  checkedAt: number;
}

/** Normalized weekly institutional positioning snapshot from CFTC COT Socrata API. */
export interface CotPositionMetric {
  /** RabaLaba asset symbol (e.g. "GC=F", "EURUSD=X"). */
  symbol: string;
  /** CFTC category behind the net count. */
  group: "managed_money" | "leveraged_funds";
  /** Latest net contracts (long - short). */
  netPosition: number;
  /** Change in net contracts vs the previous weekly report. */
  weeklyChange: number;
  /** Position of latest net within the trailing 52-week range (0..100). */
  cotIndex52w: number;
  /** ISO date YYYY-MM-DD of the latest Tuesday report. */
  reportDate: string;
}

export const COT_COMMODITY_CONTRACTS = [
  { symbol: "GC=F", cftcCode: "088691" }, // Gold (COMEX)
  { symbol: "SI=F", cftcCode: "084691" }, // Silver (COMEX)
  { symbol: "CL=F", cftcCode: "067651" }, // Crude Oil WTI (NYMEX)
  { symbol: "NG=F", cftcCode: "023651" }, // Natural Gas (NYMEX)
  { symbol: "HG=F", cftcCode: "085692" }, // Copper (COMEX)
] as const;

export const COT_FOREX_CONTRACTS = [
  { symbol: "EURUSD=X", cftcCode: "099741" }, // Euro FX (CME)
  { symbol: "GBPUSD=X", cftcCode: "096742" }, // British Pound (CME)
  { symbol: "USDJPY=X", cftcCode: "097741" }, // Japanese Yen (CME, inverted vs USDJPY)
  { symbol: "AUDUSD=X", cftcCode: "232741" }, // Australian Dollar (CME)
  { symbol: "USDCAD=X", cftcCode: "090741" }, // Canadian Dollar (CME, inverted vs USDCAD)
  { symbol: "USDCHF=X", cftcCode: "092741" }, // Swiss Franc (CME, inverted vs USDCHF)
] as const;

/** FX futures traded in USD per foreign currency; invert sign when RabaLaba quotes USD/XXX. */
const INVERTED_USD_BASE_FX = new Set(["USDJPY=X", "USDCAD=X", "USDCHF=X"]);

const numericString = z.union([z.number(), z.string()]).transform((value) => {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : NaN;
});

const hyperliquidSchema = z.tuple([
  z.object({
    universe: z.array(
      z.object({
        name: z.string().min(1),
        isDelisted: z.boolean().optional(),
      }),
    ),
  }),
  z.array(
    z.object({
      funding: numericString,
      openInterest: numericString,
      markPx: numericString,
      oraclePx: numericString,
      dayNtlVlm: numericString,
      premium: numericString.nullish(),
    }),
  ),
]);

/** Normalize Hyperliquid POST /info {"type":"metaAndAssetCtxs"} response. */
export function normalizeHyperliquidDerivatives(
  body: unknown,
): CryptoDerivativeMetric[] {
  const [meta, ctxs] = hyperliquidSchema.parse(body);
  const count = Math.min(meta.universe.length, ctxs.length);
  const items: CryptoDerivativeMetric[] = [];

  for (let i = 0; i < count; i++) {
    const coinMeta = meta.universe[i];
    const ctx = ctxs[i];
    if (!coinMeta || coinMeta.isDelisted || !ctx) continue;
    if (
      !Number.isFinite(ctx.funding) ||
      !Number.isFinite(ctx.openInterest) ||
      !Number.isFinite(ctx.markPx) ||
      !(ctx.markPx > 0) ||
      !Number.isFinite(ctx.oraclePx) ||
      !(ctx.oraclePx > 0) ||
      !Number.isFinite(ctx.dayNtlVlm)
    ) {
      continue;
    }

    const openInterestUsd = ctx.openInterest * ctx.markPx;
    // Hyperliquid funding is hourly; express as standard 8-hour funding %.
    const fundingRate8hPct = ctx.funding * 8 * 100;
    const markPremiumPct =
      ctx.premium != null && Number.isFinite(ctx.premium)
        ? ctx.premium * 100
        : ((ctx.markPx - ctx.oraclePx) / ctx.oraclePx) * 100;

    if (!Number.isFinite(openInterestUsd) || !Number.isFinite(markPremiumPct)) {
      continue;
    }

    items.push({
      coin: coinMeta.name.toUpperCase(),
      openInterestUsd,
      fundingRate8hPct,
      markPremiumPct,
      volume24hUsd: Math.max(0, ctx.dayNtlVlm),
    });
  }

  return items.sort((a, b) => b.openInterestUsd - a.openInterestUsd);
}

/** Map a Yahoo crypto symbol (e.g. "BTC-USD", "PEPE24478-USD") to its Hyperliquid coin name. */
export function findCryptoDerivative(
  items: readonly CryptoDerivativeMetric[] | undefined,
  symbol: string | undefined,
): CryptoDerivativeMetric | null {
  if (!items?.length || !symbol) return null;
  const cleaned = symbol
    .toUpperCase()
    .replace(/-USD$/, "")
    .replace(/\d+$/, "");
  if (!cleaned) return null;
  const direct = items.find((item) => item.coin === cleaned);
  if (direct) return direct;
  // Hyperliquid prefixes micro-priced memes with "k" (e.g. kPEPE, kBONK, kSHIB).
  return items.find((item) => item.coin === `K${cleaned}`) ?? null;
}

const fngSchema = z.object({
  data: z
    .array(
      z.object({
        value: numericString,
        value_classification: z.string().min(1),
        timestamp: numericString,
      }),
    )
    .min(1),
});

/** Normalize Alternative.me Fear & Greed response (?limit=2). */
export function normalizeFearAndGreed(body: unknown): FearAndGreedSnapshot | null {
  const parsed = fngSchema.safeParse(body);
  if (!parsed.success) return null;
  const [latest, previous] = parsed.data.data;
  if (!Number.isFinite(latest.value) || !Number.isFinite(latest.timestamp)) {
    return null;
  }
  return {
    value: Math.min(100, Math.max(0, Math.round(latest.value))),
    classification: latest.value_classification.trim(),
    ...(previous && Number.isFinite(previous.value)
      ? { previousValue: Math.min(100, Math.max(0, Math.round(previous.value))) }
      : {}),
    updatedAt: latest.timestamp * 1000,
  };
}

const stablecoinRowSchema = z.object({
  circulating: z.object({ peggedUSD: z.number().optional() }).optional(),
  circulatingPrevWeek: z.object({ peggedUSD: z.number().optional() }).optional(),
});

const defiLlamaStablecoinsSchema = z.object({
  peggedAssets: z.array(stablecoinRowSchema),
});

/** Normalize DeFiLlama /stablecoins total USD circulating supply and 7-day delta. */
export function normalizeDefiLlamaStablecoins(
  body: unknown,
): StablecoinSupplySnapshot | null {
  const parsed = defiLlamaStablecoinsSchema.safeParse(body);
  if (!parsed.success) return null;

  let totalUsd = 0;
  let prevWeekUsd = 0;
  for (const asset of parsed.data.peggedAssets) {
    const cur = asset.circulating?.peggedUSD;
    const prev = asset.circulatingPrevWeek?.peggedUSD;
    if (typeof cur === "number" && Number.isFinite(cur) && cur > 0) {
      totalUsd += cur;
      if (typeof prev === "number" && Number.isFinite(prev) && prev > 0) {
        prevWeekUsd += prev;
      } else {
        prevWeekUsd += cur;
      }
    }
  }
  if (!(totalUsd > 0) || !(prevWeekUsd > 0)) return null;

  const change7dUsd = totalUsd - prevWeekUsd;
  const change7dPct = (change7dUsd / prevWeekUsd) * 100;
  if (!Number.isFinite(change7dPct)) return null;

  return { totalUsd, change7dUsd, change7dPct };
}

const cftcRowSchema = z.object({
  cftc_contract_market_code: z.string().min(1),
  report_date_as_yyyy_mm_dd: z.string().min(10),
  m_money_positions_long_all: numericString.optional(),
  m_money_positions_short_all: numericString.optional(),
  lev_money_positions_long: numericString.optional(),
  lev_money_positions_short: numericString.optional(),
});

/**
 * Normalize raw CFTC Socrata rows for one report family (Disaggregated or TFF)
 * into per-symbol positioning metrics with 52-week COT index.
 */
export function normalizeCftcCotRows(
  rows: unknown,
  contracts: ReadonlyArray<{ symbol: string; cftcCode: string }>,
  group: CotPositionMetric["group"],
): CotPositionMetric[] {
  const parsed = z.array(cftcRowSchema).safeParse(rows);
  if (!parsed.success) return [];

  const codeToSymbol = new Map(
    contracts.map((item) => [item.cftcCode.trim(), item.symbol]),
  );
  const bySymbol = new Map<string, Array<{ date: string; net: number }>>();

  for (const row of parsed.data) {
    const symbol = codeToSymbol.get(row.cftc_contract_market_code.trim());
    if (!symbol) continue;

    const longVal =
      group === "managed_money"
        ? row.m_money_positions_long_all
        : row.lev_money_positions_long;
    const shortVal =
      group === "managed_money"
        ? row.m_money_positions_short_all
        : row.lev_money_positions_short;

    if (
      typeof longVal !== "number" ||
      !Number.isFinite(longVal) ||
      typeof shortVal !== "number" ||
      !Number.isFinite(shortVal)
    ) {
      continue;
    }

    const rawNet = longVal - shortVal;
    const net = INVERTED_USD_BASE_FX.has(symbol) ? -rawNet : rawNet;
    const date = row.report_date_as_yyyy_mm_dd.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;

    const list = bySymbol.get(symbol) ?? [];
    list.push({ date, net });
    bySymbol.set(symbol, list);
  }

  const metrics: CotPositionMetric[] = [];
  for (const { symbol } of contracts) {
    const series = bySymbol.get(symbol);
    if (!series?.length) continue;

    // Deduplicate by date and sort oldest -> newest.
    const uniqueByDate = new Map(series.map((entry) => [entry.date, entry.net]));
    const ordered = [...uniqueByDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-52);

    const latest = ordered.at(-1);
    if (!latest) continue;
    const previous = ordered.length >= 2 ? ordered[ordered.length - 2] : null;
    const nets = ordered.map(([, value]) => value);
    const minNet = Math.min(...nets);
    const maxNet = Math.max(...nets);
    const cotIndex52w =
      maxNet > minNet
        ? Math.round(((latest[1] - minNet) / (maxNet - minNet)) * 100)
        : 50;

    metrics.push({
      symbol,
      group,
      netPosition: Math.round(latest[1]),
      weeklyChange: previous ? Math.round(latest[1] - previous[1]) : 0,
      cotIndex52w: Math.min(100, Math.max(0, cotIndex52w)),
      reportDate: latest[0],
    });
  }

  return metrics;
}

const EARNINGS_WARNING_WINDOW_MS = 48 * 60 * 60 * 1000;

/** True when a stock's next earnings release sits within the upcoming window (default 48h). */
export function isEarningsSoon(
  nextEarningsMs: number | undefined,
  nowMs: number = Date.now(),
  windowMs: number = EARNINGS_WARNING_WINDOW_MS,
): boolean {
  if (typeof nextEarningsMs !== "number" || !Number.isFinite(nextEarningsMs)) {
    return false;
  }
  const delta = nextEarningsMs - nowMs;
  return delta >= 0 && delta <= windowMs;
}

/** Average daily traded value (close * volume) over the trailing N completed daily candles. */
export function computeAvgDailyTurnover(
  dailyCandles: ReadonlyArray<{ close: number; volume: number }> | undefined,
  lookback = 20,
): number | null {
  if (!dailyCandles?.length || lookback <= 0) return null;
  const slice = dailyCandles.slice(-lookback);
  let sum = 0;
  let valid = 0;
  for (const candle of slice) {
    if (
      Number.isFinite(candle.close) &&
      candle.close > 0 &&
      Number.isFinite(candle.volume) &&
      candle.volume > 0
    ) {
      sum += candle.close * candle.volume;
      valid += 1;
    }
  }
  if (valid < Math.min(5, lookback)) return null;
  return sum / valid;
}
