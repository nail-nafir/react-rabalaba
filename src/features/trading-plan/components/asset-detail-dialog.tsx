import { useTranslation } from "react-i18next";
import { useMemo, useRef, useState } from "react";
import { formatPrice } from "@/lib/formatters";
import { Button } from "@/components/ui/button";
import { useFavorites } from "@/features/market/hooks/use-favorites";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { toast } from "sonner";
import { useAssetBacktest } from "../hooks/use-asset-backtest";
import { calibrateConfidence } from "@/core/engine/calibration";
import { fightsBenchmark } from "@/core/engine/benchmark-derate";
import { isNeutralPositioning } from "@/core/engine/smart-money";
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
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from "@/components/ui/card";
import { useMarketData } from "@/services/queries/use-market-data";
import { useCryptoContext } from "@/services/queries/use-crypto-context";
import { useIdxContext } from "@/services/queries/use-idx-context";
import { useUsContext } from "@/services/queries/use-us-context";
import { useFundamentals } from "@/services/queries/use-fundamentals";
import { useSmartMoney } from "@/services/queries/use-smart-money";
import { useMacroContext } from "@/services/queries/use-macro-context";
import { EventRiskBadge, MacroContextCard } from "./macro-context";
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
import { WinRateRing } from "@/components/charts/win-rate-ring";
import { Badge } from "@/components/ui/badge";
import {
  RISK_COLORS,
  REGIME_COLORS,
  REGIME_LABEL_KEYS,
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
  BarChart3,
  Gauge,
  Activity,
  Bot,
  Loader2,
  Star,
  Share2,
  RefreshCw,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type { JournalSignalStateRow } from "@/types/journal";
import type { SuppressedReason } from "@/types/engine";

const SUPPRESSED_REASON_KEYS: Record<SuppressedReason, string> = {
  countertrend: "dialog.suppressed_reason_countertrend",
  trend: "dialog.suppressed_reason_countertrend",
  chop: "dialog.suppressed_reason_chop",
  history: "dialog.suppressed_reason_history",
  cost: "dialog.suppressed_reason_cost",
};

const getSmartMoneyLabelKey = (label: string): string => {
  switch (label) {
    case "Neutral positioning":
      return "dialog.sm_labels.neutral_positioning";
    case "No positioning data":
      return "dialog.sm_labels.no_positioning_data";
    case "New longs":
      return "dialog.sm_labels.new_longs";
    case "New shorts":
      return "dialog.sm_labels.new_shorts";
    case "Short covering":
      return "dialog.sm_labels.short_covering";
    case "Long capitulation":
      return "dialog.sm_labels.long_capitulation";
    case "Crowded longs, squeeze down risk":
      return "dialog.sm_labels.crowded_longs";
    case "Crowded shorts, squeeze up potential":
      return "dialog.sm_labels.crowded_shorts";
    default:
      return "";
  }
};

function AssetDetailErrorContent({
  onRetry,
  isRetrying,
}: {
  onRetry: () => void;
  isRetrying: boolean;
}) {
  const { t } = useTranslation();

  return (
    // The grid, gap, padding and scroll its own DialogContent used to give it.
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
          <EmptyDescription>{t("common.load_error_description")}</EmptyDescription>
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
        className="sm:w-[calc(100%-2rem)] sm:max-w-4xl max-h-[85vh] border border-border text-foreground flex flex-col gap-0 p-0 overflow-hidden"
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

  // Apply the same enrichment the screener uses (shared enrichAsset chain),
  // so conviction / tier shown here is consistent: benchmark context may
  // de-rate; optional flow/fundamental reads are display-only.
  const { data: marketContext } = useCryptoContext();
  const { data: idxContext } = useIdxContext();
  const { data: usContext } = useUsContext();
  // Fundamentals/analyst overlay (stocks only) — one extra fetch for the open
  // asset; cached a day. Null when unavailable (graceful).
  const { data: fundamentals } = useFundamentals(
    asset?.symbol,
    asset?.assetType,
  );
  const macro = useMacroContext(asset);
  const smAssets = useMemo(() => (asset ? [asset] : []), [asset]);
  const { data: smartMoneyMap, isUnavailable: smartMoneyUnavailable } =
    useSmartMoney(smAssets);
  const smartMoney = asset ? smartMoneyMap[asset.symbol] : undefined;

  // Manual retry for the smart-money (Binance derivatives) query — refetches
  // just this asset's key, bypassing staleTime, when the data was unavailable.
  const queryClient = useQueryClient();
  const [isRetryingSmartMoney, setIsRetryingSmartMoney] = useState(false);
  const handleRetrySmartMoney = async () => {
    if (!asset) return;
    setIsRetryingSmartMoney(true);
    try {
      await queryClient.refetchQueries({
        queryKey: ["smart-money", asset.symbol],
      });
    } finally {
      setIsRetryingSmartMoney(false);
    }
  };
  const enriched = useMemo(
    () =>
      asset
        ? applySignalEpisode(
            enrichAsset(asset, {
              cryptoContext: marketContext ?? undefined,
              idxContext: idxContext ?? undefined,
              usContext: usContext ?? undefined,
              smartMoney,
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
      smartMoney,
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

  // Normalized OHLC candles (shared by the chart, backtest and share card).
  const candles = useMemo(
    () =>
      asset?.quoteIndicators
        ? normalizeYahooCandles(asset.quoteIndicators, asset.timestamps)
        : [],
    [asset],
  );

  // Historical performance (decision-support context shown SEPARATELY from
  // signal strength). Walk-forward, no-lookahead backtest over fetched candles.
  const {
    data: backtest,
    isLoading: backtestLoading,
    isFetching: backtestFetching,
    isError: backtestError,
    refetch: retryBacktest,
  } = useAssetBacktest(asset, candles, dataUpdatedAt);

  // Calibrate confidence: map this signal's tier + regime to its historical
  // hit-rate from the same walk-forward backtest. Honest beats precise — shows
  // "insufficient sample" rather than a fake number when the tier rarely traded.
  const calibration = useMemo(() => {
    const technical = asset?.outlook;
    if (!backtest || !technical || technical.signal === "neutral") return null;
    return calibrateConfidence(backtest, technical.tier, technical.regime);
  }, [backtest, asset]);

  // Current price and change percent
  const currentPrice = asset?.price ?? 0;
  const changePercent = asset?.changePercent ?? 0;

  const researchContext = useMemo<TerminalResearchContext | null>(() => {
    if (!enriched) return null;
    return buildAssetResearchContext({
      asset: enriched,
      signalStatus,
      candles,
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
    enriched,
    idxContext,
    macro,
    marketContext,
    signalStatus,
    usContext,
  ]);

  const { isSharing, shareSetup } = useShareSetup();
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showEma200, setShowEma200] = useState(false);
  const [showBollingerBands, setShowBollingerBands] = useState(false);
  const [showVolume, setShowVolume] = useState(false);
  const [showRsi, setShowRsi] = useState(false);
  const [showZones, setShowZones] = useState(true);
  const [showGrid, setShowGrid] = useState(true);

  const handleShare = () => {
    if (!outlook || !tradingPlan || !asset || !querySymbol) return;
    shareSetup({
      symbol: querySymbol,
      name: asset.name,
      signal: outlook.signal,
      strength: outlook.strength,
      grade: outlook.tier,
      currentPrice,
      assetType: asset.assetType,
      candles,
      tradingPlan,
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

  return (
    <>
      <DialogHeader className="shrink-0 bg-popover p-4 pb-0">
        <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
          {querySymbol}
          {outlook && (
            <Badge
              variant="outline"
              className={cn(
                "font-bold tracking-wider uppercase text-[10px] rounded-md",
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
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground leading-relaxed mt-1">
          {asset
            ? `${asset.name} · ${t(`common.asset_types.${asset.assetType.replaceAll("-", "_")}`)}`
            : t("dialog.market_loading_desc")}
        </DialogDescription>

        {/* Price row */}
        {chartLoading ? (
          <div className="mt-2 flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <Skeleton className="h-3 w-24" />
              <div className="flex min-w-0 items-end gap-3">
                <Skeleton className="h-8 w-32 max-w-full" />
                <Skeleton className="h-4 w-16 shrink-0" />
              </div>
            </div>
            <Skeleton className="size-9 shrink-0 rounded-md" />
          </div>
        ) : (
          <div className="flex items-end justify-between gap-3 mt-2">
            <div className="space-y-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {t("journal.current_price")}
              </p>
              <div className="flex items-end gap-3 min-w-0">
                <span className="text-xl sm:text-3xl font-bold wrap-break-word">
                  {formatPrice(currentPrice, asset?.assetType)}
                </span>
                <PercentageChange
                  value={changePercent}
                  className="text-sm pb-1"
                />
              </div>
            </div>

            {/* Favorite Button (Right-aligned) */}
            {hasAccess ? (
              <Button
                variant="outline"
                size="icon"
                className={cn(
                  "h-9 w-9 cursor-pointer transition-all duration-200",
                  isStarred
                    ? "bg-amber-500/10 border-amber-500/50 text-amber-600 hover:bg-amber-500/20 hover:text-amber-700 hover:border-amber-500"
                    : "hover:bg-muted/80",
                )}
                onClick={() => {
                  if (isStarred) {
                    removeSymbol(querySymbol);
                    toast.success(t("toasts.market.favorite_removed"));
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
              >
                <Star
                  aria-hidden="true"
                  className={cn(
                    "h-3.5 w-3.5 transition-all duration-200",
                    isStarred
                      ? "fill-amber-500 text-amber-500 scale-110"
                      : "text-muted-foreground/60 hover:scale-110",
                  )}
                />
              </Button>
            ) : (
              <LicenseAccessDialog
                trigger={
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 cursor-pointer transition-all duration-200 hover:bg-muted/80"
                    aria-label={t("dialog.favorite_add_label")}
                    title={t("dialog.favorite_add_label")}
                  >
                    <Star
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-muted-foreground/60"
                    />
                  </Button>
                }
              />
            )}
          </div>
        )}

        {/* Meta badges */}
        {outlook ? (
          <div className="flex items-center gap-3 mt-3 flex-wrap">
            <Badge
              variant="outline"
              className={cn(
                "font-bold uppercase tracking-wider text-[10px] rounded-md",
                RISK_COLORS[outlook.risk].bg,
                RISK_COLORS[outlook.risk].text,
                RISK_COLORS[outlook.risk].border,
              )}
            >
              {t(`common.risk_levels.${outlook.risk}`)}
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                "font-semibold uppercase tracking-wider text-[10px] rounded-md",
                REGIME_COLORS[outlook.regime].bg,
                REGIME_COLORS[outlook.regime].text,
                REGIME_COLORS[outlook.regime].border,
              )}
            >
              {t(REGIME_LABEL_KEYS[outlook.regime])}
            </Badge>
            {outlook.suppressed && (
              <Badge
                variant="outline"
                className="font-semibold uppercase tracking-wider text-[10px] rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
              >
                {t("dialog.suppressed_badge")}
              </Badge>
            )}
            <EventRiskBadge context={macro} />
          </div>
        ) : (
          <div className="flex items-center gap-3 mt-3">
            <Skeleton className="h-5 w-16 rounded-md" />
            <Skeleton className="h-5 w-20 rounded-md" />
          </div>
        )}
        <Separator className="mt-4" />
      </DialogHeader>

      <div className="flex-1 min-h-0 flex flex-col space-y-6 p-4 overflow-y-auto">
        {chartLoading ? (
          // Loading lives here, not in the top bar: the dialog opened in place.
          <div
            role="status"
            className="flex items-center justify-center py-20 gap-2 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            {t("dialog.loading")}
          </div>
        ) : outlook ? (
          <>
            {/* Trading Plan */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-semibold">
                    {t("dialog.trading_plan")}
                  </h3>
                </div>
                <div className="flex items-center gap-1">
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
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                      ) : (
                        <Share2 data-icon="inline-start" />
                      )}
                    </Button>
                  )}
                </div>
              </div>

              {/* Custom SVG candlestick visual trade setup */}
              {outlook.signal === "neutral" || !tradingPlan || !asset ? (
                signalStatus === "unavailable" ? (
                  <Empty role="alert">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <AlertCircle aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>{t("dialog.signal_unavailable")}</EmptyTitle>
                      <EmptyDescription>
                        {t("dialog.signal_unavailable_note")}
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        type="button"
                        size="lg"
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
                ) : signalStatus === "pending" || signalStatus === "blocked" ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Target aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>{t("dialog.no_setup")}</EmptyTitle>
                      <EmptyDescription>
                        {t(`dialog.signal_${signalStatus}_note`)}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : outlook.suppressed ? (
                  <Card className="border border-amber-500/30 bg-amber-500/10">
                    <CardContent className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          {t("dialog.suppressed_badge")}
                        </span>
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
                    </CardContent>
                  </Card>
                ) : (
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Target aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>{t("dialog.no_setup")}</EmptyTitle>
                      <EmptyDescription>{t("dialog.no_setup_desc")}</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )
              ) : (
                <>
                  <TradeSetupChart
                    candles={candles}
                    plan={tradingPlan}
                    signal={outlook.signal}
                    assetType={asset.assetType}
                    currentPrice={currentPrice}
                    showEma20={showEma20}
                    showEma50={showEma50}
                    showEma200={showEma200}
                    showBollingerBands={showBollingerBands}
                    showVolume={showVolume}
                    showRsi={showRsi}
                    showZones={showZones}
                    showGrid={showGrid}
                    settings={
                      <TradeSetupChartSettings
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
                        showZones={showZones}
                        onShowZonesChange={setShowZones}
                        showGrid={showGrid}
                        onShowGridChange={setShowGrid}
                      />
                    }
                  />
                </>
              )}
            </div>

            <Separator />

            {/* Supporting evidence: historical backtest context */}
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold">
                  {t("dialog.decision_support")}
                </h3>
              </div>

              {/* Per-category alignment — bars with signed score (-100..+100) */}
              <Card className="border border-border bg-muted/50">
                <CardContent>
                  <CategoryScoreChart scores={outlook.categoryScores} />
                </CardContent>
              </Card>

              {/* Historical backtest + calibrated win-rate (one unit). Moved
                    up here, right under the category score. */}
              {backtestLoading ? (
                <Card
                  className="border border-border bg-muted/50"
                  role="status"
                >
                  <CardContent className="space-y-4">
                    <p className="text-xs text-muted-foreground">
                      {t("dialog.bt_loading")}
                    </p>
                    <Skeleton className="mx-auto size-24 rounded-full" />
                    <div className="flex items-stretch gap-3">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <Card
                          key={i}
                          className="flex-1 border border-border"
                          aria-hidden="true"
                        >
                          <CardContent className="flex flex-col gap-1">
                            <Skeleton className="h-5 w-16 max-w-full" />
                            <Skeleton className="h-3 w-20 max-w-full" />
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : backtestError ? (
                <Card className="border border-border bg-muted/50">
                  <Empty role="alert">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <AlertCircle aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>{t("dialog.bt_error")}</EmptyTitle>
                      <EmptyDescription>
                        {t("dialog.bt_error_desc")}
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        size="lg"
                        onClick={() => void retryBacktest()}
                        disabled={backtestFetching}
                        aria-busy={backtestFetching}
                      >
                        <RefreshCw data-icon="inline-start" />
                        {t("common.retry")}
                      </Button>
                    </EmptyContent>
                  </Empty>
                </Card>
              ) : backtest && backtest.trades > 0 ? (
                <Card className="border border-border bg-muted/50">
                  <CardContent className="space-y-4">
                    <div className="flex justify-center">
                      <WinRateRing
                        value={backtest.winRate}
                        label={t("dialog.bt_trades", {
                          count: backtest.trades,
                        })}
                      />
                    </div>
                    <div className="flex items-stretch gap-3">
                      <Card className="flex-1 border-border border">
                        <CardContent>
                          <div
                            className={cn(
                              "text-sm font-bold tracking-tight",
                              backtest.expectancy > 0
                                ? PALETTE.positive.text
                                : backtest.expectancy < 0
                                  ? PALETTE.negative.text
                                  : "",
                            )}
                          >
                            {backtest.expectancy.toFixed(2)}R
                          </div>
                          <CardDescription className="text-[10px] text-muted-foreground">
                            {t("dialog.bt_expectancy")}
                          </CardDescription>
                        </CardContent>
                      </Card>
                      <Card className="flex-1 border-border border">
                        <CardContent>
                          <div
                            className={cn(
                              "text-sm font-bold tracking-tight",
                              backtest.profitFactor >= 1
                                ? PALETTE.positive.text
                                : PALETTE.negative.text,
                            )}
                          >
                            {Number.isFinite(backtest.profitFactor)
                              ? backtest.profitFactor.toFixed(2)
                              : "∞"}
                          </div>
                          <CardDescription className="text-[10px] text-muted-foreground">
                            {t("dialog.bt_profit_factor")}
                          </CardDescription>
                        </CardContent>
                      </Card>
                      <Card className="flex-1 border-border border">
                        <CardContent>
                          <div className="text-sm font-bold tracking-tight text-rose-400">
                            -{backtest.maxDrawdownR.toFixed(2)}R
                          </div>
                          <CardDescription className="text-[10px] text-muted-foreground">
                            {t("dialog.bt_max_drawdown")}
                          </CardDescription>
                        </CardContent>
                      </Card>
                    </div>
                    {calibration && (
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between">
                          <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dialog.calibrated_winrate")} (
                            {t("dialog.grade_label")} {outlook.tier})
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-bold uppercase tracking-wider text-[10px] rounded-md",
                              calibration.winRate == null
                                ? "text-muted-foreground border-muted-foreground/30"
                                : calibration.winRate >= 0.5
                                  ? badgeClass(BADGE.positive)
                                  : badgeClass(BADGE.negative),
                            )}
                          >
                            {calibration.winRate == null
                              ? t("dialog.low_sample")
                              : `${Math.round(calibration.winRate * 100)}%`}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground leading-relaxed">
                          {calibration.sufficient
                            ? t("dialog.calib_sufficient", {
                                count: calibration.sample,
                              })
                            : t("dialog.calib_insufficient", {
                                count: calibration.sample,
                              })}
                          {calibration.regimeWinRate != null &&
                            ` ${t("dialog.calib_regime", {
                              regime: t(REGIME_LABEL_KEYS[outlook.regime]),
                              pct: Math.round(calibration.regimeWinRate * 100),
                            })}`}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <Card className="border border-amber-500/30 bg-amber-500/10">
                  <CardContent className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        {t("dialog.bt_insufficient_badge")}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-amber-700/90 dark:text-amber-300/90">
                      {t("dialog.bt_insufficient")}
                    </p>
                  </CardContent>
                </Card>
              )}

              {/* Fundamentals + analyst overlay (stocks only). Valuation,
                    consensus, and the next earnings date — context, not a
                    trigger. Hidden when Yahoo's v10 endpoint is unavailable. */}
              {assetFundamentals && (
                <Card className="border border-border bg-muted/50">
                  <CardContent className="space-y-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {t("dialog.fund_title")}
                      </CardTitle>
                      {typeof assetFundamentals.analystScore === "number" && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-bold uppercase tracking-wider text-[10px] rounded-md",
                            assetFundamentals.analystScore > 0.1
                              ? badgeClass(BADGE.positive)
                              : assetFundamentals.analystScore < -0.1
                                ? badgeClass(BADGE.negative)
                                : "text-muted-foreground border-muted-foreground/30",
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
                                assetFundamentals.analystScore > 0
                                  ? "dialog.fund_bullish"
                                  : "dialog.fund_bearish",
                              )}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-stretch gap-3">
                      <Card className="flex-1 border-border border">
                        <CardContent>
                          <div className="text-sm font-bold tracking-tight">
                            {typeof assetFundamentals.trailingPE === "number"
                              ? assetFundamentals.trailingPE.toFixed(1)
                              : "—"}
                          </div>
                          <CardDescription className="text-[10px] text-muted-foreground">
                            P/E
                          </CardDescription>
                        </CardContent>
                      </Card>
                      <Card className="flex-1 border-border border">
                        <CardContent>
                          <div className="text-sm font-bold tracking-tight">
                            {typeof assetFundamentals.priceToBook === "number"
                              ? assetFundamentals.priceToBook.toFixed(1)
                              : "—"}
                          </div>
                          <CardDescription className="text-[10px] text-muted-foreground">
                            P/B
                          </CardDescription>
                        </CardContent>
                      </Card>
                      <Card className="flex-1 border-border border">
                        <CardContent>
                          <div className="text-sm font-bold tracking-tight">
                            {typeof assetFundamentals.debtToEquity === "number"
                              ? `${(assetFundamentals.debtToEquity / 100).toFixed(1)}×`
                              : "—"}
                          </div>
                          <CardDescription className="text-[10px] text-muted-foreground">
                            D/E
                          </CardDescription>
                        </CardContent>
                      </Card>
                    </div>
                    {typeof assetFundamentals.nextEarningsMs === "number" && (
                      <p className="text-[10px] text-muted-foreground">
                        {t("dialog.fund_next_earnings", {
                          date: new Date(
                            assetFundamentals.nextEarningsMs,
                          ).toLocaleDateString(i18n.language),
                        })}
                        {typeof assetFundamentals.analystCount === "number"
                          ? ` • ${t("dialog.fund_analysts", {
                              count: assetFundamentals.analystCount,
                            })}`
                          : ""}
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Accumulation: equities daily OHLCV flow (US & ID stocks).
                    No neutral gate — flow context is useful pre-signal. */}
              {accumulation &&
                asset &&
                supportsAccumulation(asset.assetType) && (
                  <Card className="border border-border bg-muted/50">
                    <CardContent className="space-y-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {t("dialog.accumulation")}
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-bold uppercase tracking-wider text-[10px] rounded-md",
                            isNeutralFlow(accumulation.label)
                              ? "text-muted-foreground border-muted-foreground/30"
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
                      </div>
                      <div className="flex items-stretch gap-3">
                        <Card className="flex-1 border-border border">
                          <CardContent>
                            <div
                              className={cn(
                                "text-sm font-bold tracking-tight",
                                accumulation.breakdown.cmf > 0
                                  ? PALETTE.positive.text
                                  : accumulation.breakdown.cmf < 0
                                    ? PALETTE.negative.text
                                    : "text-muted-foreground",
                              )}
                            >
                              {`${accumulation.breakdown.cmf > 0 ? "+" : ""}${accumulation.breakdown.cmf.toFixed(2)}`}
                            </div>
                            <CardDescription className="text-[10px] text-muted-foreground">
                              {t("dialog.acc_cmf")}
                            </CardDescription>
                          </CardContent>
                        </Card>
                        <Card className="flex-1 border-border border">
                          <CardContent>
                            <div
                              className={cn(
                                "text-sm font-bold tracking-tight",
                                accumulation.breakdown.mfi > 50
                                  ? PALETTE.positive.text
                                  : accumulation.breakdown.mfi < 50
                                    ? PALETTE.negative.text
                                    : "text-muted-foreground",
                              )}
                            >
                              {accumulation.breakdown.mfi.toFixed(0)}
                            </div>
                            <CardDescription className="text-[10px] text-muted-foreground">
                              {t("dialog.acc_mfi")}
                            </CardDescription>
                          </CardContent>
                        </Card>
                        <Card className="flex-1 border-border border">
                          <CardContent>
                            <div
                              className={cn(
                                "text-sm font-bold tracking-tight",
                                accumulation.breakdown.upDownVolume > 0
                                  ? PALETTE.positive.text
                                  : accumulation.breakdown.upDownVolume < 0
                                    ? PALETTE.negative.text
                                    : "text-muted-foreground",
                              )}
                            >
                              {`${accumulation.breakdown.upDownVolume > 0 ? "+" : ""}${(accumulation.breakdown.upDownVolume * 100).toFixed(0)}%`}
                            </div>
                            <CardDescription className="text-[10px] text-muted-foreground">
                              {t("dialog.acc_updown")}
                            </CardDescription>
                          </CardContent>
                        </Card>
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {t("dialog.acc_days", {
                          days: accumulation.daysAnalyzed,
                        })}
                      </p>
                    </CardContent>
                  </Card>
                )}

              {/* Relative strength: excess return vs the asset's OWN index
                    (id→IHSG, us→S&P, crypto→BTC). Leadership confirms a trade. */}
              {relativeStrength && (
                <Card className="border border-border bg-muted/50">
                  <CardContent className="space-y-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {t("dialog.rs_title", {
                          benchmark:
                            relativeStrength.benchmark ??
                            t("dialog.rs_benchmark"),
                        })}
                      </CardTitle>
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-bold uppercase tracking-wider text-[10px] rounded-md",
                          relativeStrength.label === "outperform"
                            ? badgeClass(BADGE.positive)
                            : relativeStrength.label === "underperform"
                              ? badgeClass(BADGE.negative)
                              : "text-muted-foreground border-muted-foreground/30",
                        )}
                      >
                        {t(`dialog.rs_${relativeStrength.label}`)}
                      </Badge>
                    </div>
                    <div className="flex items-stretch gap-3">
                      {(["r1w", "r1m"] as const).map((key) => {
                        const v = relativeStrength[key];
                        return (
                          <Card
                            key={key}
                            className="flex-1 border-border border"
                          >
                            <CardContent>
                              <div
                                className={cn(
                                  "text-sm font-bold tracking-tight",
                                  typeof v !== "number"
                                    ? "text-muted-foreground"
                                    : v > 0
                                      ? PALETTE.positive.text
                                      : v < 0
                                        ? PALETTE.negative.text
                                        : "text-muted-foreground",
                                )}
                              >
                                {typeof v === "number"
                                  ? `${v > 0 ? "+" : ""}${v.toFixed(1)}%`
                                  : "—"}
                              </div>
                              <CardDescription className="text-[10px] text-muted-foreground">
                                {t(
                                  key === "r1w"
                                    ? "dialog.rs_1w"
                                    : "dialog.rs_1m",
                                )}
                              </CardDescription>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Smart money: derivatives positioning (Hyperliquid), with an
                    unavailable-feed fallback. One conditional unit, kept at the
                    bottom of the supporting evidence. */}
              {outlook.signal !== "neutral" &&
                (smartMoney ? (
                  <Card className="border border-border bg-muted/50">
                    <CardContent className="space-y-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {t("dialog.smart_money")}
                        </CardTitle>
                        <div className="text-right">
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-bold uppercase tracking-wider text-[10px] rounded-md",
                              isNeutralPositioning(smartMoney.label)
                                ? "text-muted-foreground border-muted-foreground/30"
                                : smartMoney.positioningScore > 0
                                  ? badgeClass(BADGE.positive)
                                  : badgeClass(BADGE.negative),
                            )}
                          >
                            {t(getSmartMoneyLabelKey(smartMoney.label), {
                              defaultValue: smartMoney.label,
                            })}
                            {smartMoney.flow && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium normal-case text-muted-foreground">
                                OI
                                {smartMoney.flow.oi === "up" ? (
                                  <ArrowUp className="h-3 w-3" />
                                ) : (
                                  <ArrowDown className="h-3 w-3" />
                                )}
                                {t("table.price")}
                                {smartMoney.flow.price === "up" ? (
                                  <ArrowUp className="h-3 w-3" />
                                ) : (
                                  <ArrowDown className="h-3 w-3" />
                                )}
                              </span>
                            )}
                          </Badge>
                        </div>
                      </div>
                      <div className="flex items-stretch gap-3">
                        <Card className="flex-1 border-border border">
                          <CardContent>
                            <div
                              className={cn(
                                "text-sm font-bold tracking-tight",
                                smartMoney.fundingRate == null
                                  ? "text-muted-foreground"
                                  : smartMoney.fundingRate > 0
                                    ? PALETTE.positive.text
                                    : smartMoney.fundingRate < 0
                                      ? PALETTE.negative.text
                                      : "",
                              )}
                            >
                              {smartMoney.fundingRate != null
                                ? `${(smartMoney.fundingRate * 100).toFixed(4)}%`
                                : "—"}
                            </div>
                            <CardDescription className="text-[10px] text-muted-foreground">
                              {t("dialog.funding")}
                            </CardDescription>
                          </CardContent>
                        </Card>
                        <Card className="flex-1 border-border border">
                          <CardContent>
                            <div
                              className={cn(
                                "text-sm font-bold tracking-tight",
                                smartMoney.openInterestDelta == null
                                  ? "text-muted-foreground"
                                  : smartMoney.openInterestDelta > 0
                                    ? PALETTE.positive.text
                                    : smartMoney.openInterestDelta < 0
                                      ? PALETTE.negative.text
                                      : "",
                              )}
                            >
                              {smartMoney.openInterestDelta != null
                                ? `${smartMoney.openInterestDelta > 0 ? "+" : ""}${(smartMoney.openInterestDelta * 100).toFixed(1)}%`
                                : "—"}
                            </div>
                            <CardDescription className="text-[10px] text-muted-foreground">
                              {t("dialog.oi_24h")}
                            </CardDescription>
                          </CardContent>
                        </Card>
                        <Card className="flex-1 border-border border">
                          <CardContent>
                            <div className="text-sm font-bold tracking-tight">
                              {smartMoney.longShortRatio != null
                                ? smartMoney.longShortRatio.toFixed(2)
                                : "—"}
                            </div>
                            <CardDescription className="text-[10px] text-muted-foreground">
                              {t("dialog.long_short")}
                            </CardDescription>
                          </CardContent>
                        </Card>
                      </div>
                    </CardContent>
                  </Card>
                ) : smartMoneyUnavailable && asset?.assetType === "crypto" ? (
                  <Card className="border border-border bg-muted/50">
                    <Empty role="alert">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <AlertCircle aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>{t("dialog.sm_unavailable_title")}</EmptyTitle>
                        <EmptyDescription>
                          {t("dialog.sm_unavailable_desc")}
                        </EmptyDescription>
                      </EmptyHeader>
                      <EmptyContent>
                        <Button
                          size="lg"
                          onClick={() => void handleRetrySmartMoney()}
                          disabled={isRetryingSmartMoney}
                          aria-busy={isRetryingSmartMoney}
                        >
                          <RefreshCw data-icon="inline-start" />
                          {t("dialog.sm_retry")}
                        </Button>
                      </EmptyContent>
                    </Empty>
                  </Card>
                ) : null)}

              {/* Market context vs the leading benchmark for the asset's
                    class (BTC for crypto, IHSG for ID stocks, S&P 500 for US
                    stocks). One conditional unit keyed off the asset type. */}
              {outlook.signal !== "neutral" &&
                (asset?.assetType === "crypto" && marketContext ? (
                  <Card className="border border-border bg-muted/50">
                    <CardContent className="space-y-1">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {t("dialog.crypto_context")}
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground leading-relaxed">
                        {t("dialog.crypto_context_desc", {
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
                            fightsBenchmark(
                              outlook.signal,
                              marketContext.riskState,
                            )
                              ? "dialog.crypto_fighting"
                              : "dialog.crypto_aligned",
                          ),
                        })}
                      </CardDescription>
                    </CardContent>
                  </Card>
                ) : asset?.assetType === "id-stock" && idxContext ? (
                  <Card className="border border-border bg-muted/50">
                    <CardContent className="space-y-1">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {t("dialog.idx_context")}
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground leading-relaxed">
                        {t("dialog.idx_context_desc", {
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
                            fightsBenchmark(
                              outlook.signal,
                              idxContext.riskState,
                            )
                              ? "dialog.idx_fighting"
                              : "dialog.idx_aligned",
                          ),
                        })}
                      </CardDescription>
                    </CardContent>
                  </Card>
                ) : asset?.assetType === "us-stock" && usContext ? (
                  <Card className="border border-border bg-muted/50">
                    <CardContent className="space-y-1">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {t("dialog.us_context")}
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground leading-relaxed">
                        {t("dialog.us_context_desc", {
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
                        })}
                      </CardDescription>
                    </CardContent>
                  </Card>
                ) : null)}

              {/* Macro agenda, seasonality and flow references: context only, shown with or without a signal. */}
              <MacroContextCard context={macro} />
            </div>

            <Separator />

            {/* Technical Indicators */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-4">
                <Activity className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold">
                  {t("dialog.indicators")}
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <IndicatorItem
                  label="RSI (14)"
                  value={outlook.indicators.rsi.toFixed(1)}
                  status={
                    outlook.indicators.rsi > 70
                      ? "overbought"
                      : outlook.indicators.rsi < 30
                        ? "oversold"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label="EMA 20"
                  value={formatPrice(
                    outlook.indicators.ema20,
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label="EMA 50"
                  value={formatPrice(
                    outlook.indicators.ema50,
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label="EMA 200"
                  value={formatPrice(
                    outlook.indicators.ema200,
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label="MACD"
                  value={outlook.indicators.macd.histogram.toFixed(2)}
                  status={
                    outlook.indicators.macd.histogram > 0
                      ? "bullish"
                      : "bearish"
                  }
                />
                <IndicatorItem
                  label="ADX"
                  value={outlook.indicators.adx.toFixed(1)}
                  status={
                    outlook.indicators.adx > 25
                      ? "bullish"
                      : outlook.indicators.adx < 20
                        ? "bearish"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label="DMI +DI/-DI"
                  value={`${outlook.indicators.plusDI.toFixed(1)} / ${outlook.indicators.minusDI.toFixed(1)}`}
                  status={
                    outlook.indicators.plusDI > outlook.indicators.minusDI
                      ? "bullish"
                      : outlook.indicators.plusDI < outlook.indicators.minusDI
                        ? "bearish"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label="ATR"
                  value={formatPrice(outlook.indicators.atr, asset?.assetType)}
                />
                <IndicatorItem
                  label="StochRSI"
                  value={outlook.indicators.stochRSI.toFixed(1)}
                  status={
                    outlook.indicators.stochRSI > 80
                      ? "overbought"
                      : outlook.indicators.stochRSI < 20
                        ? "oversold"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label="BB %B"
                  value={`${(outlook.indicators.bollingerBands.percentB * 100).toFixed(0)}%`}
                  status={
                    outlook.indicators.bollingerBands.percentB > 0.8
                      ? "overbought"
                      : outlook.indicators.bollingerBands.percentB < 0.2
                        ? "oversold"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label={t("dialog.support")}
                  value={formatPrice(
                    outlook.indicators.support,
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label={t("dialog.resistance")}
                  value={formatPrice(
                    outlook.indicators.resistance,
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label={t("dialog.obv_trend")}
                  value={t(`dialog.obv_${outlook.indicators.obvTrend}`)}
                  status={
                    outlook.indicators.obvTrend === "rising"
                      ? "bullish"
                      : outlook.indicators.obvTrend === "falling"
                        ? "bearish"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label={t("dialog.volume_spike")}
                  value={
                    outlook.indicators.volumeSpike
                      ? t("common.yes")
                      : t("common.no")
                  }
                  status={outlook.indicators.volumeSpike ? "bullish" : "normal"}
                />
                <IndicatorItem
                  label={t("dialog.rsi_divergence")}
                  value={
                    outlook.indicators.rsiDivergence === "none"
                      ? t("dialog.divergence_none")
                      : outlook.indicators.rsiDivergence === "bullish"
                        ? t("dialog.fund_bullish")
                        : t("dialog.fund_bearish")
                  }
                  status={
                    outlook.indicators.rsiDivergence === "bullish"
                      ? "bullish"
                      : outlook.indicators.rsiDivergence === "bearish"
                        ? "bearish"
                        : "normal"
                  }
                />
                <IndicatorItem
                  label="Fib 0.618"
                  value={formatPrice(
                    outlook.indicators.fibLevels[0.618],
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label={t("dialog.swing_high")}
                  value={formatPrice(
                    outlook.indicators.recentSwingHigh,
                    asset?.assetType,
                  )}
                />
                <IndicatorItem
                  label={t("dialog.swing_low")}
                  value={formatPrice(
                    outlook.indicators.recentSwingLow,
                    asset?.assetType,
                  )}
                />
              </div>
            </div>

            <Separator />

            {/* Analysis */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold">
                  {t("dialog.analysis")}
                </h3>
              </div>
              <div className="space-y-4">
                <AnalysisItem
                  icon={TrendingUp}
                  title={t("table.trend")}
                  text={resolveAnalysisText(t, outlook.analysis.trend)}
                />
                <AnalysisItem
                  icon={Activity}
                  title={t("table.volume")}
                  text={resolveAnalysisText(t, outlook.analysis.volume)}
                />
                <AnalysisItem
                  icon={Gauge}
                  title={t("dialog.cat_momentum")}
                  text={resolveAnalysisText(t, outlook.analysis.momentum)}
                />
              </div>
            </div>
          </>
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

function AnalysisItem({
  icon: Icon,
  title,
  text,
}: {
  icon: React.ElementType;
  title: string;
  text: string;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <div>
        <div className="text-xs font-semibold mb-0.5">{title}</div>
        <p className="text-xs text-muted-foreground leading-relaxed">{text}</p>
      </div>
    </div>
  );
}

function IndicatorItem({
  label,
  value,
  status,
}: {
  label: string;
  value: string;
  status?: string;
}) {
  return (
    <Card className="border border-border bg-muted/50 overflow-hidden">
      <CardContent>
        <div className="text-[10px] text-muted-foreground">{label}</div>
        <div
          className={cn(
            "text-xs font-semibold",
            INDICATOR_STATUS_COLORS[(status ?? "normal") as IndicatorStatus],
          )}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  );
}
