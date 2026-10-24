/** Research only: none of these options are enabled by production callers. */
import type { TradingPlan } from "@/types/asset";
import type { Outlook } from "@/types/engine";
import type { NormalizedYahooCandle } from "@/core/market/candles";

export interface ResearchFlow {
  score: number;
  source: string;
  observedAt: number;
  availableAt: number;
  expiresAt: number;
}

export function sessionStartIndices(candles: NormalizedYahooCandle[], timeZone = "UTC"): number[] {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  let previous = "";
  return candles.flatMap((candle, i) => {
    const session = date.format(new Date(candle.timestamp * 1000));
    const changed = session !== previous;
    previous = session;
    return changed ? [i] : [];
  });
}

/** Epoch seconds throughout; never use a later publication in an earlier decision. */
export function flowAtDecision(
  flow: ResearchFlow | null | undefined,
  decisionClosedAt: number,
): ResearchFlow | null {
  return flow &&
    [flow.score, flow.observedAt, flow.availableAt, flow.expiresAt, decisionClosedAt].every(Number.isFinite) &&
    Math.abs(flow.score) <= 1 &&
    flow.observedAt > 0 &&
    flow.observedAt <= flow.availableAt &&
    flow.availableAt <= decisionClosedAt &&
    decisionClosedAt <= flow.expiresAt
    ? flow
    : null;
}

export function entryDiagnostics(outlook: Outlook, plan: TradingPlan) {
  const direction = outlook.signal === "long" ? 1 : -1;
  const { atr, ema20, resistance, support, recentSwingHigh, recentSwingLow } = outlook.indicators;
  const risk = Math.abs(plan.entry - plan.stopLoss);
  const levels = direction === 1 ? [resistance, recentSwingHigh] : [support, recentSwingLow];
  const distances = levels.filter((level) => Number.isFinite(level) && level > 0)
    .map((level) => direction * (level - plan.entry)).filter((distance) => distance >= 0);
  return {
    extensionAtr: atr > 0 && Number.isFinite(ema20) ? direction * (plan.entry - ema20) / atr : null,
    structureRoomR: risk > 0 && distances.length ? Math.min(...distances) / risk : null,
    initialRisk: risk,
  };
}
