import { canonicalTimeframe } from "@/constants/timeframes";
import type { FollowSignal } from "@/constants/taxonomy/status";
import type { SignalDirection } from "@/constants/taxonomy/signal";
import type { SignalTier } from "@/constants/taxonomy/tier";
import type { TradingPlan, UnifiedAsset } from "@/types/asset";
import type { TrendDirection } from "@/types/market";
import type {
  JournalSignalStateRow,
  JournalSignalStateUpsert,
} from "@/types/journal";

/** Browser presentation only; raw engine decisions remain on UnifiedAsset. */
export type TerminalSignalStatus =
  | "active"
  | "pending"
  | "blocked"
  | "neutral"
  | "unavailable";

export interface TerminalAsset extends UnifiedAsset {
  signalStatus: TerminalSignalStatus;
}

type TerminalSignalView = Pick<TerminalAsset, "signalStatus" | "outlook">;

/** Higher = more actionable: a published signal, then a candidate waiting for
 *  its execution candle, then rows without an entry, then unverifiable rows. */
const STATUS_PRIORITY: Record<TerminalSignalStatus, number> = {
  active: 3,
  pending: 2,
  blocked: 1,
  neutral: 1,
  unavailable: 0,
};

/** Ascending by priority, then raw strength (the value itself is never
 *  altered). The screener sorts it descending, so the most actionable and
 *  strongest rows lead and the header arrow points down like every other
 *  "biggest first" column. */
export function compareTerminalSignal(
  a: TerminalSignalView,
  b: TerminalSignalView,
): number {
  return (
    STATUS_PRIORITY[a.signalStatus] - STATUS_PRIORITY[b.signalStatus] ||
    (a.outlook?.strength ?? 0) - (b.outlook?.strength ?? 0)
  );
}

export function signalEpisodeKey(symbol: string, timeframe?: string): string {
  return `${symbol}|${canonicalTimeframe(timeframe)}`;
}

/** Natural engine calculation snapshot captured when a signal episode opens. */
export interface ActiveEpisodeSnapshot {
  trend?: TrendDirection | null;
  strength?: number | null;
  tier?: SignalTier | null;
}

function validTrend(value: unknown): value is TrendDirection {
  return value === "bullish" || value === "bearish" || value === "sideways";
}

function validStrength(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
  );
}

function validTier(value: unknown): value is SignalTier {
  return value === "A" || value === "B" || value === "C";
}

function iso(value?: number): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value).toISOString()
    : null;
}

/** A partial, future or out-of-order snapshot says nothing about the episode:
 *  its forced "neutral" would re-arm a blocked direction and allow a second
 *  trade in the same episode. */
function isUsableObservation(
  current: JournalSignalStateRow | JournalSignalStateUpsert,
  asset: UnifiedAsset,
  now: number,
): boolean {
  const observedAt = asset.decisionCandleClosedAt;
  if (asset.outlook?.dataQuality?.ready !== true) return false;
  if (typeof observedAt !== "number" || !Number.isFinite(observedAt)) return false;
  if (observedAt > now + 5 * 60 * 1000) return false;
  const lastAt = Date.parse(current.last_observed_at ?? "");
  return !(Number.isFinite(lastAt) && observedAt < lastAt);
}

export function observeSignalEpisode(
  current: JournalSignalStateRow | JournalSignalStateUpsert | undefined,
  asset: UnifiedAsset,
  now: number,
): JournalSignalStateUpsert {
  if (current && !isUsableObservation(current, asset, now)) return current;
  const raw = asset.outlook?.signal ?? "neutral";
  const activeSignal = current?.active_signal ?? null;
  const keepActiveEpisode = activeSignal != null;
  const plan = asset.tradingPlan;
  return {
    symbol: asset.symbol,
    timeframe: canonicalTimeframe(asset.timeframe),
    active_signal: activeSignal,
    active_trend: keepActiveEpisode ? (current?.active_trend ?? null) : null,
    active_strength: keepActiveEpisode
      ? (current?.active_strength ?? null)
      : null,
    active_tier: keepActiveEpisode ? (current?.active_tier ?? null) : null,
    blocked_signal:
      raw === "neutral" ? null : (current?.blocked_signal ?? null),
    last_raw_signal: raw,
    last_observed_at:
      iso(asset.decisionCandleClosedAt) ?? current?.last_observed_at ?? null,
    decision_candle_open_at:
      raw === "neutral" || keepActiveEpisode
        ? (current?.decision_candle_open_at ?? null)
        : iso(asset.decisionCandleOpenAt),
    decision_candle_closed_at:
      raw === "neutral" || keepActiveEpisode
        ? (current?.decision_candle_closed_at ?? null)
        : iso(asset.decisionCandleClosedAt),
    entry_price:
      raw === "neutral" || keepActiveEpisode
        ? (current?.entry_price ?? null)
        : (plan?.entry ?? null),
    stop_loss:
      raw === "neutral" || keepActiveEpisode
        ? (current?.stop_loss ?? null)
        : (plan?.stopLoss ?? null),
    take_profits:
      raw === "neutral" || keepActiveEpisode
        ? (current?.take_profits ?? [])
        : [plan?.takeProfit1, plan?.takeProfit2, plan?.takeProfit3].filter(
            (value): value is number =>
              typeof value === "number" && Number.isFinite(value),
          ),
    risk_reward_ratio:
      raw === "neutral" || keepActiveEpisode
        ? (current?.risk_reward_ratio ?? null)
        : (plan?.riskRewardRatio ?? null),
    updated_at: new Date(now).toISOString(),
  };
}

