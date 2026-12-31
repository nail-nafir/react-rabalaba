import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { PALETTE } from "@/constants";
import {
  ComposedChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  Users,
  Database,
  KeyRound,
  Cpu,
  Layers,
  HardDrive,
  RefreshCw,
  Maximize2,
  Minimize2,
  Radio,
  AlertCircle,
  Settings2,
  Zap,
  Radar,
  Bell,
} from "lucide-react";
import {
  useConsoleAccessCodes,
  useConsoleUsers,
} from "@/features/console/hooks/use-console-users";
import { useJournalAssets } from "@/features/console/hooks/use-journal-assets";
import { useJournalSettings } from "@/features/console/hooks/use-journal-settings";
import { useJournalActivity } from "@/features/console/hooks/use-journal-activity";
import { monthlyActivity } from "@/features/console/model/monthly-activity";
import {
  formatAgo,
  getTimeBadgeClassName,
} from "@/features/console/model/console-utils";
import {
  buildSparklinePath,
  summarizeAccessCodes,
  summarizeAdminUsers,
  summarizeJournalAssets,
  summarizeSchedulePipelines,
  summarizeSignalActivity,
  type ChartViewMode,
} from "@/features/console/model/statistics-summary";
import { formatClock, formatDateNumeric } from "@/lib/formatters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  FilterGroup,
  type FilterOption,
} from "@/components/shared/filter-group";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const CHART_MARGIN = { left: 4, right: 8, top: 8 };

const fmtDay = (d: string) => {
  const parts = d.split("-");
  if (parts.length !== 3) return d;
  const [, mm, dd] = parts;
  return `${dd}-${mm}`;
};

const fmtFullDate = (d: string) => {
  const parts = d.split("-");
  if (parts.length !== 3) return d;
  const [yy, mm, dd] = parts;
  return `${dd}-${mm}-${yy}`;
};

