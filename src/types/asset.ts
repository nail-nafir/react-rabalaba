import type { Outlook } from "@/types/engine";
import type { AssetType } from "@/constants/taxonomy/asset";
import type { RelativeStrengthLabel } from "@/constants/taxonomy/indicator";

// Categorical domain types are sourced from @/constants/taxonomy (the value
// list is the source of truth). Re-exported here so the many existing
// `@/types/asset` import sites keep resolving unchanged.
export type { AssetType, AssetFilterType } from "@/constants/taxonomy/asset";
export type { SignalDirection } from "@/constants/taxonomy/signal";
export type { SignalTier } from "@/constants/taxonomy/tier";
export type { RiskLevel } from "@/constants/taxonomy/risk";

export interface YahooQuoteIndicators {
  close: (number | null)[];
  volume: (number | null)[];
  high: (number | null)[];
  low: (number | null)[];
  open: (number | null)[];
}

export interface TradingPlan {
  entry: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3?: number;
  riskRewardRatio: number;
}

/** OHLCV-derived accumulation/distribution flow-read (US & ID stocks,
 *  crypto). Free data has no broker summary, so institutional flow is
 *  approximated from DAILY price/volume behavior only. Present only for
 *  volume-reliable classes with enough daily history (graceful otherwise). */
export interface Accumulation {
  /** Net flow score [-1..1]: + accumulation, − distribution. */
  score: number;
  /** Short interpretation, e.g. "Accumulation", "Strong distribution". */
  label: string;
  /** Components behind the composite. All in [-1..1] except `mfi`, which is
   *  the raw Money Flow Index 0-100 (display-friendly; the score uses its
   *  normalized form (MFI − 50) / 50 internally). */
  breakdown: {
    adFlow: number;
    cmf: number;
    mfi: number;
    upDownVolume: number;
    spikeBias: number;
  };
  /** Number of daily candles analyzed. */
  daysAnalyzed: number;
  /** False when some volume data is missing (still scored, but read it with
   *  more caution). Too-patchy volume yields null instead of an Accumulation. */
  reliable: boolean;
}

/** Excess performance vs the asset's OWN benchmark in percentage points
 *  (id-stock → IHSG, us-stock → S&P 500, crypto → BTC). r-windows are trading
 *  days (1w = 5, 1m ≈ 21). Drives a bounded conviction nudge + display. */
export interface RelativeStrength {
  /** Asset 1-week % return minus the benchmark's. + = outperforming. */
  r1w?: number;
  /** Asset 1-month % return minus the benchmark's. + = outperforming. */
  r1m?: number;
  label: RelativeStrengthLabel;
  /** Benchmark display name (e.g. "IHSG", "S&P 500", "BTC"). */
  benchmark?: string;
}

export interface InsiderTransaction {
  filerName: string;
  relation?: string;
  transactionText: string;
  shares?: number;
  valueUsd?: number;
  date?: string;
  side: "buy" | "sell" | "other";
}

/** Fundamentals + analyst overlay for stocks (us-stock & id-stock), from Yahoo
 *  quoteSummary (v10). Slow-moving, fetched per-asset and cached for hours; all
 *  fields optional because the endpoint is gated on some Yahoo edges. Display-only
 *  context: never flips a signal. */
export interface Fundamentals {
  /** Trailing price/earnings. */
  trailingPE?: number;
  /** Price/book. */
  priceToBook?: number;
  /** Debt/equity as Yahoo reports it (a percentage, e.g. 47.6 = 0.476x). */
  debtToEquity?: number;
  /** Analyst consensus score [-1..1]: + bullish, from the latest
   *  recommendationTrend period (strongBuy..strongSell weighted). */
  analystScore?: number;
  /** Number of analysts behind analystScore. */
  analystCount?: number;
  /** Yahoo's recommendationKey, e.g. "buy", "hold". */
  recommendationKey?: string;
  /** Next earnings date (epoch ms), when known. */
  nextEarningsMs?: number;
  /** Short interest as a fraction of tradeable float (0..1, e.g. 0.08 = 8%). */
  shortPercentOfFloat?: number;
  /** Days to cover short interest based on average daily volume. */
  shortRatio?: number;
  /** Fraction of shares held by insiders (0..1). */
  heldPercentInsiders?: number;
  /** Fraction of shares held by institutions (0..1). */
  heldPercentInstitutions?: number;
  /** Net insider shares bought (+) or sold (-) over the trailing ~6 months. */
  insiderNetShares6m?: number;
  /** Net insider share change as a fraction of insider holdings (-1..1+). */
  insiderNetPercent6m?: number;
  /** Number of insider purchase transactions in the trailing ~6 months. */
  insiderBuyCount6m?: number;
  /** Number of insider sale transactions in the trailing ~6 months. */
  insiderSellCount6m?: number;
  /** Up to 3 most recent open-market insider transactions. */
  recentInsiderTrades?: InsiderTransaction[];
}

export interface UnifiedAsset {
  symbol: string;
  name: string;
  assetType: AssetType;
  price: number;
  changePercent: number;
  volume: number;
  high24h?: number;
  low24h?: number;
  // Signal data (computed by signal engine)
  outlook: Outlook | null;
  tradingPlan: TradingPlan | null;
  timeframe: string;
  /** Epoch ms of the latest quote (Yahoo meta.regularMarketTime). Drives the
   *  auto-journal freshness guard — a stale snapshot must NOT be journaled. */
  quoteTime?: number;
  /** Epoch ms when the decision candle opened. */
  decisionCandleOpenAt?: number;
  /** Epoch ms when the decision candle was actually complete. */
  decisionCandleClosedAt?: number;
  /** Epoch ms when the first executable candle after the decision opened. */
  executionCandleOpenAt?: number;
  quoteIndicators?: YahooQuoteIndicators;
  timestamps?: number[];
  isNotFound?: boolean;
  // ── Enrichment (computed AFTER per-asset signals, over the full universe) ──
  /** OHLCV accumulation/distribution read (US & ID stocks, crypto), when derivable. */
  accumulation?: Accumulation;
  /** Excess return vs the asset's own benchmark (id→IHSG, us→S&P, crypto→BTC),
   *  when derivable. */
  relativeStrength?: RelativeStrength;
  /** Fundamentals + analyst overlay (stocks only), when available. */
  fundamentals?: Fundamentals;
}
