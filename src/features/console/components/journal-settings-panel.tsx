import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, Radar, RefreshCw, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import {
  FilterGroup,
  type FilterOption,
} from "@/components/shared/filter-group";
import {
  useJournalSettings,
  type JournalSettingsPatch,
} from "@/features/console/hooks/use-journal-settings";
import { useMarketScan } from "@/features/console/hooks/use-market-scan";
import { useAssetDiscovery } from "@/features/console/hooks/use-asset-discovery";
import {
  resolveSettingsTab,
  resolveSettingsTabBadge,
  type SettingsTab,
} from "@/features/console/model/console-settings-model";
import {
  formatAgo,
  getTimeBadgeClassName,
} from "@/features/console/model/console-utils";
import type {
  JournalPeriodMonths,
  JournalSettingsRow,
} from "@/services/supabase/database.types";
import { SettingRow } from "./setting-row";
import { SettingSelect } from "./setting-select";
import { ManualActionCard } from "./manual-action-card";
import { JournalPeriodSettings } from "./journal-period-settings";

const INTERVAL_OPTIONS = [30, 60, 360, 720];
const SUMMARY_HOUR_OPTIONS = [22, 23, 0];
const SELECTION_CAP_OPTIONS = [3, 5, 10];
const SELECTION_PRUNE_OPTIONS = [7, 14, 30];

interface JournalSettingsFormProps {
  settings: JournalSettingsRow;
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  update: (patch: JournalSettingsPatch) => Promise<void>;
  startNewPeriod: () => Promise<string | null>;
}

