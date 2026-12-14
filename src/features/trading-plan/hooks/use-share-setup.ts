import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { buildTradeSetupModel } from "@/features/trading-plan/model/trade-setup-model";
import {
  buildShareCardSvg,
  buildShareMessage,
  svgToPngBlob,
  shareOrDownloadPng,
  SHARE_CARD_SIZE,
} from "@/features/trading-plan/model/share-card";
import type {
  ChartMarker,
  RunnerLadder,
} from "@/features/trading-plan/model/trade-setup-model";
import type { ChartTimeframe } from "@/features/trading-plan/model/chart-indicators";
import type { TradingPlan, AssetType, SignalDirection } from "@/types/asset";
import type { TrendDirection } from "@/types/market";
import type { NormalizedYahooCandle } from "@/core/market/candles";

interface ShareSetupOptions {
  symbol: string;
  name: string;
  signal: SignalDirection;
  trend?: TrendDirection;
  strength: number;
  /** Signal tier (A/B/C) shown as the grade badge. */
  grade?: string;
  currentPrice: number;
  assetType: AssetType;
  candles: NormalizedYahooCandle[];
  tradingPlan: TradingPlan | null;
  isPosition?: boolean;
  /** A closed position labels the right-hand price as the close price. */
  closed?: boolean;
  /** Why a closed position ended, as an uppercase fragment (e.g. "TP2", "SL"). */
  closeReason?: string;
  entryPrice?: number;
  pnlPct?: number;
  pnlR?: number;
  /** Entry/close annotations to plot on the share card (journal/position). */
  markers?: ChartMarker[];
  /** Live chart timeframe, viewport & overlay toggles so Share PNG matches screen. */
  timeframe?: ChartTimeframe;
  viewport?: { start: number; span: number } | null;
  changePercent?: number;
  runner?: RunnerLadder;
  showRibbon?: boolean;
  showKeyLevels?: boolean;
  showEma20?: boolean;
  showEma50?: boolean;
  showEma200?: boolean;
  showBollingerBands?: boolean;
  showVolume?: boolean;
  showRsi?: boolean;
  showStochRsi?: boolean;
  showZones?: boolean;
  showGrid?: boolean;
}

export function useShareSetup() {
  const { t, i18n } = useTranslation();
  const [isSharing, setIsSharing] = useState(false);

  const shareSetup = async (options: ShareSetupOptions) => {
    const {
      symbol,
      name,
      signal,
      trend,
      strength,
      grade,
      currentPrice,
      assetType,
      candles,
      tradingPlan,
      isPosition = false,
      closed = false,
      closeReason,
      entryPrice,
      pnlPct,
      pnlR,
      markers,
      timeframe,
      viewport,
      changePercent,
      runner,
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
    } = options;

    if (!tradingPlan || !symbol) return;
    setIsSharing(true);
    try {
      const model = buildTradeSetupModel(
        candles,
        tradingPlan,
        signal,
        currentPrice,
      );
      const shareMeta = {
        symbol,
        name,
        trend,
        strength,
        grade,
        currentPrice,
        assetType,
        candles,
        isPosition,
        closed,
        closeReason,
        entryPrice,
        pnlPct,
        pnlR,
        locale: i18n.language,
        markers,
        timeframe,
        viewport,
        changePercent,
        runner,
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
      };
      const svg = buildShareCardSvg(model, shareMeta, t);
      const blob = await svgToPngBlob(
        svg,
        SHARE_CARD_SIZE.width,
        SHARE_CARD_SIZE.height,
      );
      const filename = isPosition
        ? `${symbol}-position.png`
        : `${symbol}-setup.png`;
      const message = buildShareMessage(model, shareMeta, t);
      const result = await shareOrDownloadPng(blob, filename, message);

      if (result === "downloaded_with_caption") {
        toast.success(t("toasts.share.downloaded_with_caption"));
      } else if (isPosition) {
        toast.success(
          t(
            result === "shared"
              ? "toasts.share.position_shared"
              : "toasts.share.position_downloaded",
          ),
        );
      } else {
        toast.success(
          t(
            result === "shared"
              ? "toasts.share.signal_shared"
              : "toasts.share.signal_downloaded",
          ),
        );
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        toast.error(
          t(
            isPosition
              ? "toasts.share.position_error"
              : "toasts.share.signal_error",
          ),
        );
      }
    } finally {
      setIsSharing(false);
    }
  };

  return { isSharing, shareSetup };
}
