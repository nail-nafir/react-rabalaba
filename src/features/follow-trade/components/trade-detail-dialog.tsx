import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMarketData } from "@/services/queries/use-market-data";
import { usePeriodCandles } from "@/services/queries/use-period-candles";
import { normalizeYahooCandles } from "@/core/market/candles";
import {
  activeStopRung,
  computePnl,
  deriveFollowProgress,
} from "@/core/trade/follow-trade-model";
import { computeTradeChartWindow } from "@/features/follow-trade/model/trade-chart-window";
import { LifecycleBadge, TpProgress } from "./follow-status";
import {
  closeMarkerLabel,
  runnerLadder,
  tradeOutcomeLabel,
} from "@/features/follow-trade/model/follow-outcome";
import {
  formatPrice,
  formatRatio,
  formatClock,
} from "@/lib/formatters";
import {
  TradeSetupChart,
  TradeSetupChartSettings,
} from "@/features/trading-plan/components/trade-setup-chart";
import { PercentageChange } from "@/components/shared/percentage-change";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useShareSetup } from "@/features/trading-plan/hooks/use-share-setup";
import { buildTradeResearchContext } from "@/features/chat/terminal-context-builders";
import type { TerminalResearchContext } from "@/features/chat/terminal-context";
import { useAppDispatch } from "@/store/hooks";
import { uiActions } from "@/store/slices/ui-slice";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertCircle,
  Bot,
  Loader2,
  Share2,
  Target,
  RefreshCw,
} from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { SIGNAL_COLORS, PALETTE, SIGNAL_LABEL_KEYS } from "@/constants";

import type { FollowedTrade } from "@/core/trade/follow-trade-model";
import type { TradingPlan, SignalDirection } from "@/types/asset";
import type { ChartMarker } from "@/features/trading-plan/model/trade-setup-model";
import type { ChartShareSnapshot } from "@/features/trading-plan/model/chart-indicators";

const EMPTY_SIBLINGS: FollowedTrade[] = [];