export function closeSignalEpisode(
  state: JournalSignalStateUpsert,
  signal: FollowSignal,
): JournalSignalStateUpsert {
  return {
    ...state,
    active_signal: null,
    active_trend: null,
    active_strength: null,
    active_tier: null,
    blocked_signal: signal,
  };
}

export function activateSignalEpisode(
  state: JournalSignalStateUpsert,
  signal: FollowSignal,
  snapshot: ActiveEpisodeSnapshot = {},
): JournalSignalStateUpsert {
  return {
    ...state,
    active_signal: signal,
    active_trend: validTrend(snapshot.trend) ? snapshot.trend : null,
    active_strength: validStrength(snapshot.strength)
      ? Math.round(snapshot.strength)
      : null,
    active_tier: validTier(snapshot.tier) ? snapshot.tier : null,
  };
}

function episodePlan(state: JournalSignalStateRow): TradingPlan | null {
  const targets = state.take_profits;
  if (
    (state.active_signal !== "long" && state.active_signal !== "short") ||
    !positiveNumber(state.entry_price) ||
    !positiveNumber(state.stop_loss) ||
    !positiveNumber(state.risk_reward_ratio) ||
    !Array.isArray(targets) ||
    targets.length < 2 ||
    targets.length > 3 ||
    !targets.every(positiveNumber)
  ) {
    return null;
  }
  const direction = state.active_signal === "long" ? 1 : -1;
  const levels = [state.stop_loss, state.entry_price, ...targets];
  if (
    levels.some((level, i) => i > 0 && (level - levels[i - 1]) * direction <= 0)
  ) {
    return null;
  }
  const [takeProfit1, takeProfit2, takeProfit3] = targets;
  return {
    entry: state.entry_price,
    stopLoss: state.stop_loss,
    takeProfit1,
    takeProfit2,
    takeProfit3,
    riskRewardRatio: state.risk_reward_ratio,
  };
}

function positiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Publish only recorded active episodes. Never promote a raw candidate or
 * recreate a missing snapshot from the current price. Server observation and
 * re-arming continue to consume the unprojected asset, not this UI result. */
export function applySignalEpisode(
  asset: UnifiedAsset,
  state?: JournalSignalStateRow,
  stateAvailable = true,
): TerminalAsset {
  const raw = asset.outlook?.signal ?? "neutral";
  const plan = state?.active_signal ? episodePlan(state) : null;
  let signalStatus: TerminalSignalStatus;
  if (
    !stateAvailable ||
    !asset.outlook ||
    (state &&
      signalEpisodeKey(state.symbol, state.timeframe) !==
        signalEpisodeKey(asset.symbol, asset.timeframe))
  ) {
    signalStatus = "unavailable";
  } else if (state?.active_signal) {
    signalStatus = plan ? "active" : "unavailable";
  } else if (raw !== "neutral" && state?.blocked_signal === raw) {
    signalStatus = "blocked";
  } else {
    signalStatus = raw === "neutral" ? "neutral" : "pending";
  }
  const signal: SignalDirection =
    signalStatus === "active" ? state!.active_signal! : "neutral";
  const trend: TrendDirection | undefined = asset.outlook
    ? signalStatus === "active" && validTrend(state?.active_trend)
      ? state.active_trend
      : asset.outlook.trend
    : undefined;
  const strength: number | undefined = asset.outlook
    ? signalStatus === "active" && validStrength(state?.active_strength)
      ? state.active_strength
      : asset.outlook.strength
    : undefined;
  const tier: SignalTier | undefined = asset.outlook
    ? signalStatus === "active" && validTier(state?.active_tier)
      ? state.active_tier
      : asset.outlook.tier
    : undefined;
  return {
    ...asset,
    signalStatus,
    outlook: asset.outlook
      ? {
          ...asset.outlook,
          signal,
          trend: trend!,
          strength: strength!,
          tier: tier!,
          suppressed: signalStatus === "neutral" && asset.outlook.suppressed,
        }
      : null,
    tradingPlan: signalStatus === "active" ? plan : null,
  };
}