export default function ConsoleStatisticsPage() {
  const { t } = useTranslation();
  const [userChartMode, setUserChartMode] = useState<ChartViewMode>("combo");
  const [signalChartMode, setSignalChartMode] =
    useState<ChartViewMode>("combo");
  const [isChartFullscreen, setIsChartFullscreen] = useState(false);
  const [isSignalFullscreen, setIsSignalFullscreen] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const monthStart = useMemo(() => {
    const now = new Date(nowMs);
    return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  }, [nowMs]);

  const formatRun = (iso: string | null) => {
    if (!iso) return t("console.scan_never");
    const seconds = Date.parse(iso) / 1000;
    return Number.isFinite(seconds)
      ? `${formatDateNumeric(seconds)} ${formatClock(seconds)}`
      : "-";
  };

  const formatRelativeRun = (iso: string | null) => {
    const ago = formatAgo(iso, nowMs);
    return ago ? t("console.scan_last_run", { ago }) : t("console.scan_never");
  };

  const formatInterval = (minutes: number) =>
    minutes >= 60 && minutes % 60 === 0
      ? t("console.settings_interval_hours", { count: minutes / 60 })
      : t("console.settings_interval_minutes", { count: minutes });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsChartFullscreen(false);
        setIsSignalFullscreen(false);
      }
    };
    if (isChartFullscreen || isSignalFullscreen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isChartFullscreen, isSignalFullscreen]);

  // Queries & data hooks
  const { users, isLoadingUsers, isErrorUsers, refetchUsers } = useConsoleUsers();
  const { accessCodes, isLoadingCodes, isErrorCodes, refetchCodes } =
    useConsoleAccessCodes();
  const {
    assets,
    isLoading: isLoadingAssets,
    isError: assetsError,
    refetch: refetchAssets,
  } = useJournalAssets();
  const {
    settings,
    isLoading: isLoadingSettings,
    isError: settingsError,
    refetch: refetchSettings,
  } = useJournalSettings();
  const activity = useJournalActivity(monthStart);
  const signalDailyData = useMemo(
    () => activity.data?.series ?? [],
    [activity.data?.series],
  );

  const isLoading =
    isLoadingUsers ||
    isLoadingCodes ||
    isLoadingAssets ||
    isLoadingSettings ||
    activity.isLoading;
  const hasError =
    isErrorUsers ||
    isErrorCodes ||
    assetsError ||
    settingsError ||
    activity.isError;

  const retryFailed = () => {
    if (isErrorUsers) void refetchUsers();
    if (isErrorCodes) void refetchCodes();
    if (assetsError) void refetchAssets();
    if (settingsError) void refetchSettings();
    if (activity.isError) void activity.refetch();
  };

  const registrationChartData = useMemo(
    () => monthlyActivity(users, monthStart),
    [users, monthStart],
  );
  const userStats = useMemo(
    () => summarizeAdminUsers(users, registrationChartData),
    [users, registrationChartData],
  );
  const assetStats = useMemo(() => summarizeJournalAssets(assets), [assets]);
  const codeStats = useMemo(
    () => summarizeAccessCodes(accessCodes),
    [accessCodes],
  );
  const signalStats = useMemo(
    () => summarizeSignalActivity(activity.data?.total, signalDailyData),
    [activity.data?.total, signalDailyData],
  );
  const pipelines = useMemo(
    () => summarizeSchedulePipelines(settings),
    [settings],
  );

  const userSparkPath = useMemo(
    () => buildSparklinePath(userStats.sparkline),
    [userStats.sparkline],
  );
  const signalSparkPath = useMemo(
    () => buildSparklinePath(signalStats.sparkline),
    [signalStats.sparkline],
  );

  const modeOptions: FilterOption<ChartViewMode>[] = [
    { value: "combo", label: t("console.summary_chart_mode_combo") },
    { value: "daily", label: t("console.summary_chart_mode_daily") },
  ];

  const userChartConfig: ChartConfig = {
    cumulative: {
      label: t("console.summary_chart_cum_users"),
      color: "var(--color-primary)",
    },
    daily: {
      label: t("console.summary_chart_daily_users"),
      color: PALETTE.positive.fill,
    },
    active: {
      label: t("console.summary_chart_active_users"),
      color: PALETTE.neutral.fill,
    },
  };

  const signalDailyConfig: ChartConfig = {
    cumulative: {
      label: t("console.summary_chart_cum_signals"),
      color: "var(--color-primary)",
    },
    daily: {
      label: t("console.summary_chart_daily_signals"),
      color: PALETTE.positive.fill,
    },
  };

  const renderUserGrowthChart = (isFullscreen = false) => {
    if (isErrorUsers && !users.length) return null;
    if (registrationChartData.length === 0) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("console.summary_no_signup_data")}</EmptyTitle>
            <EmptyDescription>
              {t("console.summary_chart_user_stats_desc")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    const gradientId = isFullscreen
      ? "userCumGrad-full"
      : "userCumGrad-inline";
    const isCombo = userChartMode === "combo";

    return (
      <ChartContainer
        config={userChartConfig}
        className={cn(
          "w-full aspect-auto",
          isFullscreen ? "h-[70vh]" : "h-64",
        )}
      >
        <ComposedChart data={registrationChartData} margin={CHART_MARGIN}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="var(--color-primary)"
                stopOpacity={0.28}
              />
              <stop
                offset="100%"
                stopColor="var(--color-primary)"
                stopOpacity={0}
              />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            fontSize={11}
            minTickGap={24}
            tickFormatter={fmtDay}
          />
          {isCombo ? (
            <>
              <YAxis
                yAxisId="left"
                tickLine={false}
                axisLine={false}
                fontSize={11}
                width={36}
                allowDecimals={false}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tickLine={false}
                axisLine={false}
                fontSize={11}
                width={28}
                allowDecimals={false}
              />
            </>
          ) : (
            <YAxis
              yAxisId="right"
              tickLine={false}
              axisLine={false}
              fontSize={11}
              width={32}
              allowDecimals={false}
            />
          )}
          <ChartTooltip
            content={({ active, payload, label }) => {
              if (!active || !payload || !payload.length) return null;
              return (
                <ChartTooltipContent
                  active={active}
                  payload={payload}
                  label={label}
                  className="min-w-45"
                  labelFormatter={(l) => fmtFullDate(String(l))}
                  formatter={(value, name, item) => {
                    let dotColor = "var(--color-primary)";
                    let displayName = t("console.summary_chart_cum_users");

                    if (item.dataKey === "daily" || name === "daily") {
                      dotColor = "var(--color-emerald-400)";
                      displayName = t("console.summary_chart_daily_users");
                    } else if (item.dataKey === "active" || name === "active") {
                      dotColor = "var(--color-zinc-400)";
                      displayName = t("console.summary_chart_active_users");
                    }

                    return (
                      <>
                        <div
                          className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                          style={{ backgroundColor: dotColor }}
                        />
                        <div className="flex flex-1 justify-between leading-none items-center gap-8">
                          <span className="text-muted-foreground">
                            {displayName}
                          </span>
                          <span className="font-medium tabular-nums text-foreground">
                            {Number(value).toLocaleString()}
                          </span>
                        </div>
                      </>
                    );
                  }}
                />
              );
            }}
          />
          <Bar
            yAxisId="right"
            dataKey="daily"
            fill="var(--color-emerald-400)"
            fillOpacity={0.55}
            radius={[3, 3, 0, 0]}
            maxBarSize={14}
            name={t("console.summary_chart_daily_users")}
          />
          {isCombo && (
            <Area
              yAxisId="left"
              type="monotone"
              dataKey="cumulative"
              stroke="var(--color-primary)"
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              dot={false}
              name={t("console.summary_chart_cum_users")}
            />
          )}
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="active"
            stroke="var(--color-zinc-400)"
            strokeWidth={1.5}
            dot={false}
            name={t("console.summary_chart_active_users")}
          />
        </ComposedChart>
      </ChartContainer>
    );
  };

  const renderUserGrowthLegend = (isFullscreen = false) => {
    if (registrationChartData.length === 0) return null;

    const legendItems = [
      ...(userChartMode === "combo"
        ? [
            {
              name: t("console.summary_chart_cum_users"),
              color: "var(--color-primary)",
            },
          ]
        : []),
      {
        name: t("console.summary_chart_daily_users"),
        color: "var(--color-emerald-400)",
      },
      {
        name: t("console.summary_chart_active_users"),
        color: "var(--color-zinc-400)",
      },
    ];

    return (
      <div
        className={cn(
          "flex flex-wrap justify-center gap-x-6 gap-y-2 text-[11px] text-muted-foreground font-normal px-2 w-full",
          isFullscreen ? "mt-6" : "mt-4",
        )}
      >
        {legendItems.map((item) => (
          <div
            key={item.name}
            className="flex items-center gap-1.5 transition-colors group"
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0 group-hover:scale-125 transition-transform"
              style={{ backgroundColor: item.color }}
            />
            <span className="transition-colors dark:opacity-75">
              {item.name}
            </span>
          </div>
        ))}
      </div>
    );
  };

  const renderSignalChart = (isFullscreen = false) => {
    if (activity.isError && !activity.data) return null;
    if (!signalDailyData.length) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Radio aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>
              {activity.enabled
                ? t("console.summary_no_signals_data")
                : t("license.login_required_title")}
            </EmptyTitle>
            <EmptyDescription>
              {t("console.summary_chart_signal_activity_desc")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    const gradientId = isFullscreen
      ? "signalCumGrad-full"
      : "signalCumGrad-inline";
    const isCombo = signalChartMode === "combo";
    const legendItems = [
      ...(isCombo
        ? [
            {
              name: t("console.summary_chart_cum_signals"),
              color: "var(--color-primary)",
            },
          ]
        : []),
      {
        name: t("console.summary_chart_daily_signals"),
        color: "var(--color-emerald-400)",
      },
    ];

    return (
      <>
        <ChartContainer
          config={signalDailyConfig}
          className={cn(
            "w-full aspect-auto",
            isFullscreen ? "h-[70vh]" : "h-64",
          )}
        >
          <ComposedChart data={signalDailyData} margin={CHART_MARGIN}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--color-primary)"
                  stopOpacity={0.28}
                />
                <stop
                  offset="100%"
                  stopColor="var(--color-primary)"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              fontSize={11}
              minTickGap={24}
              tickFormatter={fmtDay}
            />
            {isCombo ? (
              <>
                <YAxis
                  yAxisId="left"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={36}
                  allowDecimals={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={28}
                  allowDecimals={false}
                />
              </>
            ) : (
              <YAxis
                yAxisId="right"
                tickLine={false}
                axisLine={false}
                fontSize={11}
                width={32}
                allowDecimals={false}
              />
            )}
            <ChartTooltip
              content={({ active, payload, label }) => {
                if (!active || !payload || !payload.length) return null;
                return (
                  <ChartTooltipContent
                    active={active}
                    payload={payload}
                    label={label}
                    className="min-w-45"
                    labelFormatter={(l) => fmtFullDate(String(l))}
                    formatter={(value, name, item) => {
                      let dotColor = "var(--color-primary)";
                      let displayName = t("console.summary_chart_cum_signals");
                      if (item.dataKey === "daily" || name === "daily") {
                        dotColor = "var(--color-emerald-400)";
                        displayName = t("console.summary_chart_daily_signals");
                      }
                      return (
                        <>
                          <div
                            className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                            style={{ backgroundColor: dotColor }}
                          />
                          <div className="flex flex-1 justify-between leading-none items-center gap-8">
                            <span className="text-muted-foreground">
                              {displayName}
                            </span>
                            <span className="font-medium tabular-nums text-foreground">
                              {Number(value).toLocaleString()}
                            </span>
                          </div>
                        </>
                      );
                    }}
                  />
                );
              }}
            />
            <Bar
              yAxisId="right"
              dataKey="daily"
              fill="var(--color-emerald-400)"
              fillOpacity={0.55}
              radius={[3, 3, 0, 0]}
              maxBarSize={14}
              name={t("console.summary_chart_daily_signals")}
            />
            {isCombo && (
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="cumulative"
                stroke="var(--color-primary)"
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                dot={false}
                name={t("console.summary_chart_cum_signals")}
              />
            )}
          </ComposedChart>
        </ChartContainer>
        <div
          className={cn(
            "flex flex-wrap justify-center gap-x-6 gap-y-2 text-[11px] text-muted-foreground font-normal px-2 w-full",
            isFullscreen ? "mt-6" : "mt-4",
          )}
        >
          {legendItems.map((item) => (
            <div
              key={item.name}
              className="flex items-center gap-1.5 transition-colors group"
            >
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0 group-hover:scale-125 transition-transform"
                style={{ backgroundColor: item.color }}
              />
              <span className="transition-colors dark:opacity-75">
                {item.name}
              </span>
            </div>
          ))}
        </div>
      </>
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-9 w-56" />
            <Skeleton className="h-4 w-full max-w-96" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-28 rounded-md" />
            <Skeleton className="h-8 w-28 rounded-md" />
          </div>
        </div>
        <Separator />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Card
              key={i}
              className="border border-border bg-card shadow-xs"
              aria-hidden="true"
            >
              <CardContent className="flex flex-1 flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-4 w-10 rounded-md" />
                </div>
                <Skeleton className="h-8 w-20" />
                <Skeleton className="h-3 w-36" />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[...Array(2)].map((_, i) => (
            <Card
              key={i}
              className="border border-border bg-card shadow-xs"
              aria-hidden="true"
            >
              <CardHeader className="flex flex-row items-start justify-between space-y-0 border-b border-border/60">
                <div className="space-y-1">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-64" />
                </div>
                <div className="flex items-center gap-2">
                  <Skeleton className="h-8 w-28 rounded-lg" />
                  <Skeleton className="size-8 rounded-md" />
                </div>
              </CardHeader>
              <CardContent>
                <Skeleton className="h-64 w-full rounded-xl" />
                <div className="mt-4 flex justify-center gap-6">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <Card
          className="flex h-full flex-col border border-border bg-card shadow-xs"
          aria-hidden="true"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border/60">
            <div className="space-y-1">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-full max-w-64" />
            </div>
            <Skeleton className="h-7 w-24 rounded-md" />
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            <div className="flex min-h-40 flex-1 flex-col rounded-lg border border-border/80 bg-muted/20 p-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 flex-1">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-border bg-card p-3 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-4 w-14 rounded-md" />
                    </div>
                    <Skeleton className="h-3.5 w-36" />
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-5 w-20 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
          <CardFooter className="border-border/60 gap-6">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-24" />
          </CardFooter>
        </Card>
      </div>
    );
  }

  const recapScopes = pipelines
    ? [
        pipelines.recap.daily ? t("console.summary_pipeline_recap_daily") : null,
        pipelines.recap.weekly
          ? t("console.summary_pipeline_recap_weekly")
          : null,
        pipelines.recap.monthly
          ? t("console.summary_pipeline_recap_monthly")
          : null,
      ].filter((item): item is string => Boolean(item))
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
            {t("console.summary_list_title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("console.summary_stats_desc")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pipelines && (
            <Badge
              variant="outline"
              className="h-8 gap-2 rounded-md border-border bg-card px-2.5 text-xs font-medium text-foreground"
            >
              <span
                className={cn(
                  "size-2 rounded-full shrink-0",
                  pipelines.journal.enabled
                    ? "bg-emerald-500"
                    : "bg-muted-foreground/60",
                )}
              />
              <span>
                {t(
                  pipelines.journal.enabled
                    ? "console.status_active"
                    : "console.status_inactive",
                )}
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground tabular-nums">
                {formatInterval(pipelines.journal.intervalMinutes)}
              </span>
            </Badge>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link to="/console/settings">
              <Settings2 className="size-3.5" aria-hidden="true" />
              {t("console.summary_manage_schedule")}
            </Link>
          </Button>
        </div>
      </div>

      <Separator />

      {hasError && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-md border p-3 text-sm"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{t("common.load_error_description")}</span>
          <Button variant="outline" onClick={retryFailed}>
            <RefreshCw data-icon="inline-start" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* Tier 1: 4 Precision KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Users */}
        <Link
          to="/console/users"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full border border-border bg-card shadow-xs transition-colors group-hover:border-primary/40 group-hover:bg-accent/20">
            <CardContent className="flex flex-1 flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Users className="size-3.5 shrink-0" aria-hidden="true" />
                  {t("console.summary_kpi_users")}
                </span>
                {!isErrorUsers && userStats.newThisMonth > 0 && (
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums",
                      PALETTE.positive.text,
                    )}
                  >
                    +{userStats.newThisMonth.toLocaleString()}
                  </span>
                )}
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground tabular-nums leading-none">
                  {isErrorUsers && !users.length
                    ? "-"
                    : userStats.total.toLocaleString()}
                </div>
                {userSparkPath && (
                  <svg
                    viewBox="0 0 64 22"
                    className="h-6 w-16 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      d={userSparkPath}
                      fill="none"
                      stroke="var(--color-primary)"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>

              <div className="text-xs text-muted-foreground tabular-nums truncate">
                {t("console.summary_kpi_users_meta", {
                  premium: userStats.premium,
                  active: userStats.activeThisMonth,
                })}
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* KPI 2: Journal Assets */}
        <Link
          to="/console/assets"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full border border-border bg-card shadow-xs transition-colors group-hover:border-primary/40 group-hover:bg-accent/20">
            <CardContent className="flex flex-1 flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Database className="size-3.5 shrink-0" aria-hidden="true" />
                  {t("console.summary_kpi_assets")}
                </span>
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {assetStats.activePct}%
                </span>
              </div>

              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground tabular-nums leading-none">
                {assetsError && !assets.length
                  ? "-"
                  : assetStats.total.toLocaleString()}
              </div>

              <div className="space-y-1.5">
                <div
                  className="h-1.5 w-full rounded-full bg-secondary overflow-hidden"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${assetStats.activePct}%` }}
                  />
                </div>
                <div className="text-xs text-muted-foreground tabular-nums truncate">
                  {t("console.summary_kpi_assets_meta", {
                    active: assetStats.active,
                    auto: assetStats.auto,
                  })}
                </div>
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* KPI 3: Code Redemptions */}
        <Link
          to="/console/codes"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full border border-border bg-card shadow-xs transition-colors group-hover:border-primary/40 group-hover:bg-accent/20">
            <CardContent className="flex flex-1 flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
                  {t("console.summary_kpi_redemptions")}
                </span>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {t("console.summary_kpi_codes_count", {
                    count: codeStats.totalCodes,
                  })}
                </span>
              </div>

              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground tabular-nums leading-none">
                {isErrorCodes && !accessCodes.length
                  ? "-"
                  : codeStats.totalRedemptions.toLocaleString()}
              </div>

              <div className="space-y-1.5">
                <div
                  className="flex h-1.5 w-full rounded-full bg-secondary overflow-hidden"
                  aria-hidden="true"
                >
                  {codeStats.totalCodes > 0 && (
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${codeStats.fullPct}%` }}
                    />
                  )}
                </div>
                <div className="text-xs text-muted-foreground tabular-nums truncate">
                  {t("console.summary_kpi_codes_meta", {
                    full: codeStats.fullCodes,
                    trial: codeStats.trialCodes,
                  })}
                </div>
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* KPI 4: Published Signals */}
        <Link
          to="/console/settings?tab=journal"
          className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Card className="h-full border border-border bg-card shadow-xs transition-colors group-hover:border-primary/40 group-hover:bg-accent/20">
            <CardContent className="flex flex-1 flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Radio className="size-3.5 shrink-0" aria-hidden="true" />
                  {t("console.summary_kpi_signals")}
                </span>
                {signalStats.newThisMonth > 0 && (
                  <span
                    className={cn(
                      "text-xs font-semibold tabular-nums",
                      PALETTE.positive.text,
                    )}
                  >
                    +{signalStats.newThisMonth.toLocaleString()}
                  </span>
                )}
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground tabular-nums leading-none">
                  {signalStats.total == null
                    ? "-"
                    : signalStats.total.toLocaleString()}
                </div>
                {signalSparkPath && (
                  <svg
                    viewBox="0 0 64 22"
                    className="h-6 w-16 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      d={signalSparkPath}
                      fill="none"
                      stroke="var(--color-emerald-400)"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </div>

              <div className="text-xs text-muted-foreground tabular-nums truncate">
                {t("console.summary_kpi_signals_meta", {
                  peak: signalStats.peakDaily,
                })}
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Fullscreen User Chart Overlay */}
      {isChartFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("console.summary_chart_user_stats")}
          className="fixed inset-0 z-50 bg-background/95 backdrop-blur-md p-6 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 mb-4">
            <div className="space-y-1">
              <h2 className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("console.summary_chart_user_stats")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("console.summary_chart_user_stats_desc")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <FilterGroup
                value={userChartMode}
                aria-label={t("console.summary_chart_mode_label")}
                options={modeOptions}
                onChange={setUserChartMode}
              />
              <Button
                variant="outline"
                size="xs"
                onClick={() => setIsChartFullscreen(false)}
                className="text-[10px] font-bold uppercase tracking-wider h-8 px-3 cursor-pointer flex items-center gap-1.5"
              >
                <Minimize2 className="size-3.5" aria-hidden="true" />
                {t("console.summary_chart_close_fullscreen")}
              </Button>
            </div>
          </div>
          <div className="flex-1 w-full bg-card border border-border rounded-xl p-6 flex flex-col justify-center min-h-0">
            {renderUserGrowthChart(true)}
            {renderUserGrowthLegend(true)}
          </div>
        </div>
      )}

      {/* Fullscreen Signal Chart Overlay */}
      {isSignalFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("console.summary_chart_signal_activity")}
          className="fixed inset-0 z-50 bg-background/95 backdrop-blur-md p-6 flex flex-col justify-between"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4 mb-4">
            <div className="space-y-1">
              <h2 className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("console.summary_chart_signal_activity")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("console.summary_chart_signal_activity_desc")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <FilterGroup
                value={signalChartMode}
                aria-label={t("console.summary_chart_mode_label")}
                options={modeOptions}
                onChange={setSignalChartMode}
              />
              <Button
                variant="outline"
                size="xs"
                onClick={() => setIsSignalFullscreen(false)}
                className="text-[10px] font-bold uppercase tracking-wider h-8 px-3 cursor-pointer flex items-center gap-1.5"
              >
                <Minimize2 className="size-3.5" aria-hidden="true" />
                {t("console.summary_chart_close_fullscreen")}
              </Button>
            </div>
          </div>
          <div className="flex-1 w-full bg-card border border-border rounded-xl p-6 flex flex-col justify-center min-h-0">
            {renderSignalChart(true)}
          </div>
        </div>
      )}

      {/* Tier 2: Side-by-Side Precision Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-border/60">
            <div className="space-y-1">
              <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("console.summary_chart_user_stats")}
              </CardTitle>
              <CardDescription className="text-xs">
                {t("console.summary_chart_user_stats_desc")}
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <FilterGroup
                value={userChartMode}
                aria-label={t("console.summary_chart_mode_label")}
                options={modeOptions}
                onChange={setUserChartMode}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("console.summary_chart_user_stats")}
                onClick={() => setIsChartFullscreen(true)}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Maximize2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {renderUserGrowthChart(false)}
            {renderUserGrowthLegend(false)}
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-border/60">
            <div className="space-y-1">
              <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("console.summary_chart_signal_activity")}
              </CardTitle>
              <CardDescription className="text-xs">
                {t("console.summary_chart_signal_activity_desc")}
              </CardDescription>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <FilterGroup
                value={signalChartMode}
                aria-label={t("console.summary_chart_mode_label")}
                options={modeOptions}
                onChange={setSignalChartMode}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("console.summary_chart_signal_activity")}
                onClick={() => setIsSignalFullscreen(true)}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Maximize2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>{renderSignalChart(false)}</CardContent>
        </Card>
      </div>

      {/* Tier 3: System & Live Schedule Pipelines */}
      <Card className="border border-border bg-card shadow-xs flex flex-col h-full">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
          <div className="space-y-1">
            <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider">
              {t("console.summary_diagnostics")}
            </CardTitle>
            <CardDescription className="text-xs">
              {t("console.summary_diagnostics_desc")}
            </CardDescription>
          </div>
          <Button variant="outline" size="xs" asChild>
            <Link to="/console/settings">{t("console.summary_manage_schedule")}</Link>
          </Button>
        </CardHeader>

        <CardContent className="flex-1 flex flex-col gap-4">
          {pipelines ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Pipeline 1: Auto Journal */}
              <Link
                to="/console/settings?tab=journal"
                className="group rounded-lg border border-border bg-background/60 p-3.5 flex flex-col justify-between gap-3 transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Zap
                      className="size-3.5 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    {t("console.summary_pipeline_journal")}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[11px] font-semibold",
                      pipelines.journal.enabled
                        ? PALETTE.positive.text
                        : "text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        pipelines.journal.enabled
                          ? "bg-emerald-500"
                          : "bg-muted-foreground/60",
                      )}
                    />
                    {t(
                      pipelines.journal.enabled
                        ? "console.status_active"
                        : "console.status_inactive",
                    )}
                  </span>
                </div>

                <div className="text-xs text-muted-foreground tabular-nums">
                  {t("console.summary_pipeline_journal_meta", {
                    interval: formatInterval(pipelines.journal.intervalMinutes),
                  })}
                  {pipelines.journal.marketHoursOnly
                    ? ` · ${t("console.summary_pipeline_market_hours")}`
                    : ""}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <span className="text-[11px] text-muted-foreground">
                    {t("console.scan_last_run_title")}
                  </span>
                  <Badge
                    variant="outline"
                    title={formatRun(pipelines.journal.lastRunAt)}
                    className={cn(
                      "text-[10px] font-bold rounded-md py-0.5 px-2 tabular-nums",
                      getTimeBadgeClassName(Boolean(pipelines.journal.lastRunAt)),
                    )}
                  >
                    {formatRelativeRun(pipelines.journal.lastRunAt)}
                  </Badge>
                </div>
              </Link>

              {/* Pipeline 2: Asset Selection */}
              <Link
                to="/console/settings?tab=selection"
                className="group rounded-lg border border-border bg-background/60 p-3.5 flex flex-col justify-between gap-3 transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Radar
                      className="size-3.5 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    {t("console.summary_pipeline_selection")}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[11px] font-semibold",
                      pipelines.selection.enabled
                        ? PALETTE.positive.text
                        : "text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        pipelines.selection.enabled
                          ? "bg-emerald-500"
                          : "bg-muted-foreground/60",
                      )}
                    />
                    {t(
                      pipelines.selection.enabled
                        ? "console.status_active"
                        : "console.status_inactive",
                    )}
                  </span>
                </div>

                <div className="text-xs text-muted-foreground tabular-nums">
                  {t("console.summary_pipeline_selection_meta", {
                    cap: pipelines.selection.maxPerMarket,
                    days: pipelines.selection.pruneDays,
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <span className="text-[11px] text-muted-foreground">
                    {t("console.selection_last_run_title")}
                  </span>
                  <Badge
                    variant="outline"
                    title={formatRun(pipelines.selection.lastRunAt)}
                    className={cn(
                      "text-[10px] font-bold rounded-md py-0.5 px-2 tabular-nums",
                      getTimeBadgeClassName(
                        Boolean(pipelines.selection.lastRunAt),
                      ),
                    )}
                  >
                    {formatRelativeRun(pipelines.selection.lastRunAt)}
                  </Badge>
                </div>
              </Link>

              {/* Pipeline 3: Discord Recaps */}
              <Link
                to="/console/settings?tab=summary"
                className="group rounded-lg border border-border bg-background/60 p-3.5 flex flex-col justify-between gap-3 transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Bell
                      className="size-3.5 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    {t("console.summary_pipeline_recap")}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[11px] font-semibold",
                      pipelines.recap.enabled
                        ? PALETTE.positive.text
                        : "text-muted-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        pipelines.recap.enabled
                          ? "bg-emerald-500"
                          : "bg-muted-foreground/60",
                      )}
                    />
                    {t(
                      pipelines.recap.enabled
                        ? "console.status_active"
                        : "console.status_inactive",
                    )}
                  </span>
                </div>

                <div className="text-xs text-muted-foreground tabular-nums truncate">
                  {pipelines.recap.enabled
                    ? `${String(pipelines.recap.hourWib).padStart(2, "0")}:00 WIB · ${recapScopes.join(", ")}`
                    : t("console.summary_pipeline_recap_off")}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <span className="text-[11px] text-muted-foreground">
                    {t("console.summary_pipeline_recap_sent")}
                  </span>
                  <Badge
                    variant="outline"
                    title={formatRun(pipelines.recap.lastSentAt)}
                    className={cn(
                      "text-[10px] font-bold rounded-md py-0.5 px-2 tabular-nums",
                      getTimeBadgeClassName(
                        Boolean(pipelines.recap.lastSentAt),
                      ),
                    )}
                  >
                    {formatRelativeRun(pipelines.recap.lastSentAt)}
                  </Badge>
                </div>
              </Link>
            </div>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AlertCircle aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("console.summary_pipeline_unavailable")}</EmptyTitle>
                <EmptyDescription>
                  {t("console.summary_diagnostics_desc")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>

        <CardFooter className="border-border/60 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <span
              className="inline-flex items-center gap-1.5"
              title={t("console.summary_vite_env")}
            >
              <Cpu className="size-3.5 shrink-0" aria-hidden="true" />
              Vite + React
            </span>
            <span
              className="inline-flex items-center gap-1.5"
              title={t("console.summary_db_engine")}
            >
              <HardDrive className="size-3.5 shrink-0" aria-hidden="true" />
              Supabase PG
            </span>
            <span
              className="inline-flex items-center gap-1.5"
              title={t("console.summary_api_gateway")}
            >
              <Layers className="size-3.5 shrink-0" aria-hidden="true" />
              Yahoo Finance
            </span>
            <span
              className="inline-flex items-center gap-1.5"
              title={t("console.summary_trans_service")}
            >
              <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
              i18next v26
            </span>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