function formatTradeDuration(
  durationMs: number,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  if (!Number.isFinite(durationMs) || durationMs < 60_000) return null;
  const totalMinutes = Math.floor(durationMs / 60_000);
  if (totalMinutes < 60) {
    return t("journal.duration_minute", { count: totalMinutes });
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0
      ? `${t("journal.duration_hour", { count: totalHours })} ${t("journal.duration_minute", { count: remMinutes })}`
      : t("journal.duration_hour", { count: totalHours });
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0
    ? `${t("journal.duration_day", { count: days })} ${t("journal.duration_hour", { count: remHours })}`
    : t("journal.duration_day", { count: days });
}

export interface TradeDetailDialogProps {
  /** Last opened trade, kept while the dialog animates out. */
  trade?: FollowedTrade;
  /** Driven by `/terminal/journal?trade=<id>` (see `useDialogParam`). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Same-batch trade list used to derive a stable, human-readable per-symbol
   * sequence number for the dialog header (e.g. "#3" = 3rd SOL-USD trade by
   * open time). Cosmetic only — the URL/lookup still uses the trade UUID.
   * Omit (or pass empty) to suppress the badge.
   */
  siblings?: FollowedTrade[];
}

/**
 * Reconstructs a `TradingPlan` from the saved FollowedTrade levels.
 * This ensures the chart shows the *running* setup (as-followed),
 * not the current live signal which may have changed.
 */
function buildPlanFromTrade(trade: FollowedTrade): TradingPlan {
  return {
    entry: trade.entryPrice,
    stopLoss: trade.stopLoss,
    takeProfit1: trade.takeProfits[0] ?? Number.NaN,
    takeProfit2: trade.takeProfits[1] ?? Number.NaN,
    takeProfit3: trade.takeProfits[2],
    riskRewardRatio: trade.riskRewardRatio,
  };
}

/**
 * Root and Content stay mounted so Radix can play the exit animation; the body
 * (candles, chart) renders inside Content, so a closed dialog fetches nothing.
 */
export function TradeDetailDialog({
  trade,
  siblings = EMPTY_SIBLINGS,
  open,
  onOpenChange,
}: TradeDetailDialogProps) {
  const handingOffToSensei = useRef(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:w-[calc(100%-2rem)] sm:max-w-4xl max-h-[85vh] ring-0 border border-border text-foreground flex flex-col gap-0 p-0 overflow-hidden"
        onCloseAutoFocus={(event) => {
          if (handingOffToSensei.current) event.preventDefault();
          handingOffToSensei.current = false;
        }}
      >
        {trade && (
          <TradeDetailReadyDialog
            trade={trade}
            siblings={siblings}
            handingOffToSenseiRef={handingOffToSensei}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TradeDetailReadyDialog({
  trade,
  siblings = EMPTY_SIBLINGS,
  handingOffToSenseiRef,
}: Pick<TradeDetailDialogProps, "siblings"> & {
  trade: FollowedTrade;
  handingOffToSenseiRef: { current: boolean };
}) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const [showRibbon, setShowRibbon] = useState(true);
  const [showKeyLevels, setShowKeyLevels] = useState(true);
  const [showEma20, setShowEma20] = useState(false);
  const [showEma50, setShowEma50] = useState(false);
  const [showEma200, setShowEma200] = useState(false);
  const [showBollingerBands, setShowBollingerBands] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRsi, setShowRsi] = useState(false);
  const [showStochRsi, setShowStochRsi] = useState(false);
  const [showZones, setShowZones] = useState(true);
  const [showGrid, setShowGrid] = useState(true);

  const [openedNowMs] = useState(() => Date.now());
  const isClosed = trade.status !== "open";

  const tradeNumber = useMemo(() => {
    if (siblings.length === 0) return null;
    const sameSymbol = siblings.filter((s) => s.symbol === trade.symbol);
    if (sameSymbol.length === 0) return null;
    const sorted = sameSymbol.sort(
      (a, b) =>
        a.followedAt - b.followedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    const idx = sorted.findIndex((s) => s.id === trade.id);
    return idx === -1 ? null : idx + 1;
  }, [siblings, trade.id, trade.symbol]);

  const chartWindow = useMemo(
    () =>
      isClosed && trade.closedAt != null
        ? computeTradeChartWindow(trade.followedAt, trade.closedAt)
        : null,
    [trade, isClosed],
  );
  const liveChart = !isClosed || chartWindow?.live === true;
  const symbols = useMemo(
    () => (liveChart ? [trade.symbol] : []),
    [trade.symbol, liveChart],
  );
  const {
    data: assets,
    isLoading: liveLoading,
    isError: liveError,
    isFetching: liveFetching,
    refetch: refetchLive,
  } = useMarketData(symbols);
  const asset = assets?.[0];
  const {
    data: periodCandles,
    isLoading: periodLoading,
    isError: periodError,
    isFetching: periodFetching,
    refetch: refetchPeriod,
  } = usePeriodCandles(liveChart ? null : trade.symbol, chartWindow);

  const candles = useMemo(
    () =>
      liveChart
        ? asset?.quoteIndicators
          ? normalizeYahooCandles(asset.quoteIndicators, asset.timestamps)
          : []
        : (periodCandles ?? []),
    [liveChart, periodCandles, asset],
  );
  const chartLoading = liveChart ? liveLoading : periodLoading;
  const chartError = liveChart ? liveError : periodError;
  const chartFetching = liveChart ? liveFetching : periodFetching;
  const retryChart = liveChart ? refetchLive : refetchPeriod;

  const tradingPlan = useMemo(() => buildPlanFromTrade(trade), [trade]);
  const livePrice = asset?.price ?? trade.entryPrice;
  const displayPrice = isClosed
    ? (trade.closePrice ?? trade.entryPrice)
    : livePrice;
  const changePercent = isClosed ? 0 : (asset?.changePercent ?? 0);

  const pnl = useMemo(() => {
    return computePnl(trade, displayPrice);
  }, [trade, displayPrice]);

  const progress = useMemo(
    () => deriveFollowProgress(trade, livePrice, candles),
    [candles, livePrice, trade],
  );

  const markers = useMemo<ChartMarker[]>(() => {
    const toSec = (ms: number) => Math.floor(ms / 1000);
    const list: ChartMarker[] = [
      {
        kind: "entry",
        timestamp: toSec(trade.followedAt),
        price: trade.entryPrice,
      },
    ];
    if (isClosed && trade.closedAt != null && trade.closePrice != null) {
      const r = computePnl(trade, trade.closePrice).r;
      const outcome = r > 0 ? "profit" : r < 0 ? "loss" : "flat";
      list.push({
        kind: "close",
        timestamp: toSec(trade.closedAt),
        price: trade.closePrice,
        outcome,
        label: closeMarkerLabel(
          t,
          progress.exitReason,
          progress.tpReached,
          activeStopRung(trade, progress.tpReached),
        ),
      });
    }
    return list;
  }, [trade, isClosed, progress, t]);

  const runner = useMemo(
    () => runnerLadder(trade, progress.rungReached, !isClosed),
    [trade, progress.rungReached, isClosed],
  );

  const pnlTone = pnl.r > 0 ? "profit" : pnl.r < 0 ? "loss" : "flat";
  const pnlColor =
    pnlTone === "profit"
      ? PALETTE.positive
      : pnlTone === "loss"
        ? PALETTE.negative
        : PALETTE.neutral;
  const sign = (v: number) => (v >= 0 ? "+" : "");

  const researchContext = useMemo<TerminalResearchContext>(
    () =>
      buildTradeResearchContext({
        trade,
        asset: isClosed ? undefined : asset,
        candles,
        tradingPlan,
        price: displayPrice,
        changePercent,
        pnl,
        progress,
      }),
    [
      asset,
      candles,
      changePercent,
      displayPrice,
      isClosed,
      pnl,
      progress,
      trade,
      tradingPlan,
    ],
  );

  const handleAskSensei = () => {
    handingOffToSenseiRef.current = true;
    dispatch(uiActions.openResearchCopilot(researchContext));
  };

  const { isSharing, shareSetup } = useShareSetup();
  const chartSnapshotRef = useRef<ChartShareSnapshot | null>(null);

  const handleShare = () => {
    const snap = chartSnapshotRef.current;
    shareSetup({
      symbol: trade.symbol,
      name: trade.name,
      signal: trade.signal,
      trend:
        trade.trendAtEntry ??
        asset?.outlook?.trend ??
        trade.higherTimeframeTrend,
      strength: trade.strengthAtEntry ?? 0,
      grade: trade.grade,
      currentPrice: displayPrice,
      changePercent: isClosed ? undefined : changePercent,
      assetType: trade.assetType,
      candles,
      tradingPlan,
      isPosition: true,
      closed: isClosed,
      closeReason: isClosed
        ? tradeOutcomeLabel(
            t,
            progress.exitReason,
            progress.tpSecured,
            progress.tpTotal,
            pnlTone,
            progress.runner,
          ).toUpperCase()
        : undefined,
      entryPrice: trade.entryPrice,
      pnlPct: pnl.pct,
      pnlR: pnl.r,
      markers,
      runner,
      timeframe: snap?.timeframe,
      viewport: snap ? { start: snap.start, span: snap.span } : undefined,
      showRibbon,
      showKeyLevels,
      showEma20,
      showEma50,
      showEma200,
      showBollingerBands,
      showVolume,
      showRsi,
      showStochRsi,
      showZones,
      showGrid,
    });
  };

  const signal: SignalDirection = trade.signal;
  const formatTradeDate = (timestamp: number) => {
    const dayLabel = new Intl.DateTimeFormat(i18n.language, {
      day: "numeric",
      month: "long",
    }).format(timestamp);
    return `${dayLabel}, ${formatClock(timestamp / 1000)}`;
  };
  const formattedFollowedDate = formatTradeDate(trade.followedAt);
  const formattedClosedDate = trade.closedAt
    ? formatTradeDate(trade.closedAt)
    : null;
  const durationLabel = formatTradeDuration(
    (isClosed && trade.closedAt != null ? trade.closedAt : openedNowMs) -
      trade.followedAt,
    t,
  );
  const planTitle = isClosed ? (
    t("dialog.execution_summary")
  ) : (
    <span className="inline-flex items-center gap-1.5 text-foreground">
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full bg-emerald-500"
      />
      <span>{t("journal.open_position")}</span>
    </span>
  );

  const executionFooter = (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] tabular-nums">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-muted-foreground">
            {t("journal.datetime_entry")}
          </span>
          <span className="font-semibold text-foreground">
            {formattedFollowedDate}
          </span>
        </span>
        {formattedClosedDate && (
          <>
            <span aria-hidden="true" className="text-muted-foreground/40">
              •
            </span>
            <span className="inline-flex items-baseline gap-1.5">
              <span className="text-muted-foreground">
                {t("journal.datetime_closed")}
              </span>
              <span className="font-semibold text-foreground">
                {formattedClosedDate}
              </span>
            </span>
          </>
        )}
      </div>
      {durationLabel && (
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-muted-foreground">
            {t("journal.duration_label")}
          </span>
          <span className="font-semibold text-foreground">{durationLabel}</span>
        </span>
      )}
    </div>
  );

  return (
    <>
      <DialogHeader className="shrink-0 bg-popover px-4 pt-4 pb-0">
        {/* Row 1: Identity left (clear of Close X) */}
        <div className="flex items-start justify-between gap-3 pr-8">
          <div className="min-w-0">
            <DialogTitle className="flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight text-foreground">
              <span>{trade.symbol}</span>
              <Badge
                variant="outline"
                className={cn(
                  "rounded-md text-[10px] font-bold uppercase tracking-wider",
                  SIGNAL_COLORS[trade.signal].bg,
                  SIGNAL_COLORS[trade.signal].text,
                  SIGNAL_COLORS[trade.signal].border,
                )}
              >
                {t(SIGNAL_LABEL_KEYS[trade.signal])}
              </Badge>
              {tradeNumber !== null && (
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-md text-[10px] font-bold uppercase tracking-wider",
                    SIGNAL_COLORS.neutral.bg,
                    SIGNAL_COLORS.neutral.text,
                    SIGNAL_COLORS.neutral.border,
                  )}
                >
                  #{tradeNumber}
                </Badge>
              )}
              <LifecycleBadge open={progress.lifecycle === "open"} />
            </DialogTitle>
            <DialogDescription className="mt-0.5 truncate text-xs text-muted-foreground">
              {trade.name} ·{" "}
              {t(`common.asset_types.${trade.assetType.replaceAll("-", "_")}`)}
            </DialogDescription>
          </div>
        </div>

        {/* Row 2: Hero Price anchored LEFT, Hero PnL + TP progress prominent RIGHT (ZERO meta-badge row) */}
        {chartLoading && !isClosed ? (
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="flex min-w-0 items-end gap-2.5">
              <Skeleton className="h-8 w-32 max-w-full" />
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-3 w-12" />
            </div>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div className="flex min-w-0 items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl wrap-break-word">
                {formatPrice(displayPrice, trade.assetType)}
              </span>
              {isClosed ? (
                <span className="text-xs font-medium text-muted-foreground">
                  {t("journal.close_price")}
                </span>
              ) : (
                <PercentageChange
                  value={changePercent}
                  className="text-sm font-semibold"
                />
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {(progress.tpTotal > 0 || progress.slHit) && (
                <div className="flex items-center gap-1">
                  <TpProgress
                    reached={progress.tpReached}
                    secured={progress.tpSecured}
                    total={progress.tpTotal}
                    runner={progress.runner}
                    exitReason={progress.exitReason}
                    pnlTone={pnlTone}
                    isClosed={progress.lifecycle !== "open"}
                    size="sm"
                    variant="badge"
                    showJourney
                  />
                </div>
              )}
              <div className="text-right leading-tight tabular-nums">
                <div className={cn("text-xl font-bold", pnlColor.textStrong)}>
                  {sign(pnl.pct)}
                  {pnl.pct.toFixed(2)}%
                </div>
                <div className={cn("text-xs font-semibold", pnlColor.textStrong)}>
                  {sign(pnl.r)}
                  {formatRatio(pnl.r)}R
                </div>
              </div>
            </div>
          </div>
        )}

        <Separator className="mt-3" />
      </DialogHeader>

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {chartLoading ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            {t("dialog.loading")}
          </div>
        ) : chartError && candles.length === 0 ? (
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <AlertCircle aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("common.load_error_title")}</EmptyTitle>
              <EmptyDescription>
                {t("common.load_error_description")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="lg"
                onClick={() => {
                  if (retryChart) void retryChart();
                }}
                disabled={chartFetching || !retryChart}
                aria-busy={chartFetching}
              >
                <RefreshCw data-icon="inline-start" />
                {t("common.retry")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : candles.length > 0 ? (
          <TradeSetupChart
            candles={candles}
            plan={tradingPlan}
            signal={signal}
            assetType={trade.assetType}
            currentPrice={displayPrice}
            markers={markers}
            runner={runner}
            planTitle={planTitle}
            planFooter={executionFooter}
            showRibbon={showRibbon}
            onShowRibbonChange={setShowRibbon}
            showKeyLevels={showKeyLevels}
            onShowKeyLevelsChange={setShowKeyLevels}
            showVolume={showVolume}
            onShowVolumeChange={setShowVolume}
            showRsi={showRsi}
            onShowRsiChange={setShowRsi}
            showStochRsi={showStochRsi}
            onShowStochRsiChange={setShowStochRsi}
            snapshotRef={chartSnapshotRef}
            actions={
              <>
                <DialogClose asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={handleAskSensei}
                    aria-label={t("chat.ask_sensei")}
                    title={t("chat.ask_sensei")}
                    className="size-11 cursor-pointer sm:size-7"
                  >
                    <Bot className="size-3.5" aria-hidden="true" />
                  </Button>
                </DialogClose>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleShare}
                  disabled={isSharing || chartLoading || candles.length === 0}
                  title={t("dialog.share")}
                  aria-label={t("dialog.share")}
                  className="size-11 cursor-pointer sm:size-7"
                >
                  {isSharing ? (
                    <Loader2
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Share2 className="size-3.5" aria-hidden="true" />
                  )}
                </Button>
              </>
            }
            settings={
              <TradeSetupChartSettings
                showRibbon={showRibbon}
                onShowRibbonChange={setShowRibbon}
                showKeyLevels={showKeyLevels}
                onShowKeyLevelsChange={setShowKeyLevels}
                showEma20={showEma20}
                onShowEma20Change={setShowEma20}
                showEma50={showEma50}
                onShowEma50Change={setShowEma50}
                showEma200={showEma200}
                onShowEma200Change={setShowEma200}
                showBollingerBands={showBollingerBands}
                onShowBollingerBandsChange={setShowBollingerBands}
                showVolume={showVolume}
                onShowVolumeChange={setShowVolume}
                showRsi={showRsi}
                onShowRsiChange={setShowRsi}
                showStochRsi={showStochRsi}
                onShowStochRsiChange={setShowStochRsi}
                showZones={showZones}
                onShowZonesChange={setShowZones}
                showGrid={showGrid}
                onShowGridChange={setShowGrid}
              />
            }
            showEma20={showEma20}
            showEma50={showEma50}
            showEma200={showEma200}
            showBollingerBands={showBollingerBands}
            showZones={showZones}
            showGrid={showGrid}
          />
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Target aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("dialog.not_enough_data")}</EmptyTitle>
              <EmptyDescription>
                {t("dialog.not_enough_data_desc")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </>
  );
}
