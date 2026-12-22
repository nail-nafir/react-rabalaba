import { useTranslation } from "react-i18next";
import { useMemo, useRef, useState } from "react";
import { formatPrice } from "@/lib/formatters";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useFavorites } from "@/features/market/hooks/use-favorites";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { toast } from "sonner";
import { useAssetBacktest } from "../hooks/use-asset-backtest";
import { calibrateConfidence } from "@/core/engine/calibration";
import { fightsBenchmark } from "@/core/engine/benchmark-derate";
import {
  isNeutralFlow,
  supportsAccumulation,
} from "@/core/engine/accumulation";
import { enrichAsset } from "@/core/engine/enrichment";
import { applySignalEpisode } from "@/core/automation/signal-episode";
import { SIGNAL_EPISODE_STATES_QUERY_KEY } from "@/features/market/hooks/use-signal-episode-states";
import { resolveAnalysisText } from "@/lib/analysis-text";
import { normalizeYahooCandles } from "@/core/market/candles";
import { TradeSetupChart, TradeSetupChartSettings } from "./trade-setup-chart";
import {
  computeChartStats,
  isHourlyCandleSeries,
  resampleChartTimeframe,
  type ChartShareSnapshot,
  type ChartTimeframe,
} from "../model/chart-indicators";
import { TrendIndicator } from "@/components/shared/trend-indicator";
import { useShareSetup } from "../hooks/use-share-setup";
import { buildAssetResearchContext } from "@/features/chat/terminal-context-builders";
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
import { useMarketData } from "@/services/queries/use-market-data";
import { useCryptoContext } from "@/services/queries/use-crypto-context";
import { useIdxContext } from "@/services/queries/use-idx-context";
import { useUsContext } from "@/services/queries/use-us-context";
import { useCryptoDominance } from "@/services/queries/use-crypto-dominance";
import { useMarketContexts } from "@/services/queries/use-market-context";
import { useSectorRotation } from "@/services/queries/use-sector-rotation";
import { useFundamentals } from "@/services/queries/use-fundamentals";
import { useMacroContext } from "@/services/queries/use-macro-context";
import {
  useBtcEtfSummary,
  useCotPositions,
  useCryptoDerivatives,
  useCryptoSentiment,
  useUpcomingHighImpactEvents,
} from "@/services/queries/use-market-intelligence";
import {
  findCryptoDerivative,
  isEarningsSoon,
} from "@/features/market/model/market-intelligence";
import {
  EIDO_SYMBOL,
  IDX_BENCHMARK_SYMBOL,
  LQ45_SYMBOL,
} from "@/constants/idx";
import {
  DXY_SYMBOL,
  US10Y_SYMBOL,
  US_BENCHMARK_SYMBOL,
  VIX_SYMBOL,
} from "@/constants/us";
import { EventRiskBadge } from "./macro-context";
import { BacktestPerformancePanel } from "./backtest-performance-panel";
import { DayRangeCard } from "./day-range-card";
import {
  CotPositionCard,
  EarningsSoonBadge,
  PerpDerivativesCard,
} from "./asset-intelligence-cards";
import {
  CotOverviewCard,
  CryptoMajorPerpsCard,
  CryptoSentimentCycleCard,
  CryptoSpotLiquidityCard,
  GlobalMacroAgendaCard,
  IdxExecutionRulesCard,
  IdxForeignFlowCard,
  IdxMacroPressureCard,
  UsMacroCard,
} from "./dialog-radar-cards";
import { SectorRotationCard } from "./sector-rotation-card";
import { CardSourceFooter } from "./card-source-footer";
import { useQueryClient } from "@tanstack/react-query";
import { PercentageChange } from "@/components/shared/percentage-change";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryScoreChart } from "@/components/charts/category-score-chart";
import { Badge } from "@/components/ui/badge";
import {
  SIGNAL_LABEL_KEYS,
  SIGNAL_COLORS,
  ACCUMULATION_LABEL_KEYS,
  INDICATOR_STATUS_COLORS,
  PALETTE,
  BADGE,
  badgeClass,
  type IndicatorStatus,
} from "@/constants";
import { cn } from "@/lib/utils";
import { LicenseAccessDialog } from "@/components/shared/license-access-dialog";
import {
  Target,
  AlertCircle,
  TrendingUp,
  Gauge,
  Activity,
  Bot,
  Loader2,
  Star,
  Share2,
  RefreshCw,
} from "lucide-react";
import type { AssetType } from "@/types/asset";
import type { JournalSignalStateRow } from "@/types/journal";
import type { SuppressedReason } from "@/types/engine";

const SUPPRESSED_REASON_KEYS: Record<SuppressedReason, string> = {
  countertrend: "dialog.suppressed_reason_countertrend",
  trend: "dialog.suppressed_reason_countertrend",
  chop: "dialog.suppressed_reason_chop",
  history: "dialog.suppressed_reason_history",
  cost: "dialog.suppressed_reason_cost",
};

const STANDARD_BADGE_CLASS =
  "rounded-md text-[10px] font-bold uppercase tracking-wider";

