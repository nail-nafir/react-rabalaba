import { IDX_SECTOR_PROXIES } from "@/constants/idx";
import { US_SECTOR_ETFS } from "@/constants/us";
import type { NormalizedYahooCandle } from "@/core/market/candles";

export type SectorHorizon = "1m" | "3m" | "1y";

export interface SectorHorizonReturns {
  "1m": number | null;
  "3m": number | null;
  "1y": number | null;
}

export interface SectorDefinition {
  id: string;
  labelKey: string;
  symbols: readonly string[];
}

export interface SectorRotationRow {
  id: string;
  labelKey: string;
  symbols: readonly string[];
  returns: SectorHorizonReturns;
  validConstituents: number;
  totalConstituents: number;
}

const DAY_SEC = 86_400;

export const SECTOR_HORIZONS: readonly SectorHorizon[] = ["1m", "3m", "1y"];

export const US_SECTOR_DEFINITIONS: readonly SectorDefinition[] =
  US_SECTOR_ETFS.map((sector) => ({
    id: sector.symbol,
    labelKey: sector.labelKey,
    symbols: [sector.symbol],
  }));

export const IDX_SECTOR_DEFINITIONS: readonly SectorDefinition[] =
  IDX_SECTOR_PROXIES.map((sector) => ({
    id: sector.id,
    labelKey: sector.labelKey,
    symbols: sector.constituents,
  }));

export function uniqueSectorSymbols(
  definitions: readonly SectorDefinition[],
): string[] {
  return [...new Set(definitions.flatMap((sector) => sector.symbols))];
}

/**
 * Compute trailing calendar return (%) from closed daily candles whose
 * timestamps are in Unix epoch seconds. Rejects short histories instead of
 * misreporting partial windows as full 1M/3M/1Y returns.
 */
export function computeHorizonReturn(
  candles: readonly Pick<NormalizedYahooCandle, "close" | "timestamp">[],
  options: { targetDays: number; maxAgeDays: number; minSpanDays: number },
): number | null {
  const valid = candles
    .filter(
      (candle) =>
        Number.isFinite(candle.close) &&
        candle.close > 0 &&
        Number.isFinite(candle.timestamp) &&
        candle.timestamp > 0,
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  if (valid.length < 2) return null;

  const earliest = valid[0];
  const latest = valid[valid.length - 1];
  const totalSpanSec = latest.timestamp - earliest.timestamp;
  if (totalSpanSec < options.minSpanDays * DAY_SEC) return null;

  const targetTs = latest.timestamp - options.targetDays * DAY_SEC;
  let base: Pick<NormalizedYahooCandle, "close" | "timestamp"> | null = null;
  for (let i = valid.length - 2; i >= 0; i -= 1) {
    if (valid[i].timestamp <= targetTs) {
      base = valid[i];
      break;
    }
  }

  // Yahoo `range=1y` occasionally starts 363-364 days back when 365 days ago fell on a weekend.
  if (!base && totalSpanSec <= options.maxAgeDays * DAY_SEC) {
    base = earliest;
  }

  if (!base || base.close <= 0) return null;
  if (latest.timestamp - base.timestamp > options.maxAgeDays * DAY_SEC) {
    return null;
  }

  const pct = ((latest.close - base.close) / base.close) * 100;
  return Number.isFinite(pct) ? pct : null;
}

export function computeSymbolHorizonReturns(
  candles: readonly Pick<NormalizedYahooCandle, "close" | "timestamp">[],
): SectorHorizonReturns {
  return {
    "1m": computeHorizonReturn(candles, {
      targetDays: 30,
      maxAgeDays: 45,
      minSpanDays: 21,
    }),
    "3m": computeHorizonReturn(candles, {
      targetDays: 91,
      maxAgeDays: 110,
      minSpanDays: 75,
    }),
    "1y": computeHorizonReturn(candles, {
      targetDays: 365,
      maxAgeDays: 390,
      minSpanDays: 340,
    }),
  };
}

function averageFinite(values: ReadonlyArray<number | null>): number | null {
  const valid = values.filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  if (valid.length === 0) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

/**
 * Aggregate equal-weight sector horizon returns across each sector's ticker list.
 * Missing constituents are excluded rather than coerced to zero; sectors with
 * zero valid constituents resolve to null.
 */
export function buildSectorRotation(
  definitions: readonly SectorDefinition[],
  seriesBySymbol: ReadonlyMap<
    string,
    readonly Pick<NormalizedYahooCandle, "close" | "timestamp">[]
  >,
): SectorRotationRow[] {
  return definitions.map((sector) => {
    const perSymbol = sector.symbols.map((symbol) => {
      const candles = seriesBySymbol.get(symbol);
      return candles ? computeSymbolHorizonReturns(candles) : null;
    });

    const validConstituents = perSymbol.filter(
      (entry) =>
        entry !== null &&
        (entry["1m"] !== null || entry["3m"] !== null || entry["1y"] !== null),
    ).length;

    return {
      id: sector.id,
      labelKey: sector.labelKey,
      symbols: sector.symbols,
      returns: {
        "1m": averageFinite(perSymbol.map((entry) => entry?.["1m"] ?? null)),
        "3m": averageFinite(perSymbol.map((entry) => entry?.["3m"] ?? null)),
        "1y": averageFinite(perSymbol.map((entry) => entry?.["1y"] ?? null)),
      },
      validConstituents,
      totalConstituents: sector.symbols.length,
    };
  });
}

/** Sort sectors descending by the selected horizon, keeping unavailable rows at the bottom. */
export function sortSectorRows(
  rows: readonly SectorRotationRow[],
  horizon: SectorHorizon,
): SectorRotationRow[] {
  return [...rows].sort((a, b) => {
    const aVal = a.returns[horizon];
    const bVal = b.returns[horizon];
    if (aVal === null && bVal === null) return a.id.localeCompare(b.id);
    if (aVal === null) return 1;
    if (bVal === null) return -1;
    if (bVal !== aVal) return bVal - aVal;
    return a.id.localeCompare(b.id);
  });
}
