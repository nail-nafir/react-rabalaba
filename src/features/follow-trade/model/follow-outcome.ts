import type { TFunction } from "i18next";
import type { ExitReason } from "@/constants/taxonomy/status";
import {
  activeStopRung,
  isRunnerTrade,
  ladderPrice,
  type FollowedTrade,
} from "@/core/trade/follow-trade-model";
import type { RunnerLadder } from "@/features/trading-plan/model/trade-setup-model";

export function tradeOutcomeLabel(
  t: TFunction,
  exitReason: ExitReason | undefined,
  secured: number,
  total: number,
  pnlTone: "profit" | "loss" | "flat",
  runner = false,
): string {
  const tpLabel = () =>
    runner
      ? t("journal.tp_level", { level: secured })
      : t("journal.tp_progress", { reached: secured, total });
  switch (exitReason) {
    case "initial_stop":
      return t("journal.outcome_initial_stop");
    case "breakeven_stop":
    case "progressive_stop":
      if (pnlTone === "loss") return t("journal.outcome_initial_stop");
      if (pnlTone === "flat") return t("journal.outcome_breakeven");
      return tpLabel();
    case "final_take_profit":
      return tpLabel();
    case "reversal":
      return t("journal.outcome_reversal");
    default:
      return t("journal.outcome_closed");
  }
}

/** Close-marker pill: how the last part of the position left, so a v7
 *  "TP2/3" trade stopped at TP1 reads "SL TP1" on the TP1 line instead of a
 *  bare "CLOSED". `stopRung` comes from `activeStopRung` (0 = entry). */
export function closeMarkerLabel(
  t: TFunction,
  exitReason: ExitReason | undefined,
  reached: number,
  stopRung: number,
): string {
  switch (exitReason) {
    case "initial_stop":
      return t("journal.close_marker_sl");
    case "breakeven_stop":
    case "progressive_stop":
      return t("journal.close_marker_sl_at", {
        level: stopRung > 0 ? `TP${stopRung}` : t("journal.entry_marker"),
      });
    case "final_take_profit":
      return t("journal.close_marker_tp", { level: reached });
    case "reversal":
      return t("journal.close_marker_reversal");
    default:
      return t("journal.close_marker");
  }
}

/** Chart overlay for an engine-v8 runner: the rungs past the stored targets up
 *  to the highest reached (plus the next one while open), and while open the
 *  rung its active stop sits on. Undefined for older engines. */
export function runnerLadder(
  trade: Pick<FollowedTrade, "takeProfits" | "engineVersion">,
  reached: number,
  open: boolean,
): RunnerLadder | undefined {
  if (!isRunnerTrade(trade)) return undefined;
  const rungs: RunnerLadder["rungs"] = [];
  const last = open ? reached + 1 : reached;
  for (let k = trade.takeProfits.length + 1; k <= last; k++) {
    const price = ladderPrice(trade.takeProfits, k);
    if (Number.isFinite(price)) rungs.push({ k, price });
  }
  return {
    rungs,
    stopRung: open && reached > 0 ? activeStopRung(trade, reached) : null,
  };
}