function AssetDetailErrorContent({
  onRetry,
  isRetrying,
}: {
  onRetry: () => void;
  isRetrying: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="grid min-h-0 gap-4 overflow-y-auto p-4">
      <DialogHeader>
        <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
          {t("common.load_error_title")}
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground leading-relaxed mt-1">
          {t("common.load_error_description")}
        </DialogDescription>
      </DialogHeader>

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
            type="button"
            size="lg"
            onClick={onRetry}
            disabled={isRetrying}
            aria-busy={isRetrying}
          >
            <RefreshCw data-icon="inline-start" />
            {t("common.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}

interface AssetDetailDialogProps {
  /** Last opened symbol, kept while the dialog animates out. */
  symbol?: string;
  signalState?: JournalSignalStateRow;
  signalStateAvailable: boolean;
  signalStateFetching: boolean;
  /** Driven by `/terminal/market?symbol=<SYMBOL>` (see `useDialogParam`). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Root and Content stay mounted so Radix can play the exit animation; the body
 * (queries, chart) renders inside Content, so a closed dialog fetches nothing.
 */
export function AssetDetailDialog({
  open,
  onOpenChange,
  symbol,
  ...content
}: AssetDetailDialogProps) {
  // Sensei only gets this asset through its button, never on open.
  const handingOffToSensei = useRef(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:w-[calc(100%-2rem)] sm:max-w-4xl max-h-[85vh] ring-0 border border-border text-foreground flex flex-col gap-0 p-0 overflow-hidden"
        onCloseAutoFocus={(event) => {
          if (handingOffToSensei.current) event.preventDefault();
          handingOffToSensei.current = false;
        }}
      >
        {symbol && (
          <AssetDetailDialogContent
            symbol={symbol}
            handingOffToSenseiRef={handingOffToSensei}
            {...content}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssetDetailDialogContent({
  symbol,
  signalState,
  signalStateAvailable,
  signalStateFetching,
  handingOffToSenseiRef,
}: Omit<AssetDetailDialogProps, "open" | "onOpenChange" | "symbol"> & {
  symbol: string;
  handingOffToSenseiRef: { current: boolean };
}) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const { hasAccess } = usePremiumAccess();

  const querySymbol = symbol;

  const { favoriteSymbols, addSymbol, removeSymbol } = useFavorites();
  const isStarred = querySymbol ? favoriteSymbols.includes(querySymbol) : false;

  const {
    data: assets,
    dataUpdatedAt,
    isLoading: chartLoading,
    isFetching: chartFetching,
    refetch: refetchMarket,
  } = useMarketData(querySymbol ? [querySymbol] : []);
  const asset = assets?.[0];

  const { data: marketContext } = useCryptoContext();
  const { data: idxContext } = useIdxContext();
  const { data: usContext } = useUsContext();
  const { data: fundamentals } = useFundamentals(
    asset?.symbol,
    asset?.assetType,
  );
  const macro = useMacroContext(asset);
  const [openAccordions, setOpenAccordions] = useState<string[]>([]);
  const isContextOpen = openAccordions.includes("context");
  const assetType = asset?.assetType;

  const { data: perpData, isLoading: perpLoading } = useCryptoDerivatives(
    assetType === "crypto",
  );
  const { data: cotData, isLoading: cotLoading } = useCotPositions(
    assetType === "commodity" || assetType === "forex",
  );
  const { events: upcomingEvents, isLoading: eventsLoading } =
    useUpcomingHighImpactEvents(macro.now, { limit: 3 });

  const radarQuoteSymbols = useMemo(() => {
    if (!isContextOpen || !assetType) return [];
    const symbols: string[] = [US10Y_SYMBOL, VIX_SYMBOL];
    if (assetType === "id-stock") {
      symbols.push(EIDO_SYMBOL, LQ45_SYMBOL, IDX_BENCHMARK_SYMBOL);
    } else if (assetType === "us-stock") {
      symbols.push(DXY_SYMBOL, US_BENCHMARK_SYMBOL);
    } else if (assetType === "commodity" || assetType === "forex") {
      symbols.push(DXY_SYMBOL);
    }
    return symbols;
  }, [assetType, isContextOpen]);

  const { data: radarQuotes, isLoading: radarQuotesLoading } =
    useMarketData(radarQuoteSymbols);
  const radarBySymbol = useMemo(
    () => new Map(radarQuotes.map((item) => [item.symbol, item])),
    [radarQuotes],
  );

  const { summary: btcEtf, isLoading: etfLoading } = useBtcEtfSummary(
    isContextOpen && assetType === "crypto",
  );
  const { data: cryptoSentiment, isLoading: sentimentLoading } =
    useCryptoSentiment(isContextOpen && assetType === "crypto");
  const { data: dominance } = useCryptoDominance(
    isContextOpen && assetType === "crypto",
  );
  const { data: marketContexts } = useMarketContexts(
    isContextOpen && assetType === "id-stock",
  );
  const sectorMarket =
    assetType === "us-stock"
      ? "us"
      : assetType === "id-stock"
        ? "id"
        : null;
  const { data: sectorRows, isLoading: sectorLoading } = useSectorRotation(
    sectorMarket,
    isContextOpen && sectorMarket !== null,
  );

  const cotCommodities = useMemo(
    () => (cotData?.items ?? []).filter((item) => item.group === "managed_money"),
    [cotData],
  );
  const cotForex = useMemo(
    () => (cotData?.items ?? []).filter((item) => item.group === "leveraged_funds"),
    [cotData],
  );

  const perpMetric = useMemo(
    () =>
      assetType === "crypto"
        ? findCryptoDerivative(perpData?.items, asset?.symbol)
        : null,
    [asset, assetType, perpData],
  );
  const cotMetric = useMemo(
    () =>
      assetType === "commodity" || assetType === "forex"
        ? (cotData?.items.find((item) => item.symbol === asset?.symbol) ?? null)
        : null,
    [asset, assetType, cotData],
  );
  const queryClient = useQueryClient();
  const enriched = useMemo(
    () =>
      asset
        ? applySignalEpisode(
            enrichAsset(asset, {
              cryptoContext: marketContext ?? undefined,
              idxContext: idxContext ?? undefined,
              usContext: usContext ?? undefined,
              dailyCandles: macro.dailyCandles,
              fundamentals: fundamentals ?? undefined,
            }),
            signalState,
            signalStateAvailable,
          )
        : undefined,
    [
      asset,
      marketContext,
      idxContext,
      usContext,
      macro.dailyCandles,
      fundamentals,
      signalState,
      signalStateAvailable,
    ],
  );
  const outlook = enriched?.outlook ?? undefined;
  const accumulation = enriched?.accumulation;
  const relativeStrength = enriched?.relativeStrength;
  const assetFundamentals = enriched?.fundamentals;
  const tradingPlan = enriched?.tradingPlan;
  const signalStatus = enriched?.signalStatus;

  const candles = useMemo(
    () =>
      asset?.quoteIndicators
        ? normalizeYahooCandles(asset.quoteIndicators, asset.timestamps)
        : [],
    [asset],
  );

  const {
    data: backtest,
    isLoading: backtestLoading,
    isFetching: backtestFetching,
    isError: backtestError,
    refetch: retryBacktest,
  } = useAssetBacktest(asset, candles, dataUpdatedAt);

  const calibration = useMemo(() => {
    const technical = asset?.outlook;
    if (!backtest || !technical || technical.signal === "neutral") return null;
    return calibrateConfidence(backtest, technical.tier, technical.regime);
  }, [backtest, asset]);

  const currentPrice = asset?.price ?? 0;
  const changePercent = asset?.changePercent ?? 0;
  const chartStats = useMemo(
    () => computeChartStats(candles, currentPrice),
    [candles, currentPrice],
  );

  const [chartTf, setChartTf] = useState<ChartTimeframe>("1h");
  const hourlySeries = useMemo(() => isHourlyCandleSeries(candles), [candles]);
  const effectiveTf: ChartTimeframe = hourlySeries ? chartTf : "1h";
  const researchContext = useMemo<TerminalResearchContext | null>(() => {
    if (!enriched) return null;
    return buildAssetResearchContext({
      asset: enriched,
      signalStatus,
      candles: resampleChartTimeframe(candles, effectiveTf),
      chartTimeframe: hourlySeries ? effectiveTf : undefined,
      backtest,
      marketContext: {
        crypto: marketContext,
        idx: idxContext,
        us: usContext,
      },
      macro,
    });
  }, [
    backtest,
    candles,
    effectiveTf,
    hourlySeries,
    enriched,
    idxContext,
    macro,
    marketContext,
    signalStatus,
    usContext,
  ]);

  const { isSharing, shareSetup } = useShareSetup();
  const chartSnapshotRef = useRef<ChartShareSnapshot | null>(null);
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

  const handleShare = () => {
    if (!outlook || !tradingPlan || !asset || !querySymbol) return;
    const snap = chartSnapshotRef.current;
    shareSetup({
      symbol: querySymbol,
      name: asset.name,
      signal: outlook.signal,
      trend: outlook.trend,
      strength: outlook.strength,
      grade: outlook.tier,
      currentPrice,
      changePercent,
      assetType: asset.assetType,
      candles,
      tradingPlan,
      timeframe: snap?.timeframe ?? effectiveTf,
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

  const handleAskSensei = () => {
    if (researchContext) {
      handingOffToSenseiRef.current = true;
      dispatch(uiActions.openResearchCopilot(researchContext));
    }
  };

  if (!chartLoading && !asset) {
    return (
      <AssetDetailErrorContent
        onRetry={() => void refetchMarket()}
        isRetrying={chartFetching}
      />
    );
  }

  const benchmarkNarrative =
    outlook && outlook.signal !== "neutral"
      ? asset?.assetType === "crypto" && marketContext
        ? {
            title: t("dialog.crypto_context"),
            text: t("dialog.crypto_context_desc", {
              riskState: t(
                marketContext.riskState === "risk_off"
                  ? "dialog.crypto_risk_off"
                  : marketContext.riskState === "risk_on"
                    ? "dialog.crypto_risk_on"
                    : "dialog.crypto_risk_neutral",
              ),
              score: marketContext.btcDirectionScore.toFixed(2),
              flow: t(
                marketContext.riskState === "risk_off"
                  ? "dialog.crypto_flow_risk_off"
                  : "dialog.crypto_flow_risk_on",
              ),
              signal: t(SIGNAL_LABEL_KEYS[outlook.signal]),
              alignment: t(
                fightsBenchmark(outlook.signal, marketContext.riskState)
                  ? "dialog.crypto_fighting"
                  : "dialog.crypto_aligned",
              ),
            }),
          }
        : asset?.assetType === "id-stock" && idxContext
          ? {
              title: t("dialog.idx_context"),
              text: t("dialog.idx_context_desc", {
                riskState: t(
                  idxContext.riskState === "risk_off"
                    ? "dialog.idx_risk_off"
                    : idxContext.riskState === "risk_on"
                      ? "dialog.idx_risk_on"
                      : "dialog.idx_risk_neutral",
                ),
                score: idxContext.ihsgDirectionScore.toFixed(2),
                rupiahTrend: t(
                  idxContext.usdIdrTrend === "bullish"
                    ? "dialog.idx_rupiah_weakening"
                    : idxContext.usdIdrTrend === "bearish"
                      ? "dialog.idx_rupiah_strengthening"
                      : "dialog.idx_rupiah_stable",
                ),
                signal: t(SIGNAL_LABEL_KEYS[outlook.signal]),
                alignment: t(
                  fightsBenchmark(outlook.signal, idxContext.riskState)
                    ? "dialog.idx_fighting"
                    : "dialog.idx_aligned",
                ),
              }),
            }
          : asset?.assetType === "us-stock" && usContext
            ? {
                title: t("dialog.us_context"),
                text: t("dialog.us_context_desc", {
                  riskState: t(
                    usContext.riskState === "risk_off"
                      ? "dialog.us_risk_off"
                      : usContext.riskState === "risk_on"
                        ? "dialog.us_risk_on"
                        : "dialog.us_risk_neutral",
                  ),
                  score: usContext.spxDirectionScore.toFixed(2),
                  vix:
                    typeof usContext.vixLevel === "number"
                      ? `, VIX ${usContext.vixLevel.toFixed(1)}`
                      : "",
                  signal: t(SIGNAL_LABEL_KEYS[outlook.signal]),
                  alignment: t(
                    fightsBenchmark(outlook.signal, usContext.riskState)
                      ? "dialog.us_fighting"
                      : "dialog.us_aligned",
                  ),
                }),
              }
            : null
      : null;

  const earningsSoon = isEarningsSoon(
    assetFundamentals?.nextEarningsMs,
    macro.now,
  );
  const hasAccumulation = Boolean(
    accumulation && asset && supportsAccumulation(asset.assetType),
  );
  const hasFlowSection = Boolean(hasAccumulation && accumulation);
  const hasRelativeSection = Boolean(relativeStrength || benchmarkNarrative);
  const hasContext = Boolean(asset);
  const backtestWinRatePct =
    backtest && backtest.trades > 0
      ? Math.round(Math.min(1, Math.max(0, backtest.winRate)) * 100)
      : null;

  const rsiBadgeClass = outlook
    ? outlook.indicators.rsi > 70
      ? badgeClass(BADGE.negative)
      : outlook.indicators.rsi < 30
        ? badgeClass(BADGE.positive)
        : badgeClass(BADGE.neutral)
    : badgeClass(BADGE.neutral);

  return (
    <>
      <DialogHeader className="shrink-0 bg-popover px-4 pt-4 pb-0">
        {/* Row 1: Pure asset identity + signal badges left (clear of Close X right) */}
        <div className="min-w-0 pr-8">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight text-foreground">
            <span>{querySymbol}</span>
            {outlook && (
              <Badge
                variant="outline"
                className={cn(
                  STANDARD_BADGE_CLASS,
                  SIGNAL_COLORS[outlook.signal].bg,
                  SIGNAL_COLORS[outlook.signal].text,
                  SIGNAL_COLORS[outlook.signal].border,
                )}
              >
                {t(
                  signalStatus === "unavailable"
                    ? "dialog.signal_unavailable"
                    : SIGNAL_LABEL_KEYS[outlook.signal],
                )}
              </Badge>
            )}
            {earningsSoon && assetFundamentals?.nextEarningsMs && (
              <EarningsSoonBadge
                nextEarningsMs={assetFundamentals.nextEarningsMs}
              />
            )}
          </DialogTitle>
          <DialogDescription className="mt-0.5 truncate text-xs text-muted-foreground">
            {asset
              ? `${asset.name} · ${t(`common.asset_types.${asset.assetType.replaceAll("-", "_")}`)}`
              : t("dialog.market_loading_desc")}
          </DialogDescription>
        </div>

        {/* Row 2: Clean sans Price LEFT, Iconless Trend badge + icon-only Favorite star RIGHT */}
        {chartLoading ? (
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="flex min-w-0 items-end gap-2.5">
              <Skeleton className="h-8 w-32 max-w-full" />
              <Skeleton className="h-4 w-16 shrink-0" />
            </div>
            <Skeleton className="h-5 w-20 shrink-0 rounded-md" />
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex min-w-0 items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl wrap-break-word">
                {formatPrice(currentPrice, asset?.assetType)}
              </span>
              <PercentageChange
                value={changePercent}
                className="text-sm font-semibold"
              />
            </div>

            {outlook && (
              <div className="ml-auto flex shrink-0 items-center">
                <TrendIndicator trend={outlook.trend} variant="badge" />
              </div>
            )}
          </div>
        )}

        <Separator className="mt-3" />
      </DialogHeader>

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {chartLoading ? (
          <div
            role="status"
            className="flex items-center justify-center py-20 gap-2 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            {t("dialog.loading")}
          </div>
        ) : outlook ? (
          <div className="space-y-4">
            {/* 1. TradingView-Style Chart + 1-Row Execution Strip + 1-Line Market Stats */}
            <div className="space-y-3">
              {asset && candles.length > 0 ? (
                <TradeSetupChart
                  candles={candles}
                  plan={outlook.signal !== "neutral" ? tradingPlan : null}
                  signal={outlook.signal}
                  assetType={asset.assetType}
                  currentPrice={currentPrice}
                  timeframe={chartTf}
                  onTimeframeChange={setChartTf}
                  showRibbon={showRibbon}
                  onShowRibbonChange={setShowRibbon}
                  showKeyLevels={showKeyLevels}
                  onShowKeyLevelsChange={setShowKeyLevels}
                  showEma20={showEma20}
                  showEma50={showEma50}
                  showEma200={showEma200}
                  showBollingerBands={showBollingerBands}
                  showVolume={showVolume}
                  onShowVolumeChange={setShowVolume}
                  showRsi={showRsi}
                  onShowRsiChange={setShowRsi}
                  showStochRsi={showStochRsi}
                  onShowStochRsiChange={setShowStochRsi}
                  showZones={showZones}
                  showGrid={showGrid}
                  snapshotRef={chartSnapshotRef}
                  actions={
                    <>
                      {hasAccess ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => {
                            if (isStarred) {
                              removeSymbol(querySymbol);
                              toast.success(
                                t("toasts.market.favorite_removed"),
                              );
                            } else {
                              addSymbol(querySymbol);
                              toast.success(t("toasts.market.favorite_added"));
                            }
                          }}
                          aria-pressed={isStarred}
                          aria-label={t(
                            isStarred
                              ? "dialog.favorite_remove_label"
                              : "dialog.favorite_add_label",
                          )}
                          title={t(
                            isStarred
                              ? "dialog.favorite_remove_label"
                              : "dialog.favorite_add_label",
                          )}
                          className={cn(
                            "size-11 cursor-pointer sm:size-7",
                            isStarred &&
                              "text-amber-500 hover:bg-amber-500/10 hover:text-amber-500",
                          )}
                        >
                          <Star
                            aria-hidden="true"
                            className={cn(
                              "size-3.5",
                              isStarred && "fill-amber-500 text-amber-500",
                            )}
                          />
                        </Button>
                      ) : (
                        <LicenseAccessDialog
                          trigger={
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("dialog.favorite_add_label")}
                              title={t("dialog.favorite_add_label")}
                              className="size-11 cursor-pointer sm:size-7"
                            >
                              <Star className="size-3.5" aria-hidden="true" />
                            </Button>
                          }
                        />
                      )}
                      {researchContext && (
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
                      )}
                      {tradingPlan && outlook.signal !== "neutral" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={handleShare}
                          disabled={isSharing}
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
                      )}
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
                />
              ) : (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Target aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>{t("dialog.no_setup")}</EmptyTitle>
                    <EmptyDescription>
                      {t("dialog.no_setup_desc")}
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}

              {(outlook.signal === "neutral" || !tradingPlan || !asset) &&
                candles.length > 0 &&
                (signalStatus === "unavailable" ? (
                  <Card
                    size="sm"
                    className="ring-0 border border-border bg-muted/50"
                  >
                    <Empty role="alert">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <AlertCircle aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>
                          {t("dialog.signal_unavailable")}
                        </EmptyTitle>
                        <EmptyDescription>
                          {t("dialog.signal_unavailable_note")}
                        </EmptyDescription>
                      </EmptyHeader>
                      <EmptyContent>
                        <Button
                          type="button"
                          size="sm"
                          disabled={signalStateFetching}
                          aria-busy={signalStateFetching}
                          onClick={() => {
                            void Promise.all([
                              queryClient.invalidateQueries({
                                queryKey: SIGNAL_EPISODE_STATES_QUERY_KEY,
                              }),
                              queryClient.invalidateQueries({
                                queryKey: ["journal-trades"],
                              }),
                            ]);
                          }}
                        >
                          <RefreshCw data-icon="inline-start" />
                          {t("common.retry")}
                        </Button>
                      </EmptyContent>
                    </Empty>
                  </Card>
                ) : signalStatus === "pending" || signalStatus === "blocked" ? (
                  <Card
                    size="sm"
                    className="gap-1 ring-0 border border-border bg-muted/50 px-4 py-3"
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                      {t("dialog.no_setup")}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t(`dialog.signal_${signalStatus}_note`)}
                    </p>
                  </Card>
                ) : outlook.suppressed ? (
                  <Card
                    size="sm"
                    className="gap-1.5 ring-0 border border-amber-500/30 bg-amber-500/10 px-4 py-3"
                  >
                    <div>
                      <Badge
                        variant="outline"
                        className={cn(
                          STANDARD_BADGE_CLASS,
                          badgeClass(BADGE.warning),
                        )}
                      >
                        {t("dialog.suppressed_badge")}
                      </Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-amber-700/90 dark:text-amber-300/90">
                      {t("dialog.suppressed_note", {
                        tier: outlook.tier,
                        reason: t(
                          SUPPRESSED_REASON_KEYS[
                            outlook.suppressedReason ?? "countertrend"
                          ],
                        ),
                      })}
                    </p>
                  </Card>
                ) : (
                  <Card
                    size="sm"
                    className="flex-row flex-wrap items-center justify-between gap-2 ring-0 border border-border bg-muted/50 px-4 py-2.5 text-xs text-muted-foreground"
                  >
                    <span className="font-semibold text-foreground">
                      {t("dialog.no_setup")}
                    </span>
                    <span>{t("dialog.no_setup_desc")}</span>
                  </Card>
                ))}
            </div>

            {/* 2. Per-Section Shadcn Accordion (px-4 inside Trigger/Content keeps card ring-1 unclipped on all 4 sides) */}
            <Accordion
              type="multiple"
              value={openAccordions}
              onValueChange={setOpenAccordions}
              className="space-y-3"
            >
              {/* Accordion 1: Skor Pendukung & Analisis */}
              <Card className="gap-0 ring-0 border border-border bg-muted/50 py-0">
                <AccordionItem value="score" className="border-none">
                  <AccordionTrigger className="items-center gap-2 px-4 py-3.5 hover:no-underline cursor-pointer">
                    <div className="flex flex-1 items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t("dialog.decision_support")}
                      </span>
                      {outlook.signal !== "neutral" && (
                        <Badge
                          variant="outline"
                          className={cn(
                            STANDARD_BADGE_CLASS,
                            "tabular-nums",
                            SIGNAL_COLORS[outlook.signal].bg,
                            SIGNAL_COLORS[outlook.signal].text,
                            SIGNAL_COLORS[outlook.signal].border,
                          )}
                        >
                          {Math.round(outlook.strength)}% ·{" "}
                          {t("dialog.grade_label")} {outlook.tier}
                        </Badge>
                      )}
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="h-auto px-4 pt-1 pb-4">
                    <div className="space-y-3.5">
                      <CategoryScoreChart scores={outlook.categoryScores} />
                      <Separator />
                      <div className="space-y-2.5">
                        <AnalysisRow
                          icon={TrendingUp}
                          title={t("table.trend")}
                          text={resolveAnalysisText(
                            t,
                            outlook.analysis.trend,
                            asset?.assetType,
                          )}
                        />
                        <AnalysisRow
                          icon={Gauge}
                          title={t("dialog.cat_momentum")}
                          text={resolveAnalysisText(
                            t,
                            outlook.analysis.momentum,
                          )}
                        />
                        <AnalysisRow
                          icon={Activity}
                          title={t("table.volume")}
                          text={resolveAnalysisText(t, outlook.analysis.volume)}
                        />
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Card>

              {/* Accordion 2: Indikator Teknikal */}
              <Card className="gap-0 ring-0 border border-border bg-muted/50 py-0">
                <AccordionItem value="indicators" className="border-none">
                  <AccordionTrigger className="items-center gap-2 px-4 py-3.5 hover:no-underline cursor-pointer">
                    <div className="flex flex-1 items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t("dialog.indicators")}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          STANDARD_BADGE_CLASS,
                          "tabular-nums",
                          rsiBadgeClass,
                        )}
                      >
                        RSI {outlook.indicators.rsi.toFixed(1)}
                      </Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="h-auto px-4 pt-1 pb-4">
                    <div className="@container space-y-3">
                      {/* Zone 1: Spatial Price Map (Day Range + S/R Anchors + Momentum Deltas) */}
                      <DayRangeCard
                        stats={chartStats}
                        assetType={asset?.assetType}
                        support={outlook.indicators.support}
                        resistance={outlook.indicators.resistance}
                        currentPrice={currentPrice}
                        embedded
                      />

                      {/* Zone 2: Wide 2-Module Split (Trend Ladder + ADX Bar | 0-100 Oscillator Meters + Compact Strip) */}
                      <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2">
                        {/* Left Module: Trend Alignment Ladder + ADX/DMI Tug-of-War */}
                        <Card
                          size="sm"
                          className="flex flex-col gap-3 ring-0 border border-border bg-card p-4"
                        >
                          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dialog.ind_group_trend")}
                          </div>

                          <div className="divide-y divide-border">
                            <EmaLadderRow
                              label="EMA 20"
                              ema={outlook.indicators.ema20}
                              currentPrice={currentPrice}
                              assetType={asset?.assetType}
                            />
                            <EmaLadderRow
                              label="EMA 50"
                              ema={outlook.indicators.ema50}
                              currentPrice={currentPrice}
                              assetType={asset?.assetType}
                            />
                            <EmaLadderRow
                              label="EMA 200"
                              ema={outlook.indicators.ema200}
                              currentPrice={currentPrice}
                              assetType={asset?.assetType}
                            />
                          </div>

                          {(() => {
                            const diTotal =
                              outlook.indicators.plusDI +
                              outlook.indicators.minusDI;
                            const plusShare =
                              diTotal > 0
                                ? Math.round(
                                    (outlook.indicators.plusDI / diTotal) * 100,
                                  )
                                : 50;
                            const minusShare = 100 - plusShare;
                            return (
                              <div className="mt-auto space-y-2 border-t border-border pt-3 tabular-nums">
                                <div className="flex items-baseline justify-between gap-2 text-xs">
                                  <span className="text-[11px] text-muted-foreground">
                                    ADX / DMI{" "}
                                    <strong className="font-bold text-foreground">
                                      {outlook.indicators.adx.toFixed(1)}
                                    </strong>
                                  </span>
                                  <span className="text-xs font-semibold">
                                    <span className={PALETTE.positive.text}>
                                      +{outlook.indicators.plusDI.toFixed(0)}
                                    </span>
                                    <span className="mx-1 text-muted-foreground">
                                      /
                                    </span>
                                    <span className={PALETTE.negative.text}>
                                      -{outlook.indicators.minusDI.toFixed(0)}
                                    </span>
                                  </span>
                                </div>
                                <div
                                  role="img"
                                  aria-label={`ADX ${outlook.indicators.adx.toFixed(1)} (+DI ${outlook.indicators.plusDI.toFixed(0)}, -DI ${outlook.indicators.minusDI.toFixed(0)})`}
                                  className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-zinc-400/15"
                                >
                                  <div
                                    className="h-full rounded-l-full bg-emerald-400"
                                    style={{ width: `${plusShare}%` }}
                                  />
                                  <div
                                    className="h-full rounded-r-full bg-rose-400"
                                    style={{ width: `${minusShare}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })()}
                        </Card>

                        {/* Right Module: 0-100 Oscillator Zone Meters + Compact Signals */}
                        <Card
                          size="sm"
                          className="flex flex-col gap-3 ring-0 border border-border bg-card p-4"
                        >
                          <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dialog.ind_group_momentum")}
                          </div>

                          <div className="space-y-2.5">
                            <OscillatorMeter
                              label="RSI (14)"
                              valueText={outlook.indicators.rsi.toFixed(1)}
                              pct={outlook.indicators.rsi}
                              lowZone={30}
                              highZone={70}
                              status={
                                outlook.indicators.rsi > 70
                                  ? "overbought"
                                  : outlook.indicators.rsi < 30
                                    ? "oversold"
                                    : "normal"
                              }
                            />
                            <OscillatorMeter
                              label="StochRSI"
                              valueText={outlook.indicators.stochRSI.toFixed(1)}
                              pct={outlook.indicators.stochRSI}
                              lowZone={20}
                              highZone={80}
                              status={
                                outlook.indicators.stochRSI > 80
                                  ? "overbought"
                                  : outlook.indicators.stochRSI < 20
                                    ? "oversold"
                                    : "normal"
                              }
                            />
                            <OscillatorMeter
                              label="BB %B"
                              valueText={`${(outlook.indicators.bollingerBands.percentB * 100).toFixed(0)}%`}
                              pct={
                                outlook.indicators.bollingerBands.percentB * 100
                              }
                              lowZone={20}
                              highZone={80}
                              status={
                                outlook.indicators.bollingerBands.percentB > 0.8
                                  ? "overbought"
                                  : outlook.indicators.bollingerBands.percentB <
                                      0.2
                                    ? "oversold"
                                    : "normal"
                              }
                            />
                          </div>

                          <div className="mt-auto grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border pt-3">
                            <CompactStatRow
                              label="MACD"
                              value={outlook.indicators.macd.histogram.toFixed(
                                2,
                              )}
                              status={
                                outlook.indicators.macd.histogram > 0
                                  ? "bullish"
                                  : "bearish"
                              }
                            />
                            <CompactStatRow
                              label={t("dialog.obv_trend")}
                              value={t(
                                `dialog.obv_${outlook.indicators.obvTrend}`,
                              )}
                              status={
                                outlook.indicators.obvTrend === "rising"
                                  ? "bullish"
                                  : outlook.indicators.obvTrend === "falling"
                                    ? "bearish"
                                    : "normal"
                              }
                            />
                            <CompactStatRow
                              label={t("dialog.rsi_divergence")}
                              value={
                                outlook.indicators.rsiDivergence === "none"
                                  ? t("dialog.divergence_none")
                                  : outlook.indicators.rsiDivergence ===
                                      "bullish"
                                    ? t("dialog.fund_bullish")
                                    : t("dialog.fund_bearish")
                              }
                              status={
                                outlook.indicators.rsiDivergence === "bullish"
                                  ? "bullish"
                                  : outlook.indicators.rsiDivergence ===
                                      "bearish"
                                    ? "bearish"
                                    : "normal"
                              }
                            />
                            <CompactStatRow
                              label={t("dialog.volume_spike")}
                              value={
                                outlook.indicators.volumeSpike
                                  ? t("common.yes")
                                  : t("common.no")
                              }
                              status={
                                outlook.indicators.volumeSpike
                                  ? "bullish"
                                  : "normal"
                              }
                            />
                          </div>
                        </Card>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Card>

              {/* Accordion 3: Performa Historis (Backtest Edge Scorecard + Per-Tier Breakdown) */}
              <Card className="gap-0 ring-0 border border-border bg-muted/50 py-0">
                <AccordionItem value="backtest" className="border-none">
                  <AccordionTrigger className="items-center gap-2 px-4 py-3.5 hover:no-underline cursor-pointer">
                    <div className="flex flex-1 items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {t("dialog.bt_title")}
                      </span>
                      {backtestLoading ? (
                        <Loader2
                          className="size-3.5 animate-spin text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : backtest && backtestWinRatePct !== null ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            STANDARD_BADGE_CLASS,
                            "tabular-nums",
                            backtest.winRate >= 0.5
                              ? badgeClass(BADGE.positive)
                              : badgeClass(BADGE.negative),
                          )}
                        >
                          WR {backtestWinRatePct}% · {backtest.trades}
                        </Badge>
                      ) : !backtestError ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            STANDARD_BADGE_CLASS,
                            badgeClass(BADGE.warning),
                          )}
                        >
                          {t("dialog.bt_insufficient_badge")}
                        </Badge>
                      ) : null}
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="h-auto px-4 pt-1 pb-4">
                    <BacktestPerformancePanel
                      backtest={backtest}
                      backtestLoading={backtestLoading}
                      backtestFetching={backtestFetching}
                      backtestError={backtestError}
                      onRetry={() => void retryBacktest()}
                      calibration={calibration}
                      activeTier={
                        outlook.signal !== "neutral" ? outlook.tier : undefined
                      }
                      activeRegime={outlook.regime}
                    />
                  </AccordionContent>
                </AccordionItem>
              </Card>

              {/* Accordion 4: Konteks Pasar (Conditional, last so async data never shifts #1-#3) */}
              {hasContext && (
                <Card className="gap-0 ring-0 border border-border bg-muted/50 py-0">
                  <AccordionItem value="context" className="border-none">
                    <AccordionTrigger className="items-center gap-2 px-4 py-3.5 hover:no-underline cursor-pointer">
                      <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                          {t("dialog.tab_context")}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {macro.eventSoon && (
                            <EventRiskBadge
                              context={macro}
                              withTooltip={false}
                            />
                          )}
                          {earningsSoon &&
                            assetFundamentals?.nextEarningsMs != null && (
                              <EarningsSoonBadge
                                nextEarningsMs={
                                  assetFundamentals.nextEarningsMs
                                }
                                withTooltip={false}
                              />
                            )}
                          {hasAccumulation && accumulation ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                STANDARD_BADGE_CLASS,
                                isNeutralFlow(accumulation.label)
                                  ? badgeClass(BADGE.neutral)
                                  : accumulation.score > 0
                                    ? badgeClass(BADGE.positive)
                                    : badgeClass(BADGE.negative),
                              )}
                            >
                              {t(
                                ACCUMULATION_LABEL_KEYS[accumulation.label] ??
                                  "dialog.acc_label_neutral",
                              )}
                            </Badge>
                          ) : relativeStrength ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                STANDARD_BADGE_CLASS,
                                relativeStrength.label === "outperform"
                                  ? badgeClass(BADGE.positive)
                                  : relativeStrength.label === "underperform"
                                    ? badgeClass(BADGE.negative)
                                    : badgeClass(BADGE.neutral),
                              )}
                            >
                              {t(`dialog.rs_${relativeStrength.label}`)}
                            </Badge>
                          ) : cotMetric ? (
                            <Badge
                              variant="outline"
                              className={cn(
                                STANDARD_BADGE_CLASS,
                                cotMetric.netPosition > 0
                                  ? badgeClass(BADGE.positive)
                                  : cotMetric.netPosition < 0
                                    ? badgeClass(BADGE.negative)
                                    : badgeClass(BADGE.neutral),
                              )}
                            >
                              {t(
                                cotMetric.netPosition > 0
                                  ? "dialog.cot_bullish"
                                  : cotMetric.netPosition < 0
                                    ? "dialog.cot_bearish"
                                    : "dialog.cot_neutral",
                              )}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="h-auto px-4 pt-1 pb-4">
                      {(() => {
                        const hasOwnershipStats = Boolean(
                          assetFundamentals &&
                          (assetFundamentals.shortPercentOfFloat != null ||
                            assetFundamentals.heldPercentInstitutions != null ||
                            assetFundamentals.insiderNetPercent6m != null ||
                            assetFundamentals.shortRatio != null),
                        );
                        const hasInsiderTrades = Boolean(
                          assetFundamentals?.recentInsiderTrades &&
                          assetFundamentals.recentInsiderTrades.length > 0,
                        );
                        const isCrypto = asset?.assetType === "crypto";
                        const isIdStock = asset?.assetType === "id-stock";
                        const isUsStock = asset?.assetType === "us-stock";
                        const isCommodity = asset?.assetType === "commodity";
                        const isForex = asset?.assetType === "forex";

                        const us10y = radarBySymbol.get(US10Y_SYMBOL);
                        const dxy = radarBySymbol.get(DXY_SYMBOL);
                        const vix = radarBySymbol.get(VIX_SYMBOL);
                        const spx = radarBySymbol.get(US_BENCHMARK_SYMBOL);
                        const eido = radarBySymbol.get(EIDO_SYMBOL);
                        const lq45 = radarBySymbol.get(LQ45_SYMBOL);
                        const ihsg = radarBySymbol.get(IDX_BENCHMARK_SYMBOL);

                        const marketGridCount =
                          (isCrypto ? 3 : 0) +
                          (isIdStock ? 2 : 0) +
                          (isUsStock ? 1 : 0) +
                          (isCommodity || isForex ? 1 : 0);
                        const assetGridCount =
                          (isCrypto && perpMetric ? 1 : 0) +
                          (cotMetric ? 1 : 0) +
                          (hasFlowSection && accumulation ? 1 : 0) +
                          (hasRelativeSection ? 1 : 0) +
                          (assetFundamentals ? 1 : 0);

                        return (
                          <div className="@container space-y-3">
                            {/* Tier 1 (Global - All Asset Types): Shared Macro Agenda + US 10Y Yield + CBOE VIX + Seasonality */}
                            <GlobalMacroAgendaCard
                              macro={macro}
                              upcomingEvents={upcomingEvents}
                              eventsLoading={eventsLoading}
                              us10y={us10y}
                              us10yLoading={radarQuotesLoading && !us10y}
                              vix={vix}
                              vixLoading={radarQuotesLoading && !vix}
                            />

                            {/* Tier 2 (Market & Sector): Asset-Class Macro & Positioning Grid */}
                            {marketGridCount > 0 && (
                              <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:[&>*:last-child:nth-child(odd)]:col-span-2">
                                {isCrypto && (
                                  <CryptoMajorPerpsCard
                                    items={perpData?.items}
                                    activeSymbol={asset?.symbol}
                                    isLoading={perpLoading && !perpData}
                                  />
                                )}
                                {isCrypto && (
                                  <CryptoSpotLiquidityCard
                                    btcEtf={btcEtf}
                                    etfLoading={etfLoading}
                                    sentiment={cryptoSentiment}
                                    sentimentLoading={sentimentLoading}
                                  />
                                )}
                                {isCrypto && (
                                  <CryptoSentimentCycleCard
                                    sentiment={cryptoSentiment}
                                    sentimentLoading={sentimentLoading}
                                    dominance={dominance}
                                    nowMs={macro.now}
                                  />
                                )}

                                {isIdStock && (
                                  <IdxForeignFlowCard
                                    eido={eido}
                                    lq45={lq45}
                                    ihsg={ihsg}
                                    isLoading={radarQuotesLoading}
                                  />
                                )}
                                {isIdStock && (
                                  <IdxMacroPressureCard
                                    idxContext={idxContext ?? null}
                                    marketContexts={marketContexts}
                                    nowMs={macro.now}
                                  />
                                )}

                                {isUsStock && (
                                  <UsMacroCard
                                    dxy={dxy}
                                    spx={spx}
                                    usContext={usContext ?? null}
                                    isLoading={radarQuotesLoading}
                                  />
                                )}

                                {isCommodity && (
                                  <CotOverviewCard
                                    group="managed_money"
                                    rows={cotCommodities}
                                    activeSymbol={asset?.symbol}
                                    dxy={dxy}
                                    isLoading={cotLoading && !cotData}
                                  />
                                )}
                                {isForex && (
                                  <CotOverviewCard
                                    group="leveraged_funds"
                                    rows={cotForex}
                                    activeSymbol={asset?.symbol}
                                    dxy={dxy}
                                    isLoading={cotLoading && !cotData}
                                  />
                                )}
                              </div>
                            )}

                            {/* Tier 2 (Sector): Multi-Horizon Sector Rotation (US & ID Stocks) */}
                            {sectorMarket && (
                              <SectorRotationCard
                                market={sectorMarket}
                                activeSymbol={asset?.symbol}
                                rows={sectorRows ?? []}
                                isLoading={sectorLoading}
                              />
                            )}

                            {/* Tier 3 (Asset-Specific): Unified BEI Liquidity & Execution Rules (ID Stocks) */}
                            {isIdStock && asset && (
                              <IdxExecutionRulesCard
                                symbol={asset.symbol}
                                avgDailyValue20d={macro.avgDailyValue20d}
                              />
                            )}

                            {/* Tier 3 (Asset-Specific): Derivatives, COT, Flow, Relative Strength & Fundamentals */}
                            {assetGridCount > 0 && (
                              <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:[&>*:last-child:nth-child(odd)]:col-span-2">
                                {isCrypto && perpMetric && (
                                  <PerpDerivativesCard
                                    metric={perpMetric}
                                    embedded
                                  />
                                )}
                                {cotMetric && (
                                  <CotPositionCard
                                    metric={cotMetric}
                                    embedded
                                  />
                                )}

                                {hasFlowSection && accumulation && (
                                  <Card
                                    size="sm"
                                    className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                        {t("dialog.accumulation")}
                                      </span>
                                      <Badge
                                        variant="outline"
                                        className={cn(
                                          STANDARD_BADGE_CLASS,
                                          isNeutralFlow(accumulation.label)
                                            ? badgeClass(BADGE.neutral)
                                            : accumulation.score > 0
                                              ? badgeClass(BADGE.positive)
                                              : badgeClass(BADGE.negative),
                                        )}
                                      >
                                        {t(
                                          ACCUMULATION_LABEL_KEYS[
                                            accumulation.label
                                          ] ?? "dialog.acc_label_neutral",
                                        )}
                                      </Badge>
                                    </div>

                                    <div className="space-y-3">
                                      <div className="space-y-1">
                                        <div
                                          role="img"
                                          aria-label={`${t("dialog.accumulation")}: ${t(
                                            ACCUMULATION_LABEL_KEYS[
                                              accumulation.label
                                            ] ?? "dialog.acc_label_neutral",
                                          )}`}
                                          className="relative flex h-2.5 items-center"
                                        >
                                          <div className="relative h-2 w-full rounded-full bg-zinc-400/15">
                                            <span
                                              aria-hidden="true"
                                              className="absolute -inset-y-0.5 left-1/2 w-px bg-zinc-400/40"
                                            />
                                            {accumulation.score !== 0 && (
                                              <span
                                                aria-hidden="true"
                                                className={cn(
                                                  "absolute inset-y-0",
                                                  accumulation.score > 0
                                                    ? "left-1/2 rounded-r-full bg-emerald-400"
                                                    : "right-1/2 rounded-l-full bg-rose-400",
                                                )}
                                                style={{
                                                  width: `${Math.max(4, Math.min(50, Math.abs(accumulation.score) * 50))}%`,
                                                }}
                                              />
                                            )}
                                          </div>
                                        </div>
                                        <div className="flex justify-between text-[10px] text-muted-foreground">
                                          <span>
                                            {t("dialog.acc_label_distribution")}
                                          </span>
                                          <span>
                                            {t("dialog.acc_label_accumulation")}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-3 gap-1.5">
                                        <QuadrantStatChip
                                          label={t("dialog.acc_cmf")}
                                          value={`${accumulation.breakdown.cmf > 0 ? "+" : ""}${accumulation.breakdown.cmf.toFixed(2)}`}
                                          valueClass={
                                            accumulation.breakdown.cmf > 0
                                              ? PALETTE.positive.text
                                              : accumulation.breakdown.cmf < 0
                                                ? PALETTE.negative.text
                                                : "text-muted-foreground"
                                          }
                                        />
                                        <QuadrantStatChip
                                          label={t("dialog.acc_mfi")}
                                          value={accumulation.breakdown.mfi.toFixed(
                                            0,
                                          )}
                                          valueClass={
                                            accumulation.breakdown.mfi > 50
                                              ? PALETTE.positive.text
                                              : accumulation.breakdown.mfi < 50
                                                ? PALETTE.negative.text
                                                : "text-muted-foreground"
                                          }
                                        />
                                        <QuadrantStatChip
                                          label={t("dialog.acc_updown")}
                                          value={`${accumulation.breakdown.upDownVolume > 0 ? "+" : ""}${(accumulation.breakdown.upDownVolume * 100).toFixed(0)}%`}
                                          valueClass={
                                            accumulation.breakdown
                                              .upDownVolume > 0
                                              ? PALETTE.positive.text
                                              : accumulation.breakdown
                                                    .upDownVolume < 0
                                                ? PALETTE.negative.text
                                                : "text-muted-foreground"
                                          }
                                        />
                                      </div>
                                    </div>

                                    <CardSourceFooter>
                                      {t("intelligence.source_yahoo_ohlcv", {
                                        days: accumulation.daysAnalyzed,
                                      })}
                                    </CardSourceFooter>
                                  </Card>
                                )}

                                {hasRelativeSection && (
                                  <Card
                                    size="sm"
                                    className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                        {relativeStrength
                                          ? t("dialog.rs_title", {
                                              benchmark:
                                                relativeStrength.benchmark ??
                                                t("dialog.rs_benchmark"),
                                            })
                                          : benchmarkNarrative?.title}
                                      </span>
                                      {relativeStrength && (
                                        <Badge
                                          variant="outline"
                                          className={cn(
                                            STANDARD_BADGE_CLASS,
                                            relativeStrength.label ===
                                              "outperform"
                                              ? badgeClass(BADGE.positive)
                                              : relativeStrength.label ===
                                                  "underperform"
                                                ? badgeClass(BADGE.negative)
                                                : badgeClass(BADGE.neutral),
                                          )}
                                        >
                                          {t(
                                            `dialog.rs_${relativeStrength.label}`,
                                          )}
                                        </Badge>
                                      )}
                                    </div>

                                    {relativeStrength && (
                                      <div className="grid grid-cols-2 gap-2 tabular-nums">
                                        {(["r1w", "r1m"] as const).map(
                                          (key) => {
                                            const v = relativeStrength[key];
                                            const hasVal =
                                              typeof v === "number";
                                            const barWidth =
                                              hasVal && v !== 0
                                                ? Math.max(
                                                    5,
                                                    Math.min(
                                                      50,
                                                      (Math.abs(v) / 20) * 50,
                                                    ),
                                                  )
                                                : 0;
                                            return (
                                              <div
                                                key={key}
                                                className="space-y-2 rounded-lg border border-border bg-muted/50 px-2.5 py-2"
                                              >
                                                <div className="truncate text-[11px] font-medium text-muted-foreground">
                                                  {t(
                                                    key === "r1w"
                                                      ? "dialog.rs_1w"
                                                      : "dialog.rs_1m",
                                                  )}
                                                </div>
                                                <div
                                                  className={cn(
                                                    "text-base font-bold leading-none tracking-tight",
                                                    !hasVal
                                                      ? "text-muted-foreground"
                                                      : v > 0
                                                        ? PALETTE.positive.text
                                                        : v < 0
                                                          ? PALETTE.negative
                                                              .text
                                                          : "text-muted-foreground",
                                                  )}
                                                >
                                                  {hasVal
                                                    ? `${v > 0 ? "+" : ""}${v.toFixed(1)}%`
                                                    : "-"}
                                                </div>
                                                <div
                                                  aria-hidden="true"
                                                  className="relative h-2 w-full rounded-full bg-zinc-400/15"
                                                >
                                                  <span className="absolute inset-y-0 left-1/2 w-px bg-zinc-400/40" />
                                                  {hasVal && barWidth > 0 && (
                                                    <span
                                                      className={cn(
                                                        "absolute inset-y-0",
                                                        v > 0
                                                          ? "left-1/2 rounded-r-full bg-emerald-400"
                                                          : "right-1/2 rounded-l-full bg-rose-400",
                                                      )}
                                                      style={{
                                                        width: `${barWidth}%`,
                                                      }}
                                                    />
                                                  )}
                                                </div>
                                              </div>
                                            );
                                          },
                                        )}
                                      </div>
                                    )}

                                    {benchmarkNarrative && (
                                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                                        {benchmarkNarrative.text}
                                      </p>
                                    )}
                                    <CardSourceFooter>
                                      {t("intelligence.source_yahoo_benchmark", {
                                        benchmark:
                                          relativeStrength?.benchmark ??
                                          t("dialog.rs_benchmark"),
                                      })}
                                    </CardSourceFooter>
                                  </Card>
                                )}

                                {assetFundamentals && (
                                  <Card
                                    size="sm"
                                    className="flex h-full flex-col gap-3 ring-0 border border-border bg-card p-3.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                        {t("dialog.fund_title")}
                                      </span>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {typeof assetFundamentals.analystScore ===
                                          "number" && (
                                          <Badge
                                            variant="outline"
                                            className={cn(
                                              STANDARD_BADGE_CLASS,
                                              assetFundamentals.analystScore >
                                                0.1
                                                ? badgeClass(BADGE.positive)
                                                : assetFundamentals.analystScore <
                                                    -0.1
                                                  ? badgeClass(BADGE.negative)
                                                  : badgeClass(BADGE.neutral),
                                            )}
                                          >
                                            {assetFundamentals.recommendationKey
                                              ? t(
                                                  `dialog.fund_rec_${assetFundamentals.recommendationKey}`,
                                                  {
                                                    defaultValue:
                                                      assetFundamentals.recommendationKey.replace(
                                                        /_/g,
                                                        " ",
                                                      ),
                                                  },
                                                )
                                              : t(
                                                  assetFundamentals.analystScore >
                                                    0
                                                    ? "dialog.fund_bullish"
                                                    : "dialog.fund_bearish",
                                                )}
                                          </Badge>
                                        )}
                                        {earningsSoon &&
                                          assetFundamentals.nextEarningsMs !=
                                            null && (
                                            <EarningsSoonBadge
                                              nextEarningsMs={
                                                assetFundamentals.nextEarningsMs
                                              }
                                            />
                                          )}
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                                      <QuadrantStatChip
                                        label="P/E"
                                        value={
                                          typeof assetFundamentals.trailingPE ===
                                          "number"
                                            ? assetFundamentals.trailingPE.toFixed(
                                                1,
                                              )
                                            : "-"
                                        }
                                      />
                                      <QuadrantStatChip
                                        label="P/B"
                                        value={
                                          typeof assetFundamentals.priceToBook ===
                                          "number"
                                            ? assetFundamentals.priceToBook.toFixed(
                                                1,
                                              )
                                            : "-"
                                        }
                                      />
                                      <QuadrantStatChip
                                        label="D/E"
                                        value={
                                          typeof assetFundamentals.debtToEquity ===
                                          "number"
                                            ? `${(assetFundamentals.debtToEquity / 100).toFixed(1)}x`
                                            : "-"
                                        }
                                      />
                                      {hasOwnershipStats && (
                                        <>
                                          <QuadrantStatChip
                                            label={t("dialog.fund_short_float")}
                                            value={
                                              typeof assetFundamentals.shortPercentOfFloat ===
                                              "number"
                                                ? `${(assetFundamentals.shortPercentOfFloat * 100).toFixed(1)}%`
                                                : "-"
                                            }
                                            valueClass={
                                              typeof assetFundamentals.shortPercentOfFloat ===
                                                "number" &&
                                              assetFundamentals.shortPercentOfFloat >=
                                                0.1
                                                ? PALETTE.warning.text
                                                : undefined
                                            }
                                          />
                                          <QuadrantStatChip
                                            label={t(
                                              "dialog.fund_institutions",
                                            )}
                                            value={
                                              typeof assetFundamentals.heldPercentInstitutions ===
                                              "number"
                                                ? `${(assetFundamentals.heldPercentInstitutions * 100).toFixed(0)}%`
                                                : "-"
                                            }
                                          />
                                          <QuadrantStatChip
                                            label={
                                              assetFundamentals.insiderNetPercent6m !=
                                              null
                                                ? t(
                                                    "dialog.fund_insider_net_6m",
                                                  )
                                                : t("dialog.fund_short_ratio")
                                            }
                                            value={
                                              typeof assetFundamentals.insiderNetPercent6m ===
                                              "number"
                                                ? `${assetFundamentals.insiderNetPercent6m >= 0 ? "+" : ""}${(assetFundamentals.insiderNetPercent6m * 100).toFixed(1)}%`
                                                : typeof assetFundamentals.shortRatio ===
                                                    "number"
                                                  ? t(
                                                      "intelligence.ratio_days",
                                                      {
                                                        value:
                                                          assetFundamentals.shortRatio.toFixed(
                                                            1,
                                                          ),
                                                      },
                                                    )
                                                  : "-"
                                            }
                                            valueClass={
                                              typeof assetFundamentals.insiderNetPercent6m ===
                                              "number"
                                                ? assetFundamentals.insiderNetPercent6m >
                                                  0
                                                  ? PALETTE.positive.text
                                                  : assetFundamentals.insiderNetPercent6m <
                                                      0
                                                    ? PALETTE.negative.text
                                                    : "text-muted-foreground"
                                                : undefined
                                            }
                                          />
                                        </>
                                      )}
                                    </div>

                                    {typeof assetFundamentals.nextEarningsMs ===
                                      "number" && (
                                      <p className="text-[11px] tabular-nums text-muted-foreground">
                                        {t("dialog.fund_next_earnings", {
                                          date: new Date(
                                            assetFundamentals.nextEarningsMs,
                                          ).toLocaleDateString(i18n.language),
                                        })}
                                        {typeof assetFundamentals.analystCount ===
                                        "number"
                                          ? ` · ${t("dialog.fund_analysts", {
                                              count:
                                                assetFundamentals.analystCount,
                                            })}`
                                          : ""}
                                      </p>
                                    )}
                                    <CardSourceFooter>
                                      {t("intelligence.source_yahoo_fundamentals")}
                                    </CardSourceFooter>
                                  </Card>
                                )}
                              </div>
                            )}

                            {/* Tier 3 (Asset-Specific): Recent Insider Trades Banner (US Stocks) */}
                            {hasInsiderTrades &&
                              assetFundamentals?.recentInsiderTrades && (
                                <Card
                                  size="sm"
                                  className="gap-3 ring-0 border border-border bg-card p-3.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <span className="font-bold uppercase tracking-wider text-muted-foreground">
                                      {t("dialog.fund_insider_recent")}
                                    </span>
                                    {assetFundamentals.insiderBuyCount6m !=
                                      null &&
                                      assetFundamentals.insiderSellCount6m !=
                                        null && (
                                        <span className="font-medium tabular-nums text-muted-foreground">
                                          {t("dialog.fund_insider_counts", {
                                            buys: assetFundamentals.insiderBuyCount6m,
                                            sells:
                                              assetFundamentals.insiderSellCount6m,
                                          })}
                                        </span>
                                      )}
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 @lg:grid-cols-3">
                                    {assetFundamentals.recentInsiderTrades.map(
                                      (trade, idx) => (
                                        <div
                                          key={`${trade.filerName}-${trade.date ?? idx}`}
                                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs"
                                        >
                                          <span className="min-w-0 truncate font-medium text-foreground">
                                            {trade.filerName}
                                          </span>
                                          <span
                                            className={cn(
                                              "shrink-0 font-semibold tabular-nums",
                                              trade.side === "buy"
                                                ? PALETTE.positive.text
                                                : PALETTE.negative.text,
                                            )}
                                          >
                                            {t(
                                              trade.side === "buy"
                                                ? "dialog.fund_insider_buy"
                                                : "dialog.fund_insider_sell",
                                            )}
                                            {trade.valueUsd != null
                                              ? ` ${new Intl.NumberFormat(
                                                  i18n.language,
                                                  {
                                                    style: "currency",
                                                    currency: "USD",
                                                    currencyDisplay:
                                                      "narrowSymbol",
                                                    notation: "compact",
                                                    maximumFractionDigits: 1,
                                                  },
                                                ).format(trade.valueUsd)}`
                                              : ""}
                                          </span>
                                        </div>
                                      ),
                                    )}
                                  </div>
                                  <CardSourceFooter>
                                    {t("intelligence.source_yahoo_sec")}
                                  </CardSourceFooter>
                                </Card>
                              )}
                          </div>
                        );
                      })()}
                    </AccordionContent>
                  </AccordionItem>
                </Card>
              )}
            </Accordion>
          </div>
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

function AnalysisRow({
  icon: Icon,
  title,
  text,
}: {
  icon: React.ElementType;
  title: string;
  text: string;
}) {
  return (
    <div className="flex gap-2.5">
      <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
        <Icon className="size-3 text-muted-foreground" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-foreground">{title}</div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {text}
        </p>
      </div>
    </div>
  );
}

function QuadrantStatChip({
  label,
  value,
  valueClass,
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-muted/50 px-2.5 py-2">
      <div className="truncate text-[11px] font-medium text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          "mt-0.5 truncate text-sm font-bold tracking-tight tabular-nums",
          valueClass ?? "text-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function EmaLadderRow({
  label,
  ema,
  currentPrice,
  assetType,
}: {
  label: string;
  ema: number;
  currentPrice: number;
  assetType?: AssetType;
}) {
  const above = currentPrice >= ema;
  const distPct =
    currentPrice > 0 && ema > 0 ? ((currentPrice - ema) / ema) * 100 : null;
  return (
    <div className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs tabular-nums">
      <span className="text-[11px] font-medium text-muted-foreground">
        {label}
      </span>
      <span className="flex items-baseline gap-1.5 text-right">
        <span
          className={cn(
            "font-semibold",
            above ? PALETTE.positive.text : PALETTE.negative.text,
          )}
        >
          {above ? "▲" : "▼"} {formatPrice(ema, assetType)}
        </span>
        {distPct !== null && (
          <span className="text-[11px] text-muted-foreground">
            ({distPct > 0 ? "+" : ""}
            {distPct.toFixed(1)}%)
          </span>
        )}
      </span>
    </div>
  );
}

function OscillatorMeter({
  label,
  valueText,
  pct,
  lowZone,
  highZone,
  status,
}: {
  label: string;
  valueText: string;
  pct: number;
  lowZone: number;
  highZone: number;
  status: IndicatorStatus;
}) {
  const clamped = Math.max(3, Math.min(97, Number.isFinite(pct) ? pct : 50));
  return (
    <div className="space-y-1.5 tabular-nums">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-[11px] font-medium text-muted-foreground">
          {label}
        </span>
        <span className={cn("font-bold", INDICATOR_STATUS_COLORS[status])}>
          {valueText}
        </span>
      </div>
      <div
        role="img"
        aria-label={`${label}: ${valueText}`}
        className="relative flex h-3.5 items-center"
      >
        <div className="relative h-2 w-full rounded-full bg-zinc-400/15">
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 rounded-l-full bg-emerald-400"
            style={{ width: `${lowZone}%` }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-y-0 right-0 rounded-r-full bg-rose-400"
            style={{ width: `${100 - highZone}%` }}
          />
          <span
            aria-hidden="true"
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
            style={{ left: `${clamped}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function CompactStatRow({
  label,
  value,
  status = "normal",
}: {
  label: string;
  value: string;
  status?: IndicatorStatus;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
      <span className="truncate text-[11px] text-muted-foreground">
        {label}
      </span>
      <span
        className={cn(
          "shrink-0 font-semibold text-right",
          INDICATOR_STATUS_COLORS[status],
        )}
      >
        {value}
      </span>
    </div>
  );
}