function JournalSettingsForm({
  settings,
  activeTab,
  onTabChange,
  update,
  startNewPeriod,
}: JournalSettingsFormProps) {
  const { t } = useTranslation();

  const enabled = settings.enabled ?? true;
  const interval = settings.interval_minutes ?? 60;
  const marketHoursOnly = settings.market_hours_only ?? false;
  const summaryEnabled = settings.daily_summary_enabled ?? false;
  const summaryHour = settings.daily_summary_hour ?? 23;
  const weeklyEnabled = settings.weekly_summary_enabled ?? false;
  const monthlyEnabled = settings.monthly_summary_enabled ?? false;
  const periodMonths = settings.journal_period_months ?? 1;
  const selectionEnabled = settings.discovery_enabled ?? false;
  const selectionCap = settings.discovery_max_per_market ?? 5;
  const selectionPruneDays = settings.discovery_prune_days ?? 14;

  const [draftEnabled, setDraftEnabled] = useState(enabled);
  const [draftInterval, setDraftInterval] = useState(interval);
  const [draftMarketHoursOnly, setDraftMarketHoursOnly] =
    useState(marketHoursOnly);
  const [draftSummaryEnabled, setDraftSummaryEnabled] =
    useState(summaryEnabled);
  const [draftSummaryHour, setDraftSummaryHour] = useState(summaryHour);
  const [draftWeeklyEnabled, setDraftWeeklyEnabled] = useState(weeklyEnabled);
  const [draftMonthlyEnabled, setDraftMonthlyEnabled] =
    useState(monthlyEnabled);
  const [draftPeriodMonths, setDraftPeriodMonths] =
    useState<JournalPeriodMonths>(periodMonths);
  const [draftSelectionEnabled, setDraftSelectionEnabled] =
    useState(selectionEnabled);
  const [draftSelectionCap, setDraftSelectionCap] = useState(selectionCap);
  const [draftSelectionPruneDays, setDraftSelectionPruneDays] =
    useState(selectionPruneDays);
  const [isSaving, setIsSaving] = useState(false);

  const { runScan, isScanning } = useMarketScan();
  const { runDiscovery, isDiscovering } = useAssetDiscovery();
  const [nowMs] = useState(() => Date.now());

  const hasChanges =
    draftEnabled !== enabled ||
    draftInterval !== interval ||
    draftMarketHoursOnly !== marketHoursOnly ||
    draftSummaryEnabled !== summaryEnabled ||
    draftSummaryHour !== summaryHour ||
    draftWeeklyEnabled !== weeklyEnabled ||
    draftMonthlyEnabled !== monthlyEnabled ||
    draftPeriodMonths !== periodMonths ||
    draftSelectionEnabled !== selectionEnabled ||
    draftSelectionCap !== selectionCap ||
    draftSelectionPruneDays !== selectionPruneDays;

  const handleDiscard = () => {
    setDraftEnabled(enabled);
    setDraftInterval(interval);
    setDraftMarketHoursOnly(marketHoursOnly);
    setDraftSummaryEnabled(summaryEnabled);
    setDraftSummaryHour(summaryHour);
    setDraftWeeklyEnabled(weeklyEnabled);
    setDraftMonthlyEnabled(monthlyEnabled);
    setDraftPeriodMonths(periodMonths);
    setDraftSelectionEnabled(selectionEnabled);
    setDraftSelectionCap(selectionCap);
    setDraftSelectionPruneDays(selectionPruneDays);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await update({
        enabled: draftEnabled,
        interval_minutes: draftInterval,
        market_hours_only: draftMarketHoursOnly,
        daily_summary_enabled: draftSummaryEnabled,
        daily_summary_hour: draftSummaryHour,
        weekly_summary_enabled: draftWeeklyEnabled,
        monthly_summary_enabled: draftMonthlyEnabled,
        journal_period_months: draftPeriodMonths,
        discovery_enabled: draftSelectionEnabled,
        discovery_max_per_market: draftSelectionCap,
        discovery_prune_days: draftSelectionPruneDays,
      });
      toast.success(t("toasts.journal_settings.save_success"));
    } catch {
      toast.error(t("toasts.journal_settings.save_error"));
    } finally {
      setIsSaving(false);
    }
  };

  const wibLabel = (h: number) => `${String(h).padStart(2, "0")}:00 WIB`;
  const formatInterval = (minutes: number) =>
    minutes >= 60 && minutes % 60 === 0
      ? t("console.settings_interval_hours", { count: minutes / 60 })
      : t("console.settings_interval_minutes", { count: minutes });
  const tabOptions: FilterOption<SettingsTab>[] = [
    { value: "journal", label: t("console.settings_tab_journal") },
    { value: "selection", label: t("console.settings_tab_selection") },
    { value: "period", label: t("console.settings_tab_period") },
    { value: "summary", label: t("console.settings_tab_summary") },
  ];

  const statusBadge = resolveSettingsTabBadge(activeTab, settings);
  const badgeLabel = t(
    statusBadge.active ? "console.status_active" : "console.status_inactive",
  );
  const badgeDetails: string[] =
    statusBadge.tab === "journal"
      ? [
          formatInterval(statusBadge.intervalMinutes),
          ...(statusBadge.marketHoursOnly
            ? [t("console.summary_pipeline_market_hours")]
            : []),
        ]
      : statusBadge.tab === "selection"
        ? [
            t("console.settings_selection_cap_value", {
              count: statusBadge.maxPerMarket,
            }),
            t("console.settings_selection_days", {
              count: statusBadge.pruneDays,
            }),
          ]
        : statusBadge.tab === "period"
          ? [
              t("console.period_duration_months", {
                count: statusBadge.periodMonths,
              }),
              wibLabel(statusBadge.rolloverHourWib),
            ]
          : [
              wibLabel(statusBadge.hourWib),
              ...(statusBadge.active
                ? [
                    t("console.settings_summary_badge_count", {
                      active: statusBadge.enabledCount,
                      total: statusBadge.totalCount,
                    }),
                  ]
                : []),
            ];

  return (
    <Card className="border border-border bg-card shadow-xs">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
        <FilterGroup
          value={activeTab}
          aria-label={t("console.settings_tabs_label")}
          options={tabOptions}
          onChange={onTabChange}
        />
        <Badge
          variant="outline"
          className="h-7 w-fit gap-2 rounded-md border-border bg-background px-2.5 text-xs font-medium text-foreground"
        >
          <span
            className={cn(
              "size-2 rounded-full shrink-0",
              statusBadge.active ? "bg-emerald-500" : "bg-muted-foreground/60",
            )}
          />
          <span>{badgeLabel}</span>
          {badgeDetails.map((detail, idx) => (
            <Fragment key={`${statusBadge.tab}-${idx}`}>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground tabular-nums">
                {detail}
              </span>
            </Fragment>
          ))}
        </Badge>
      </CardHeader>

      <CardContent>
        {activeTab === "journal" && (
          <div className="space-y-4">
            <div className="space-y-1 divide-y divide-border/60">
              <SettingRow
                title={t("console.settings_auto_journal_label")}
                desc={t("console.settings_auto_journal_desc")}
              >
                <Switch
                  checked={draftEnabled}
                  onCheckedChange={setDraftEnabled}
                  aria-label={t("console.settings_auto_journal_label")}
                  className="cursor-pointer data-checked:bg-emerald-500"
                />
              </SettingRow>

              <SettingRow
                title={t("console.settings_market_hours_label")}
                desc={t("console.settings_market_hours_desc")}
              >
                <Switch
                  checked={draftMarketHoursOnly}
                  onCheckedChange={setDraftMarketHoursOnly}
                  aria-label={t("console.settings_market_hours_label")}
                  className="cursor-pointer"
                />
              </SettingRow>

              <SettingRow
                title={t("console.settings_interval_label")}
                desc={t("console.settings_interval_desc")}
              >
                <SettingSelect
                  value={draftInterval}
                  options={INTERVAL_OPTIONS}
                  onChange={setDraftInterval}
                  renderLabel={(val) =>
                    val >= 60
                      ? t("console.settings_interval_hours", {
                          count: val / 60,
                        })
                      : t("console.settings_interval_minutes", { count: val })
                  }
                />
              </SettingRow>
            </div>

            <ManualActionCard
              title={t("console.scan_manual_title")}
              desc={t("console.scan_manual_desc")}
              icon={<Zap className="size-3.5" />}
              buttonLabel={t("console.scan_btn")}
              loadingLabel={t("console.scan_loading")}
              onRun={runScan}
              running={isScanning}
              disabled={!draftEnabled || hasChanges || isSaving}
              disabledHint={
                !draftEnabled
                  ? t("console.scan_paused_hint")
                  : t("console.scan_unsaved_hint")
              }
              lastRunTitle={t("console.scan_last_run_title")}
              lastRunValue={
                settings.last_run_at
                  ? t("console.scan_last_run", {
                      ago: formatAgo(settings.last_run_at, nowMs),
                    })
                  : t("console.scan_never")
              }
              badgeClassName={getTimeBadgeClassName(
                Boolean(settings.last_run_at),
              )}
            />
          </div>
        )}

        {activeTab === "selection" && (
          <div className="space-y-4">
            <div className="space-y-1 divide-y divide-border/60">
              <SettingRow
                title={t("console.settings_selection_label")}
                desc={t("console.settings_selection_desc")}
              >
                <Switch
                  checked={draftSelectionEnabled}
                  onCheckedChange={setDraftSelectionEnabled}
                  aria-label={t("console.settings_selection_label")}
                  className="cursor-pointer data-checked:bg-emerald-500"
                />
              </SettingRow>

              <SettingRow
                title={t("console.settings_selection_cap_label")}
                desc={t("console.settings_selection_cap_desc")}
              >
                <SettingSelect
                  value={draftSelectionCap}
                  options={SELECTION_CAP_OPTIONS}
                  onChange={setDraftSelectionCap}
                  renderLabel={(val) =>
                    t("console.settings_selection_cap_value", { count: val })
                  }
                />
              </SettingRow>

              <SettingRow
                title={t("console.settings_selection_prune_label")}
                desc={t("console.settings_selection_prune_desc")}
              >
                <SettingSelect
                  value={draftSelectionPruneDays}
                  options={SELECTION_PRUNE_OPTIONS}
                  onChange={setDraftSelectionPruneDays}
                  renderLabel={(val) =>
                    t("console.settings_selection_days", { count: val })
                  }
                />
              </SettingRow>
            </div>

            <ManualActionCard
              title={t("console.selection_manual_title")}
              desc={t("console.selection_manual_desc")}
              icon={<Radar className="size-3.5" />}
              buttonLabel={t("console.selection_btn")}
              loadingLabel={t("console.selection_loading")}
              onRun={runDiscovery}
              running={isDiscovering}
              disabled={!draftSelectionEnabled || hasChanges || isSaving}
              disabledHint={
                !draftSelectionEnabled
                  ? t("console.selection_paused_hint")
                  : t("console.scan_unsaved_hint")
              }
              lastRunTitle={t("console.selection_last_run_title")}
              lastRunValue={
                settings.discovery_last_run_at
                  ? t("console.scan_last_run", {
                      ago: formatAgo(settings.discovery_last_run_at, nowMs),
                    })
                  : t("console.scan_never")
              }
              badgeClassName={getTimeBadgeClassName(
                Boolean(settings.discovery_last_run_at),
              )}
            />
          </div>
        )}

        {activeTab === "period" && (
          <JournalPeriodSettings
            settings={settings}
            months={draftPeriodMonths}
            onMonthsChange={setDraftPeriodMonths}
            hasChanges={hasChanges}
            isSaving={isSaving}
            startNewPeriod={startNewPeriod}
          />
        )}

        {activeTab === "summary" && (
          <div className="space-y-1 divide-y divide-border/60">
            <SettingRow
              title={t("console.settings_summary_time_label")}
              desc={t("console.settings_summary_time_desc")}
            >
              <SettingSelect
                value={draftSummaryHour}
                options={SUMMARY_HOUR_OPTIONS}
                onChange={setDraftSummaryHour}
                renderLabel={wibLabel}
              />
            </SettingRow>

            <SettingRow
              title={t("console.settings_summary_label")}
              desc={t("console.settings_summary_desc")}
            >
              <Switch
                checked={draftSummaryEnabled}
                onCheckedChange={setDraftSummaryEnabled}
                aria-label={t("console.settings_summary_label")}
                className="cursor-pointer data-checked:bg-emerald-500"
              />
            </SettingRow>

            <SettingRow
              title={t("console.settings_weekly_label")}
              desc={t("console.settings_weekly_desc")}
            >
              <Switch
                checked={draftWeeklyEnabled}
                onCheckedChange={setDraftWeeklyEnabled}
                aria-label={t("console.settings_weekly_label")}
                className="cursor-pointer data-checked:bg-emerald-500"
              />
            </SettingRow>

            <SettingRow
              title={t("console.settings_monthly_label")}
              desc={t("console.settings_monthly_desc")}
            >
              <Switch
                checked={draftMonthlyEnabled}
                onCheckedChange={setDraftMonthlyEnabled}
                aria-label={t("console.settings_monthly_label")}
                className="cursor-pointer data-checked:bg-emerald-500"
              />
            </SettingRow>
          </div>
        )}
      </CardContent>

      <CardFooter className="border-border/60 flex-wrap justify-between gap-3">
        <span
          className={cn(
            "text-xs",
            hasChanges
              ? "font-medium text-foreground"
              : "text-muted-foreground",
          )}
        >
          {hasChanges
            ? t("console.settings_unsaved_changes")
            : t("console.settings_all_saved")}
        </span>
        <div className="flex items-center gap-2">
          {hasChanges && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSaving}
              onClick={handleDiscard}
              className="cursor-pointer"
            >
              {t("console.settings_discard_btn")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={isSaving || !hasChanges}
            aria-busy={isSaving}
            className="cursor-pointer"
          >
            <ActionButtonContent
              label={t("common.actions.save")}
              pending={isSaving}
            />
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

export function JournalSettingsPanel() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, isLoading, refetch, update, startNewPeriod } =
    useJournalSettings(true);

  const activeTab = resolveSettingsTab(searchParams.get("tab"));
  const handleTabChange = (next: SettingsTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  if (isLoading) {
    return (
      <Card
        className="border border-border bg-card shadow-xs"
        aria-hidden="true"
      >
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
          <Skeleton className="h-8 w-72 rounded-lg" />
          <Skeleton className="h-7 w-32 rounded-md" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-2"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64" />
                </div>
                <Skeleton className="h-6 w-20 rounded-md" />
              </div>
            ))}
          </div>
          <Skeleton className="h-28 w-full rounded-lg" />
        </CardContent>
        <CardFooter className="border-border/60 justify-between">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </CardFooter>
      </Card>
    );
  }

  if (!settings) {
    return (
      <Card className="border border-border bg-card shadow-xs">
        <CardContent className="p-6">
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
              <Button size="lg" onClick={() => void refetch()}>
                <RefreshCw data-icon="inline-start" />
                {t("common.retry")}
              </Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  return (
    <JournalSettingsForm
      key={settings.updated_at ?? "initial"}
      settings={settings}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      update={update}
      startNewPeriod={startNewPeriod}
    />
  );
}
