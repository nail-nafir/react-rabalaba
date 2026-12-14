import type { Fundamentals, InsiderTransaction } from "@/types/asset";
import type { YahooQuoteSummaryResult } from "@/services/api/yahoo-finance";

/** Recommendation weights for the consensus score: a strong buy pulls to +1,
 *  a strong sell to -1, hold is neutral. */
const REC_WEIGHTS = { strongBuy: 1, buy: 0.5, hold: 0, sell: -0.5, strongSell: -1 };

function finiteNum(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function classifyInsiderSide(text: string): InsiderTransaction["side"] {
  if (/\b(purchase|buy|bought)\b/i.test(text)) return "buy";
  if (/\b(sale|sell|sold)\b/i.test(text)) return "sell";
  return "other";
}

function extractRecentInsiderTrades(
  raw: YahooQuoteSummaryResult,
): InsiderTransaction[] | undefined {
  const rows = raw.insiderTransactions?.transactions;
  if (!Array.isArray(rows) || rows.length === 0) return undefined;

  const trades: InsiderTransaction[] = [];
  for (const row of rows) {
    const filerName = row.filerName?.trim();
    const transactionText = row.transactionText?.trim();
    if (!filerName || !transactionText) continue;
    const side = classifyInsiderSide(transactionText);
    if (side === "other") continue;

    const startRaw = finiteNum(row.startDate?.raw);
    const date =
      startRaw != null
        ? new Date(startRaw * 1000).toISOString().slice(0, 10)
        : row.startDate?.fmt;

    trades.push({
      filerName,
      relation: row.filerRelation?.trim() || undefined,
      transactionText,
      shares: finiteNum(row.shares?.raw),
      valueUsd: finiteNum(row.value?.raw),
      date,
      side,
    });
    if (trades.length >= 3) break;
  }

  return trades.length > 0 ? trades : undefined;
}

/** Analyst consensus [-1..1] from the most recent recommendationTrend period,
 *  with the analyst count. Undefined when there are no ratings. */
function analystConsensus(raw: YahooQuoteSummaryResult): {
  score?: number;
  count?: number;
} {
  const latest = raw.recommendationTrend?.trend?.[0];
  if (!latest) return {};
  const strongBuy = latest.strongBuy ?? 0;
  const buy = latest.buy ?? 0;
  const hold = latest.hold ?? 0;
  const sell = latest.sell ?? 0;
  const strongSell = latest.strongSell ?? 0;
  const count = strongBuy + buy + hold + sell + strongSell;
  if (count <= 0) return {};
  const weighted =
    REC_WEIGHTS.strongBuy * strongBuy +
    REC_WEIGHTS.buy * buy +
    REC_WEIGHTS.hold * hold +
    REC_WEIGHTS.sell * sell +
    REC_WEIGHTS.strongSell * strongSell;
  return { score: weighted / count, count };
}

/**
 * Adapt a raw Yahoo quoteSummary into the engine's Fundamentals shape, or null
 * when nothing useful came back. Pure; every field is optional so a partial
 * response still yields a partial (useful) overlay.
 */
export function adaptYahooFundamentals(
  raw: YahooQuoteSummaryResult | null,
): Fundamentals | null {
  if (!raw) return null;

  const trailingPE = finiteNum(raw.summaryDetail?.trailingPE?.raw);
  const priceToBook = finiteNum(raw.defaultKeyStatistics?.priceToBook?.raw);
  const debtToEquity = finiteNum(raw.financialData?.debtToEquity?.raw);
  const recommendationKey = raw.financialData?.recommendationKey;
  const { score: analystScore, count: analystCount } = analystConsensus(raw);
  // Yahoo gives earnings dates in epoch SECONDS; the first upcoming one matters.
  const earningsRaw = finiteNum(raw.calendarEvents?.earnings?.earningsDate?.[0]?.raw);
  const nextEarningsMs = earningsRaw != null ? earningsRaw * 1000 : undefined;

  const shortPercentOfFloat = finiteNum(
    raw.defaultKeyStatistics?.shortPercentOfFloat?.raw,
  );
  const shortRatio = finiteNum(raw.defaultKeyStatistics?.shortRatio?.raw);
  const heldPercentInsiders =
    finiteNum(raw.majorHoldersBreakdown?.insidersPercentHeld?.raw) ??
    finiteNum(raw.defaultKeyStatistics?.heldPercentInsiders?.raw);
  const heldPercentInstitutions =
    finiteNum(raw.majorHoldersBreakdown?.institutionsPercentHeld?.raw) ??
    finiteNum(raw.defaultKeyStatistics?.heldPercentInstitutions?.raw);

  const insiderNetShares6m = finiteNum(
    raw.netSharePurchaseActivity?.netInfoShares?.raw,
  );
  const insiderNetPercent6m = finiteNum(
    raw.netSharePurchaseActivity?.netPercentInsiderShares?.raw,
  );
  const insiderBuyCount6m = finiteNum(
    raw.netSharePurchaseActivity?.buyInfoCount?.raw,
  );
  const insiderSellCount6m = finiteNum(
    raw.netSharePurchaseActivity?.sellInfoCount?.raw,
  );
  const recentInsiderTrades = extractRecentInsiderTrades(raw);

  const fundamentals: Fundamentals = {
    trailingPE,
    priceToBook,
    debtToEquity,
    analystScore,
    analystCount,
    recommendationKey,
    nextEarningsMs,
    shortPercentOfFloat,
    shortRatio,
    heldPercentInsiders,
    heldPercentInstitutions,
    insiderNetShares6m,
    insiderNetPercent6m,
    insiderBuyCount6m,
    insiderSellCount6m,
    recentInsiderTrades,
  };

  // Nothing usable -> null so callers treat it as "no overlay".
  const hasAny =
    trailingPE != null ||
    priceToBook != null ||
    debtToEquity != null ||
    analystScore != null ||
    nextEarningsMs != null ||
    shortPercentOfFloat != null ||
    heldPercentInstitutions != null ||
    heldPercentInsiders != null ||
    insiderNetShares6m != null ||
    recentInsiderTrades != null;
  return hasAny ? fundamentals : null;
}
