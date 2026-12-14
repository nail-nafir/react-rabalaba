import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { PALETTE } from "@/constants";
import { LineChart, Line, XAxis, YAxis, CartesianGrid } from "recharts";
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
} from "lucide-react";
import { useAdminAccessCodes, useAdminUsers } from "@/features/management/hooks/use-admin-users";
import { useJournalAssets } from "@/features/management/hooks/use-journal-assets";
import { useJournalSettings } from "@/features/management/hooks/use-journal-settings";
import { useJournalActivity } from "@/features/management/hooks/use-journal-activity";
import { monthlyActivity } from "@/features/management/model/monthly-activity";
import { formatClock, formatDateNumeric } from "@/lib/formatters";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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

export default function AdminSystemPage() {
  const { t } = useTranslation();
  const [isChartFullscreen, setIsChartFullscreen] = useState(false);
  const [isSignalFullscreen, setIsSignalFullscreen] = useState(false);
  const formatRun = (iso: string | null) => {
    if (!iso) return t("admin.scan_never");
    const seconds = Date.parse(iso) / 1000;
    return Number.isFinite(seconds)
      ? `${formatDateNumeric(seconds)} ${formatClock(seconds)}`
      : "—";
  };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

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
  const {
    users,
    isLoadingUsers,
    isErrorUsers,
    refetchUsers,
  } = useAdminUsers();
  const {
    accessCodes,
    isLoadingCodes,
    isErrorCodes,
    refetchCodes,
  } = useAdminAccessCodes();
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
  const signalDailyData = activity.data?.series ?? [];
  const isLoading =
    isLoadingUsers || isLoadingCodes || isLoadingAssets || isLoadingSettings || activity.isLoading;
  const hasError = isErrorUsers || isErrorCodes || assetsError || settingsError || activity.isError;
  const retryFailed = () => {
    if (isErrorUsers) void refetchUsers();
    if (isErrorCodes) void refetchCodes();
    if (assetsError) void refetchAssets();
    if (settingsError) void refetchSettings();
    if (activity.isError) void activity.refetch();
  };
  const redemptions = useMemo(
    () => accessCodes.reduce((total, code) => total + code.redemption_count, 0),
    [accessCodes],
  );
  const registrationChartData = useMemo(
    () => monthlyActivity(users, monthStart),
    [users, monthStart],
  );

  const userChartConfig: ChartConfig = {
    cumulative: {
      label: t("admin.summary_chart_cum_users"),
      color: "var(--color-primary)",
    },
    daily: {
      label: t("admin.summary_chart_daily_users"),
      color: PALETTE.positive.fill,
    },
    active: {
      label: t("admin.summary_chart_active_users"),
      color: PALETTE.neutral.fill,
    },
  };

  const signalDailyConfig: ChartConfig = {
    cumulative: {
      label: t("admin.summary_chart_cum_signals"),
      color: "var(--color-primary)",
    },
    daily: {
      label: t("admin.summary_chart_daily_signals"),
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
            <EmptyTitle>{t("admin.summary_no_signup_data")}</EmptyTitle>
            <EmptyDescription>
              {t("admin.summary_chart_user_stats_desc")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }

    return (
      <ChartContainer
        config={userChartConfig}
        className={cn("w-full aspect-auto", isFullscreen ? "h-[70vh]" : "h-64")}
      >
        <LineChart data={registrationChartData} margin={CHART_MARGIN}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            fontSize={11}
            minTickGap={24}
            tickFormatter={fmtDay}
          />
          <YAxis tickLine={false} axisLine={false} fontSize={11} width={32} />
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
                    let displayName = t("admin.summary_chart_cum_users");

                    if (item.dataKey === "daily" || name === "daily") {
                      dotColor = "var(--color-emerald-400)";
                      displayName = t("admin.summary_chart_daily_users");
                    } else if (item.dataKey === "active" || name === "active") {
                      dotColor = "var(--color-zinc-400)";
                      displayName = t("admin.summary_chart_active_users");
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
                          <span className="font-medium text-foreground">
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
          <Line
            type="monotone"
            dataKey="cumulative"
            stroke="var(--color-primary)"
            strokeWidth={2}
            dot={false}
            name={t("admin.summary_chart_cum_users")}
          />
          <Line
            type="monotone"
            dataKey="daily"
            stroke="var(--color-emerald-400)"
            strokeWidth={1.5}
            dot={false}
            name={t("admin.summary_chart_daily_users")}
          />
          <Line
            type="monotone"
            dataKey="active"
            stroke="var(--color-zinc-400)"
            strokeWidth={1.5}
            dot={false}
            name={t("admin.summary_chart_active_users")}
          />
        </LineChart>
      </ChartContainer>
    );
  };

  const renderUserGrowthLegend = (isFullscreen = false) => {
    if (registrationChartData.length === 0) return null;

    const legendItems = [
      {
        name: t("admin.summary_chart_cum_users"),
        color: "var(--color-primary)",
      },
      {
        name: t("admin.summary_chart_daily_users"),
        color: "var(--color-emerald-400)",
      },
      {
        name: t("admin.summary_chart_active_users"),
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
        {legendItems.map((item, idx) => (
          <div
            key={idx}
            className="flex items-center gap-1.5 transition-colors group"
          >
            <span
              className="h-1.5 w-1.5 rounded-full shrink-0 group-hover:scale-125 transition-transform"
              style={{ backgroundColor: item.color }}
            />
            <span className="transition-colors dark:opacity-60">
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
              {activity.enabled ? t("admin.summary_no_signals_data") : t("license.login_required_title")}
            </EmptyTitle>
            <EmptyDescription>
              {t("admin.summary_chart_signal_activity_desc")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }
    return (
      <>
        <ChartContainer
          config={signalDailyConfig}
          className={cn("w-full aspect-auto", isFullscreen ? "h-[70vh]" : "h-64")}
        >
          <LineChart data={signalDailyData} margin={CHART_MARGIN}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              fontSize={11}
              minTickGap={24}
              tickFormatter={fmtDay}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              fontSize={11}
              width={32}
            />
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
                      let displayName = t("admin.summary_chart_cum_signals");
                      if (
                        item.dataKey === "daily" ||
                        name === "daily"
                      ) {
                        dotColor = "var(--color-emerald-400)";
                        displayName = t("admin.summary_chart_daily_signals");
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
                            <span className="font-medium text-foreground">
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
            <Line
              type="monotone"
              dataKey="cumulative"
              stroke="var(--color-primary)"
              strokeWidth={2}
              dot={false}
              name={t("admin.summary_chart_cum_signals")}
            />
            <Line
              type="monotone"
              dataKey="daily"
              stroke="var(--color-emerald-400)"
              strokeWidth={1.5}
              dot={false}
              name={t("admin.summary_chart_daily_signals")}
            />
          </LineChart>
        </ChartContainer>
        <div className={cn(
          "flex flex-wrap justify-center gap-x-6 gap-y-2 text-[11px] text-muted-foreground font-normal px-2 w-full",
          isFullscreen ? "mt-6" : "mt-4",
        )}>
          {[
            {
              name: t("admin.summary_chart_cum_signals"),
              color: "var(--color-primary)",
            },
            {
              name: t("admin.summary_chart_daily_signals"),
              color: "var(--color-emerald-400)",
            },
          ].map((item, idx) => (
            <div
              key={idx}
              className="flex items-center gap-1.5 transition-colors group"
            >
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0 group-hover:scale-125 transition-transform"
                style={{ backgroundColor: item.color }}
              />
              <span className="transition-colors dark:opacity-60">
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
        <div className="space-y-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-4 w-full max-w-96" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Card
              key={i}
              className="border border-border bg-card shadow-xs"
              aria-hidden="true"
            >
              <div className="flex h-full items-start justify-between p-5">
                <div className="space-y-1">
                  <Skeleton className="h-8 w-16" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="size-9 rounded-lg" />
              </div>
            </Card>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card
            className="border border-border bg-card shadow-xs"
            aria-hidden="true"
          >
            <CardHeader className="flex flex-row items-start justify-between space-y-0">
              <div className="space-y-1">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-64" />
              </div>
              <Skeleton className="size-8 rounded-md" />
            </CardHeader>
            <CardContent className="pt-2">
              <Skeleton className="h-64 w-full rounded-xl" />
              <div className="mt-4 flex justify-center gap-6">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-24" />
              </div>
            </CardContent>
          </Card>
          <Card
            className="border border-border bg-card shadow-xs"
            aria-hidden="true"
          >
            <CardHeader className="flex flex-row items-start justify-between space-y-0">
              <div className="space-y-1">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-64" />
              </div>
              <Skeleton className="size-8 rounded-md" />
            </CardHeader>
            <CardContent className="pt-2">
              <Skeleton className="h-64 w-full rounded-xl" />
              <div className="mt-4 flex justify-center gap-6">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-24" />
              </div>
            </CardContent>
          </Card>
        </div>
        <Card
          className="flex h-full flex-col border border-border bg-card shadow-xs"
          aria-hidden="true"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div className="space-y-1">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-full max-w-64" />
            </div>
            <Skeleton className="h-5 w-24 rounded-full" />
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4 pb-6 pt-2">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2 rounded-lg border border-border bg-card p-2.5"
                >
                  <Skeleton className="size-4 shrink-0 rounded-md" />
                  <div className="flex min-w-0 flex-col gap-1">
                    <Skeleton className="h-3 w-16 max-w-full" />
                    <Skeleton className="h-4 w-24 max-w-full" />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex min-h-40 flex-1 flex-col rounded-lg border border-border/80 bg-muted/20 p-3">
              <div className="mb-2 flex items-center gap-1.5 border-b border-border/40 pb-2">
                <Skeleton className="size-2 rounded-full" />
                <Skeleton className="size-2 rounded-full" />
                <Skeleton className="size-2 rounded-full" />
                <Skeleton className="ml-2 h-3 w-40 max-w-full" />
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Skeleton className="h-3 w-9 shrink-0" />
                    <Skeleton className="h-3 w-12 shrink-0" />
                    <Skeleton className="h-3 min-w-0 flex-1" />
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Title */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground uppercase">
          {t("admin.summary_list_title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("admin.summary_stats_desc")}
        </p>
      </div>

      {hasError && (
        <div role="alert" className="flex items-center gap-3 rounded-md border p-3 text-sm">
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{t("common.load_error_description")}</span>
          <Button variant="outline" onClick={retryFailed}>
            <RefreshCw data-icon="inline-start" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Users */}
        <Card className="border border-border bg-card shadow-xs">
          <div className="flex items-start justify-between p-5 h-full">
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-none">
                {isErrorUsers && !users.length ? "—" : users.length}
              </div>
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                {t("admin.summary_kpi_users")}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Users className="size-4.5" />
            </div>
          </div>
        </Card>

        {/* KPI 2: Assets */}
        <Card className="border border-border bg-card shadow-xs">
          <div className="flex items-start justify-between p-5 h-full">
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-none">
                {assetsError && !assets.length ? "—" : assets.length}
              </div>
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                {t("admin.summary_kpi_assets")}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Database className="size-4.5" />
            </div>
          </div>
        </Card>

        {/* KPI 3: Codes */}
        <Card className="border border-border bg-card shadow-xs">
          <div className="flex items-start justify-between p-5 h-full">
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-none">
                {isErrorCodes && !accessCodes.length ? "—" : redemptions}
              </div>
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                {t("admin.summary_kpi_redemptions")}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <KeyRound className="size-4.5" />
            </div>
          </div>
        </Card>

        {/* KPI 4: Published Signals */}
        <Card className="border border-border bg-card shadow-xs">
          <div className="flex items-start justify-between p-5 h-full">
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-none">
                {activity.data?.total ?? "—"}
              </div>
              <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                {t("admin.summary_kpi_signals")}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Radio className="size-4.5" />
            </div>
          </div>
        </Card>
      </div>

      {/* Fullscreen Area Chart Overlay */}
      {isChartFullscreen && (
        <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-md p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-border pb-4 mb-4">
            <div className="space-y-1">
              <h2 className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("admin.summary_chart_user_stats")}
              </h2>
              <p className="text-[10px] text-muted-foreground">
                {t("admin.summary_chart_user_stats_desc")}
              </p>
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setIsChartFullscreen(false)}
              className="text-[10px] font-bold uppercase tracking-wider h-8 px-3 cursor-pointer flex items-center gap-1.5"
            >
              <Minimize2 className="size-3.5" />
              {t("admin.summary_chart_close_fullscreen")}
            </Button>
          </div>
          <div className="flex-1 w-full bg-card border border-border rounded-xl p-6 flex flex-col justify-center min-h-0">
            {renderUserGrowthChart(true)}
            {renderUserGrowthLegend(true)}
          </div>
        </div>
      )}

      {/* Signal Fullscreen Overlay */}
      {isSignalFullscreen && (
        <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-md p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-border pb-4 mb-4">
            <div className="space-y-1">
              <h2 className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("admin.summary_chart_signal_activity")}
              </h2>
              <p className="text-[10px] text-muted-foreground">
                {t("admin.summary_chart_signal_activity_desc")}
              </p>
            </div>
            <Button
              variant="outline"
              size="xs"
              onClick={() => setIsSignalFullscreen(false)}
              className="text-[10px] font-bold uppercase tracking-wider h-8 px-3 cursor-pointer flex items-center gap-1.5"
            >
              <Minimize2 className="size-3.5" />
              {t("admin.summary_chart_close_fullscreen")}
            </Button>
          </div>
          <div className="flex-1 w-full bg-card border border-border rounded-xl p-6 flex flex-col justify-center min-h-0">
            {renderSignalChart(true)}
          </div>
        </div>
      )}

      {/* Charts Row: User Signups & Signal Activity side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* User Signups & Activity Growth Area Chart */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div className="space-y-1">
              <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("admin.summary_chart_user_stats")}
              </CardTitle>
              <CardDescription className="text-xs">
                {t("admin.summary_chart_user_stats_desc")}
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("admin.summary_chart_user_stats")}
              onClick={() => setIsChartFullscreen(true)}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Maximize2 className="size-4" />
            </Button>
          </CardHeader>
          <CardContent className="pt-2">
            {renderUserGrowthChart(false)}
            {renderUserGrowthLegend(false)}
          </CardContent>
        </Card>

        {/* Signal Publishing Activity - Daily Line Chart */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div className="space-y-1">
              <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider">
                {t("admin.summary_chart_signal_activity")}
              </CardTitle>
              <CardDescription className="text-xs">
                {t("admin.summary_chart_signal_activity_desc")}
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("admin.summary_chart_signal_activity")}
              onClick={() => setIsSignalFullscreen(true)}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <Maximize2 className="size-4" />
            </Button>
          </CardHeader>
          <CardContent className="pt-2">
            {renderSignalChart()}
          </CardContent>
        </Card>
      </div>

      {/* Diagnostics Console & Services Status */}
      <Card className="border border-border bg-card shadow-xs flex flex-col h-full">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div className="space-y-1">
            <CardTitle className="text-xs font-bold text-foreground uppercase tracking-wider">
              {t("admin.summary_diagnostics")}
            </CardTitle>
            <CardDescription className="text-xs">
              {t("admin.summary_diagnostics_desc")}
            </CardDescription>
          </div>
          {settings && (
            <span className={cn("text-xs font-bold", settings.enabled ? PALETTE.positive.text : "text-muted-foreground")}>
              {t(settings.enabled ? "admin.status_active" : "admin.status_inactive")}
            </span>
          )}
        </CardHeader>
        <CardContent className="flex-1 flex flex-col gap-4 pb-6 pt-2">
          {/* Spec grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-2.5 rounded-lg border border-border bg-card flex items-center gap-2">
              <Cpu className="size-4 text-muted-foreground shrink-0" />
              <div>
                <div className="text-[10px] uppercase text-muted-foreground leading-none">
                  {t("admin.summary_vite_env")}
                </div>
                <div className="font-bold text-foreground mt-1">
                  Vite + React
                </div>
              </div>
            </div>
            <div className="p-2.5 rounded-lg border border-border bg-card flex items-center gap-2">
              <HardDrive className="size-4 text-muted-foreground shrink-0" />
              <div>
                <div className="text-[10px] uppercase text-muted-foreground leading-none">
                  {t("admin.summary_db_engine")}
                </div>
                <div className="font-bold text-foreground mt-1">
                  Supabase PG
                </div>
              </div>
            </div>
            <div className="p-2.5 rounded-lg border border-border bg-card flex items-center gap-2">
              <Layers className="size-4 text-muted-foreground shrink-0" />
              <div>
                <div className="text-[10px] uppercase text-muted-foreground leading-none">
                  {t("admin.summary_api_gateway")}
                </div>
                <div className="font-bold text-foreground mt-1">
                  Yahoo Finance
                </div>
              </div>
            </div>
            <div className="p-2.5 rounded-lg border border-border bg-card flex items-center gap-2">
              <RefreshCw className="size-4 text-muted-foreground shrink-0" />
              <div>
                <div className="text-[10px] uppercase text-muted-foreground leading-none">
                  {t("admin.summary_trans_service")}
                </div>
                <div className="font-bold text-foreground mt-1">
                  i18next v26
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-zinc-950/80 p-3 font-mono text-xs text-zinc-200 dark:bg-black/40">
            {settings ? (
              <div className="space-y-2">
                <p>{t("admin.summary_log_scheduler_status", {
                  interval: settings.interval_minutes,
                })}</p>
                <p>{t("admin.scan_last_run_title")} · {formatRun(settings.last_run_at)}</p>
                <p>{t("admin.selection_last_run_title")} · {formatRun(settings.discovery_last_run_at)}</p>
              </div>
            ) : "—"}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
