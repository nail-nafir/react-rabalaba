import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { FilterGroup } from "@/components/shared/filter-group";
import { BADGE, PALETTE, badgeClass } from "@/constants/taxonomy/palette";
import { useIsMobile } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { useAppDispatch } from "@/store/hooks";
import { uiActions } from "@/store/slices/ui-slice";
import { PriceActionChart } from "@/features/learn/components/price-action-chart";
import {
  CALCULATOR_PRESETS,
  QUICK_CAPITAL_VALUES,
  QUICK_RISK_PERCENTS,
  buildCalculatorViewModel,
  buildOrderPlanSummaryText,
  computeSnappedTarget,
  defaultCapitalForCurrency,
  formatCalculatorCurrency,
  formatQuickCapitalChip,
  formatQuickCapitalShort,
  parseCalculatorNumber,
  roundCalculatorPrice,
  type CalculatorCurrency,
  type PresetCategory,
  type TradeDirection,
} from "@/features/learn/model/calculator-model";

const COMPACT_BADGE_CLASS =
  "rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider leading-tight whitespace-nowrap shrink-0";

const QUICK_CHIP_BASE_CLASS =
  "h-7 w-full rounded-md border px-1 text-[11px] font-semibold tabular-nums transition-all duration-150 cursor-pointer select-none flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const QUICK_CHIP_ACTIVE_CLASS =
  "border-primary bg-primary/15 text-primary font-bold ring-1 ring-primary/40 shadow-xs";

const QUICK_CHIP_IDLE_CLASS =
  "border-border bg-card text-muted-foreground hover:border-primary/50 hover:bg-muted/40 hover:text-foreground";

type ScenarioFilterValue = PresetCategory | "custom" | "";

interface RiskCalculatorProps {
  currency?: CalculatorCurrency;
  onCurrencyChange?: (curr: CalculatorCurrency) => void;
  header?: React.ReactNode;
}

