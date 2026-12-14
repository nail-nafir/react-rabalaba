import type {
  ExitReason,
  FollowSignal,
  FollowStatus,
} from "@/constants/taxonomy/status";
import type { SignalTier } from "@/constants/taxonomy/tier";
import type { MarketRegime, TrendDirection } from "@/types/market";
import type { SignalDirection } from "@/constants/taxonomy/signal";

/** FollowStatus mirrored in the journal persistence contract. */
export type JournalStatus = FollowStatus;

/** Evaluation state saved with each TP milestone. The next run resumes here,
 *  so a TP seen in a forming candle survives a deeper adverse wick later in
 *  that same candle, or a Yahoo revision of an already-evaluated bar. */
export interface EvaluationCheckpoint {
  /** Open time (ms) of the newest candle evaluated. */
  candleAt: number;
  /** That candle's extremes as evaluated so far. */
  high: number;
  low: number;
  /** Milestone reached by then. */
  milestone: number;
}

export interface JournalTradeRow {
  id: string;
  symbol: string;
  name: string;
  asset_type: string;
  signal: FollowSignal;
  timeframe: string;
  entry_price: number;
  stop_loss: number;
  take_profits: number[];
  risk_reward_ratio: number | null;
  strength_at_entry: number | null;
  grade: SignalTier | null;
  engine_version: string | null;
  decision_candle_open_at: string | null;
  decision_candle_closed_at: string | null;
  regime: MarketRegime | null;
  trend_at_entry?: TrendDirection | null;
  higher_timeframe_trend: TrendDirection | null;
  direction_score: number | null;
  status: JournalStatus;
  highest_tp_reached: number;
  /** Null on rows that never reached a TP and on pre-checkpoint rows. */
  evaluation_checkpoint?: EvaluationCheckpoint | null;
  /** Hash of the engine source that opened the row (null before tracking). */
  engine_revision?: string | null;
  exit_reason: ExitReason | null;
  reversed: boolean;
  opened_at: string;
  closed_at: string | null;
  close_price: number | null;
  created_at: string;
  updated_at: string;
}

/** Insert shape: the database fills id/timestamps/reversed. */
export type JournalTradeInsert = Omit<
  JournalTradeRow,
  "id" | "created_at" | "updated_at" | "reversed"
> & {
  id?: string;
  created_at?: string;
  updated_at?: string;
  reversed?: boolean;
};

/** Persisted state for one raw signal episode per symbol/timeframe. */
export interface JournalSignalStateRow {
  symbol: string;
  timeframe: string;
  active_signal: FollowSignal | null;
  /** Natural engine calculation snapshot persisted at signal entry so terminal,
   *  dialog, share card, and journal share one authentic state until exit. */
  active_trend?: TrendDirection | null;
  active_strength?: number | null;
  active_tier?: SignalTier | null;
  blocked_signal: FollowSignal | null;
  last_raw_signal: SignalDirection;
  decision_candle_open_at: string | null;
  decision_candle_closed_at: string | null;
  entry_price: number | null;
  stop_loss: number | null;
  take_profits: number[];
  risk_reward_ratio: number | null;
  /** Close time of the newest decision candle observed; older snapshots are
   *  ignored so a delayed response cannot rewrite the episode. */
  last_observed_at?: string | null;
  updated_at: string;
}

export type JournalSignalStateUpsert = Omit<
  JournalSignalStateRow,
  "updated_at"
> & { updated_at?: string };