export const RiskCalculator: React.FC<RiskCalculatorProps> = ({
  currency: externalCurrency,
  onCurrencyChange,
  header,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isMobile = useIsMobile();

  const [internalCurrency, setInternalCurrency] =
    useState<CalculatorCurrency>("USD");
  const currency = externalCurrency ?? internalCurrency;

  const [direction, setDirection] = useState<TradeDirection>("long");
  const [activePreset, setActivePreset] = useState<PresetCategory | null>(
    "stock",
  );
  const [riskPercent, setRiskPercent] = useState<number>(1.0);

  const [accountBalance, setAccountBalance] = useState<number>(10000);
  const [capitalInput, setCapitalInput] = useState<string>("10000");

  const [entryPrice, setEntryPrice] = useState<number>(100);
  const [entryInput, setEntryInput] = useState<string>("100");

  const [stopLossPrice, setStopLossPrice] = useState<number>(95);
  const [slInput, setSlInput] = useState<string>("95");

  const [targetPrice, setTargetPrice] = useState<number>(115);
  const [tpInput, setTpInput] = useState<string>("115");

  const [copied, setCopied] = useState<boolean>(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const syncPriceState = (nextEntry: number, nextSl: number, nextTp: number) => {
    setEntryPrice(nextEntry);
    setEntryInput(String(nextEntry));
    setStopLossPrice(nextSl);
    setSlInput(String(nextSl));
    setTargetPrice(nextTp);
    setTpInput(String(nextTp));
  };

  const handleCurrencySwitch = (next: CalculatorCurrency) => {
    if (onCurrencyChange) {
      onCurrencyChange(next);
    } else {
      setInternalCurrency(next);
    }
    const nextCap = defaultCapitalForCurrency(next);
    setAccountBalance(nextCap);
    setCapitalInput(String(nextCap));

    const presetKey = activePreset ?? "stock";
    setActivePreset(presetKey);
    const preset = CALCULATOR_PRESETS[direction][presetKey][next];
    syncPriceState(preset.entry, preset.sl, preset.tp);
  };

  const handleApplyPreset = (
    presetKey: PresetCategory,
    dir: TradeDirection = direction,
  ) => {
    setActivePreset(presetKey);
    const preset = CALCULATOR_PRESETS[dir][presetKey][currency];
    syncPriceState(preset.entry, preset.sl, preset.tp);
  };

  const handleSwitchDirection = (nextDir: TradeDirection) => {
    setDirection(nextDir);
    if (activePreset) {
      const preset = CALCULATOR_PRESETS[nextDir][activePreset][currency];
      syncPriceState(preset.entry, preset.sl, preset.tp);
      return;
    }

    if (entryPrice > 0 && stopLossPrice > 0 && targetPrice > 0) {
      const slDist = Math.abs(entryPrice - stopLossPrice);
      const tpDist = Math.abs(targetPrice - entryPrice);
      const nextSl =
        nextDir === "long"
          ? roundCalculatorPrice(entryPrice - slDist, entryPrice, currency)
          : roundCalculatorPrice(entryPrice + slDist, entryPrice, currency);
      const nextTp =
        nextDir === "long"
          ? roundCalculatorPrice(entryPrice + tpDist, entryPrice, currency)
          : roundCalculatorPrice(entryPrice - tpDist, entryPrice, currency);
      syncPriceState(entryPrice, nextSl, nextTp);
    }
  };

  const handleReset = () => {
    const defaultDir: TradeDirection = "long";
    setDirection(defaultDir);
    setActivePreset("stock");
    setRiskPercent(1.0);
    const defaultCap = defaultCapitalForCurrency(currency);
    setAccountBalance(defaultCap);
    setCapitalInput(String(defaultCap));
    const preset = CALCULATOR_PRESETS[defaultDir].stock[currency];
    syncPriceState(preset.entry, preset.sl, preset.tp);
  };

  const handlePriceDraftChange = (
    field: "entry" | "sl" | "tp",
    raw: string,
  ) => {
    const numeric = parseCalculatorNumber(raw, currency);
    setActivePreset(null);

    const nextEntry = field === "entry" ? numeric : entryPrice;
    const nextSl = field === "sl" ? numeric : stopLossPrice;
    const nextTp = field === "tp" ? numeric : targetPrice;

    if (field === "entry") {
      setEntryInput(raw);
      setEntryPrice(numeric);
    } else if (field === "sl") {
      setSlInput(raw);
      setStopLossPrice(numeric);
    } else {
      setTpInput(raw);
      setTargetPrice(numeric);
    }

    if (nextTp > nextEntry && nextSl < nextEntry) {
      setDirection("long");
    } else if (nextTp < nextEntry && nextSl > nextEntry) {
      setDirection("short");
    }
  };

  const handleAdjustChartLevel = (target: "tp" | "sl", nextPrice: number) => {
    setActivePreset(null);
    if (target === "tp") {
      setTargetPrice(nextPrice);
      setTpInput(String(nextPrice));
    } else {
      setStopLossPrice(nextPrice);
      setSlInput(String(nextPrice));
    }
  };

  const handleSetTargetRR = (ratio: number) => {
    const nextTarget = computeSnappedTarget(
      entryPrice,
      stopLossPrice,
      ratio,
      currency,
    );
    if (nextTarget === null) return;
    setTargetPrice(nextTarget);
    setTpInput(String(nextTarget));
    setActivePreset(null);
  };

  const stats = useMemo(
    () =>
      buildCalculatorViewModel({
        accountBalance,
        riskPercent,
        entryPrice,
        stopLossPrice,
        targetPrice,
      }),
    [accountBalance, riskPercent, entryPrice, stopLossPrice, targetPrice],
  );

  useEffect(() => {
    const values = [
      entryPrice,
      stopLossPrice,
      targetPrice,
      riskPercent,
      stats.riskRewardRatio,
      stats.stopPercentDistance,
      stats.targetPercentDistance,
      stats.breakevenWinrate,
    ];
    if (!values.every(Number.isFinite)) {
      dispatch(uiActions.setPageResearchContext(null));
      return;
    }

    dispatch(
      uiActions.setPageResearchContext({
        kind: "calculator",
        currency,
        direction: stats.isLong ? "long" : stats.isShort ? "short" : "invalid",
        entry: entryPrice,
        stopLoss: stopLossPrice,
        target: targetPrice,
        riskPercent,
        riskRewardRatio: stats.riskRewardRatio,
        stopPercentDistance: stats.stopPercentDistance,
        targetPercentDistance: stats.targetPercentDistance,
        breakevenWinrate: stats.breakevenWinrate,
        isValid: stats.isValidSetup,
      }),
    );
  }, [
    currency,
    dispatch,
    entryPrice,
    stopLossPrice,
    targetPrice,
    riskPercent,
    stats.isLong,
    stats.isShort,
    stats.isValidSetup,
    stats.riskRewardRatio,
    stats.stopPercentDistance,
    stats.targetPercentDistance,
    stats.breakevenWinrate,
  ]);

  useEffect(
    () => () => {
      dispatch(uiActions.setPageResearchContext(null));
    },
    [dispatch],
  );

  const handleCopyPlan = () => {
    if (!stats.canCalculate) return;
    const text = buildOrderPlanSummaryText({
      directionLabel: stats.isLong
        ? t("calculator.direction_long")
        : t("calculator.direction_short"),
      currency,
      accountBalance,
      riskPercent,
      entryPrice,
      stopLossPrice,
      targetPrice,
      viewModel: stats,
      labels: {
        entry: t("calculator.entry_price"),
        sl: t("calculator.stop_loss_price"),
        tp: t("calculator.target_price"),
        size: t("calculator.position_units"),
        risk: t("calculator.max_risk"),
        reward: t("calculator.potential_gain"),
        rr: t("calculator.risk_reward"),
        breakeven: t("calculator.breakeven_winrate"),
      },
    });
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
  };

  const currPrefix = currency === "USD" ? "$" : "Rp";
  const quickCapitalValues = QUICK_CAPITAL_VALUES[currency];
  const validationHintId = !stats.canCalculate
    ? "calculator-validation-hint"
    : undefined;

  const riskLevelBadgeTone =
    stats.riskLevel === "safe"
      ? badgeClass(BADGE.positive)
      : stats.riskLevel === "moderate"
        ? badgeClass(BADGE.warning)
        : badgeClass(BADGE.negative);

  const unitsDisplay =
    stats.positionUnits > 0
      ? stats.positionUnits.toLocaleString("en-US", {
          maximumFractionDigits: stats.positionUnits < 1 ? 4 : 2,
        })
      : "0.00";

  const tpCapitalPct =
    accountBalance > 0
      ? (stats.potentialRewardDollar / accountBalance) * 100
      : 0;
  const clampedMarkerPct = stats.canCalculate
    ? Math.max(6, Math.min(94, stats.breakevenWinrate))
    : 50;

  const scenarioOptions: Array<{ value: ScenarioFilterValue; label: string }> = [
    { value: "stock", label: t("calculator.scenario_short.stock") },
    { value: "crypto", label: t("calculator.scenario_short.crypto") },
    { value: "gold", label: t("calculator.scenario_short.gold") },
  ];
  if (isMobile && activePreset === null) {
    scenarioOptions.push({
      value: "custom",
      label: t("calculator.custom_badge"),
    });
  }
  const scenarioFilterValue: ScenarioFilterValue =
    activePreset ?? (isMobile ? "custom" : "");

  return (
    <div className={header ? "flex flex-col gap-8" : "flex flex-col gap-4"}>
      {/* Top Global Bar aligned identically with max-w-7xl pages */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        {header ?? (
          <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">
            {t("calculator.calculator_title")}
          </h2>
        )}

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <FilterGroup
            value={direction}
            options={[
              { value: "long", label: t("calculator.direction_long") },
              { value: "short", label: t("calculator.direction_short") },
            ]}
            onChange={handleSwitchDirection}
            aria-label={t("calculator.direction_setup")}
          />

          <FilterGroup
            value={currency}
            options={[
              { value: "USD", label: t("calculator.currency_usd") },
              { value: "IDR", label: t("calculator.currency_idr") },
            ]}
            onChange={handleCurrencySwitch}
            aria-label={t("calculator.account_capital")}
          />
        </div>
      </div>

      {header && <Separator />}

      {/* 3 Independent Breathing Cards (Opsi 1: RabaLaba Terminal Triad + 104-Bar Fractal Chart) */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[296px_minmax(0,1fr)_296px] xl:grid-cols-[320px_minmax(0,1fr)_320px]">
        {/* CARD 1 (Left): Tactical Configuration */}
        <Card className="flex flex-col justify-between gap-3 ring-0 border border-border bg-card p-4">
          <div className="space-y-3">
            {/* Header + Inline Reset */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("calculator.triptych_config_heading")}
                </span>
                {activePreset === null && (
                  <Badge
                    variant="outline"
                    className={cn(
                      COMPACT_BADGE_CLASS,
                      badgeClass(BADGE.warning),
                    )}
                  >
                    {t("calculator.custom_badge")}
                  </Badge>
                )}
              </div>

              <Button
                id="btn-calculator-reset"
                type="button"
                variant="link"
                size="icon"
                onClick={handleReset}
                title={t("calculator.reset")}
                aria-label={t("calculator.reset")}
                className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>

            {/* Existing RabaLaba FilterGroup Scenario Switcher */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t("calculator.scenario_label")}
              </span>
              <FilterGroup
                value={scenarioFilterValue}
                options={scenarioOptions}
                onChange={(val) => {
                  if (val === "stock" || val === "crypto" || val === "gold") {
                    handleApplyPreset(val);
                  }
                }}
                aria-label={t("calculator.tab_preset")}
              />
            </div>

            {/* Modal Akun Sub-Container */}
            <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="account-capital"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  {t("calculator.account_capital")}
                </label>
                <Badge
                  variant="outline"
                  className={cn(COMPACT_BADGE_CLASS, badgeClass(BADGE.neutral))}
                >
                  {currency}
                </Badge>
              </div>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold text-muted-foreground select-none"
                >
                  {currPrefix}
                </span>
                <Input
                  id="account-capital"
                  name="accountCapital"
                  type="text"
                  inputMode="decimal"
                  value={capitalInput}
                  aria-invalid={!stats.hasValidCapital}
                  aria-describedby={validationHintId}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCapitalInput(raw);
                    setAccountBalance(parseCalculatorNumber(raw, currency));
                  }}
                  className="h-9 pl-8 text-sm font-bold tabular-nums"
                />
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {quickCapitalValues.map((amt) => {
                  const isSelected = accountBalance === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setAccountBalance(amt);
                        setCapitalInput(String(amt));
                      }}
                      className={cn(
                        QUICK_CHIP_BASE_CLASS,
                        isSelected
                          ? QUICK_CHIP_ACTIVE_CLASS
                          : QUICK_CHIP_IDLE_CLASS,
                      )}
                    >
                      {currency === "USD"
                        ? formatQuickCapitalChip(amt, currency)
                        : formatQuickCapitalShort(amt, currency)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Risk per Trade Sub-Container */}
            <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="risk-percent"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  {t("calculator.triptych_risk_short_label")}
                </label>
                <Badge
                  variant="outline"
                  className={cn(COMPACT_BADGE_CLASS, riskLevelBadgeTone)}
                >
                  {t(`calculator.risk_levels.${stats.riskLevel}`)}
                </Badge>
              </div>
              <div className="flex items-baseline justify-between gap-2 tabular-nums">
                <span className="text-xl font-black tracking-tight text-foreground leading-none">
                  {riskPercent.toFixed(1)}%
                </span>
                <span className="text-xs font-semibold text-muted-foreground">
                  ={" "}
                  <strong className="text-foreground">
                    {formatCalculatorCurrency(stats.maxRiskDollar, currency)}
                  </strong>
                </span>
              </div>
              <input
                id="risk-percent"
                name="riskPercent"
                type="range"
                min="0.1"
                max="5.0"
                step="0.1"
                value={riskPercent}
                aria-valuetext={`${riskPercent.toFixed(1)}% (${formatCalculatorCurrency(stats.maxRiskDollar, currency)})`}
                onChange={(e) => setRiskPercent(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-muted accent-primary"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_RISK_PERCENTS.map((pct) => {
                  const isSelected = Math.abs(riskPercent - pct) < 0.05;
                  return (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setRiskPercent(pct)}
                      className={cn(
                        QUICK_CHIP_BASE_CLASS,
                        isSelected
                          ? QUICK_CHIP_ACTIVE_CLASS
                          : QUICK_CHIP_IDLE_CLASS,
                      )}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Level Harga Sub-Container with Existing shadcn Input */}
            <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {t("calculator.triptych_price_levels")}
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="target-price"
                    className={cn(
                      "flex w-20 shrink-0 items-center justify-between text-xs font-semibold tabular-nums",
                      PALETTE.positive.textStrong,
                    )}
                  >
                    <span>TP</span>
                    <span>
                      {stats.targetPercentDistance > 0
                        ? `+${stats.targetPercentDistance.toFixed(1)}%`
                        : "0.0%"}
                    </span>
                  </label>
                  <div className="relative min-w-0 flex-1">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold select-none",
                        PALETTE.positive.textStrong,
                      )}
                    >
                      {currPrefix}
                    </span>
                    <Input
                      id="target-price"
                      name="targetPrice"
                      type="text"
                      inputMode="decimal"
                      value={tpInput}
                      aria-label={t("calculator.target_price")}
                      aria-invalid={!stats.isValidSetup}
                      aria-describedby={validationHintId}
                      onChange={(e) =>
                        handlePriceDraftChange("tp", e.target.value)
                      }
                      className={cn(
                        "pl-8 text-right text-sm font-bold tabular-nums",
                        PALETTE.positive.border,
                        PALETTE.positive.textStrong,
                      )}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="entry-price"
                    className="flex w-20 shrink-0 items-center justify-between text-xs font-semibold text-muted-foreground tabular-nums"
                  >
                    <span>Entry</span>
                    <span>0R</span>
                  </label>
                  <div className="relative min-w-0 flex-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold text-muted-foreground select-none"
                    >
                      {currPrefix}
                    </span>
                    <Input
                      id="entry-price"
                      name="entryPrice"
                      type="text"
                      inputMode="decimal"
                      value={entryInput}
                      aria-label={t("calculator.entry_price")}
                      aria-invalid={!stats.isValidSetup}
                      aria-describedby={validationHintId}
                      onChange={(e) =>
                        handlePriceDraftChange("entry", e.target.value)
                      }
                      className="pl-8 text-right text-sm font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="stop-loss-price"
                    className={cn(
                      "flex w-20 shrink-0 items-center justify-between text-xs font-semibold tabular-nums",
                      PALETTE.negative.textStrong,
                    )}
                  >
                    <span>SL</span>
                    <span>
                      {stats.stopPercentDistance > 0
                        ? `-${stats.stopPercentDistance.toFixed(1)}%`
                        : "0.0%"}
                    </span>
                  </label>
                  <div className="relative min-w-0 flex-1">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-bold select-none",
                        PALETTE.negative.textStrong,
                      )}
                    >
                      {currPrefix}
                    </span>
                    <Input
                      id="stop-loss-price"
                      name="stopLossPrice"
                      type="text"
                      inputMode="decimal"
                      value={slInput}
                      aria-label={t("calculator.stop_loss_price")}
                      aria-invalid={!stats.isValidSetup}
                      aria-describedby={validationHintId}
                      onChange={(e) =>
                        handlePriceDraftChange("sl", e.target.value)
                      }
                      className={cn(
                        "pl-8 text-right text-sm font-bold tabular-nums",
                        PALETTE.negative.border,
                        PALETTE.negative.textStrong,
                      )}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* CARD 2 (Center): 104-Bar Fractal Candlestick Chart */}
        <PriceActionChart
          currency={currency}
          direction={direction}
          presetCategory={activePreset}
          entryPrice={entryPrice}
          stopLossPrice={stopLossPrice}
          targetPrice={targetPrice}
          viewModel={stats}
          validationHintId={validationHintId}
          onAdjustLevel={handleAdjustChartLevel}
          onSnapRR={handleSetTargetRR}
        />

        {/* CARD 3 (Right): Execution Telemetry & Risk Survival */}
        <Card className="flex flex-col justify-between gap-3 ring-0 border border-border bg-card p-4">
          <div className="space-y-3">
            {/* 1. Hero Allocation Well */}
            <div className="rounded-lg border border-border bg-muted/50 p-3 tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("calculator.triptych_output_heading")}
                </span>
                <Badge
                  variant="outline"
                  className={cn(COMPACT_BADGE_CLASS, badgeClass(BADGE.accent))}
                >
                  {t("calculator.capital_ratio_short", {
                    ratio: stats.capitalSizingRatio.toFixed(1),
                  })}
                </Badge>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span
                  className={cn(
                    "text-4xl font-black tracking-tight leading-none",
                    stats.canCalculate
                      ? "text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {unitsDisplay}
                </span>
                <span className="text-xs font-semibold text-muted-foreground">
                  {t("calculator.unit_suffix")}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-xs text-muted-foreground">
                <span>{t("calculator.triptych_position_value_short")}</span>
                <strong className="text-foreground">
                  {formatCalculatorCurrency(stats.totalPositionValue, currency)}
                </strong>
              </div>
            </div>

            {/* 2. Dual Asymmetric Outcome Contrast */}
            <div className="grid grid-cols-2 gap-2 tabular-nums">
              <div
                className={cn(
                  "min-w-0 rounded-lg border p-3",
                  BADGE.negative.border,
                  BADGE.negative.bg,
                )}
              >
                <div
                  className={cn(
                    "text-[11px] font-bold uppercase tracking-wider",
                    PALETTE.negative.textStrong,
                  )}
                >
                  {t("calculator.telemetry_risk_short")}
                </div>
                <div className="mt-1 truncate text-sm font-black text-foreground">
                  -{formatCalculatorCurrency(stats.maxRiskDollar, currency)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t("calculator.triptych_modal_pct", {
                    pct: `-${riskPercent.toFixed(1)}`,
                  })}
                </div>
              </div>

              <div
                className={cn(
                  "min-w-0 rounded-lg border p-3",
                  BADGE.positive.border,
                  BADGE.positive.bg,
                )}
              >
                <div
                  className={cn(
                    "text-[11px] font-bold uppercase tracking-wider",
                    PALETTE.positive.textStrong,
                  )}
                >
                  {t("calculator.telemetry_reward_short")}
                </div>
                <div className="mt-1 truncate text-sm font-black text-foreground">
                  +{formatCalculatorCurrency(stats.potentialRewardDollar, currency)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {t("calculator.triptych_modal_pct", {
                    pct: `+${tpCapitalPct.toFixed(1)}`,
                  })}
                </div>
              </div>
            </div>

            {/* 3. DayRangeCard-Style Spatial R:R & Breakeven Win Rate Rail */}
            <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3 tabular-nums">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  {t("calculator.telemetry_breakeven_short")}{" "}
                  <strong className="text-foreground">
                    {stats.canCalculate
                      ? `${stats.breakevenWinrate.toFixed(1)}%`
                      : "0.0%"}
                  </strong>
                </span>
                <strong className="text-foreground">
                  {stats.canCalculate
                    ? `R:R 1 : ${stats.riskRewardRatio.toFixed(2)}`
                    : "R:R 0"}
                </strong>
              </div>
              <div className="relative flex h-3.5 items-center">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-zinc-400/15">
                  <div
                    className="bg-rose-400 transition-[width] duration-150"
                    style={{
                      width: `${stats.canCalculate ? stats.ladder.riskSharePct : 50}%`,
                    }}
                  />
                  <div
                    className="bg-emerald-400 transition-[width] duration-150"
                    style={{
                      width: `${stats.canCalculate ? stats.ladder.rewardSharePct : 50}%`,
                    }}
                  />
                </div>
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card transition-[left] duration-150"
                  style={{ left: `${clampedMarkerPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  SL -
                  {stats.canCalculate
                    ? stats.stopPercentDistance.toFixed(1)
                    : "0.0"}
                  %
                </span>
                <span>
                  TP +
                  {stats.canCalculate
                    ? stats.targetPercentDistance.toFixed(1)
                    : "0.0"}
                  %
                </span>
              </div>
            </div>

            {/* 4. Full-Width Unclipped Compounding Drawdown Rows */}
            <div className="space-y-2 tabular-nums">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <span>{t("calculator.stress_title")}</span>
                <span>{t("calculator.triptych_remaining_recover")}</span>
              </div>
              <div className="divide-y divide-border rounded-lg border border-border bg-muted/50 px-3 text-xs">
                {stats.drawdownStreaks.map((streak) => (
                  <div
                    key={streak.losses}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <span className="font-medium text-muted-foreground">
                      {streak.losses}x SL (-{streak.drawdownPct.toFixed(1)}%)
                    </span>
                    <span className="text-right font-bold text-foreground">
                      {formatCalculatorCurrency(
                        streak.remainingCapital,
                        currency,
                        0,
                      )}{" "}
                      <span className="font-normal text-muted-foreground">
                        (+{streak.recoveryPct.toFixed(1)}%)
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Primary CTA Footer */}
          <Button
            type="button"
            size="lg"
            disabled={!stats.canCalculate}
            onClick={handleCopyPlan}
            className="w-full font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight"
          >
            {copied ? (
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>
              {copied ? t("calculator.copied_plan") : t("calculator.copy_plan")}
            </span>
          </Button>
        </Card>
      </div>
    </div>
  );
};
