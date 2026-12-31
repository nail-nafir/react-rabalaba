import type {
  AccessCodeRow,
  AdminUserRow,
  JournalAssetRow,
  JournalSettingsRow,
} from "@/services/supabase/database.types";

export type ChartViewMode = "combo" | "daily";

export interface MonthlySeriesPoint {
  date: string;
  daily: number;
  cumulative: number;
  active: number;
}

export interface AdminUsersSummary {
  total: number;
  premium: number;
  trial: number;
  blocked: number;
  newThisMonth: number;
  activeThisMonth: number;
  sparkline: number[];
}

export interface JournalAssetsSummary {
  total: number;
  active: number;
  paused: number;
  auto: number;
  admin: number;
  activePct: number;
}

export interface AccessCodesSummary {
  totalRedemptions: number;
  totalCodes: number;
  fullCodes: number;
  trialCodes: number;
  fullPct: number;
}

export interface SignalActivitySummary {
  total: number | null;
  newThisMonth: number;
  peakDaily: number;
  sparkline: number[];
}

export interface SchedulePipelinesSummary {
  journal: {
    enabled: boolean;
    intervalMinutes: number;
    marketHoursOnly: boolean;
    lastRunAt: string | null;
  };
  selection: {
    enabled: boolean;
    maxPerMarket: number;
    pruneDays: number;
    lastRunAt: string | null;
  };
  recap: {
    enabled: boolean;
    daily: boolean;
    weekly: boolean;
    monthly: boolean;
    hourWib: number;
    lastSentAt: string | null;
  };
}

function takeSparkline(series: readonly MonthlySeriesPoint[], limit = 10): number[] {
  if (!series.length) return [];
  return series.slice(-limit).map((point) => point.cumulative);
}

export function summarizeAdminUsers(
  users: readonly AdminUserRow[],
  series: readonly MonthlySeriesPoint[],
): AdminUsersSummary {
  let premium = 0;
  let trial = 0;
  let blocked = 0;
  for (const user of users) {
    if (user.tier === "premium") premium++;
    else if (user.tier === "trial") trial++;
    if (user.is_blocked) blocked++;
  }
  let newThisMonth = 0;
  let activeThisMonth = 0;
  for (const point of series) {
    newThisMonth += point.daily;
    activeThisMonth += point.active;
  }
  return {
    total: users.length,
    premium,
    trial,
    blocked,
    newThisMonth,
    activeThisMonth,
    sparkline: takeSparkline(series),
  };
}

export function summarizeJournalAssets(
  assets: readonly JournalAssetRow[],
): JournalAssetsSummary {
  const total = assets.length;
  let active = 0;
  let auto = 0;
  for (const asset of assets) {
    if (asset.active) active++;
    if (asset.source === "auto") auto++;
  }
  return {
    total,
    active,
    paused: total - active,
    auto,
    admin: total - auto,
    activePct: total > 0 ? Math.round((active / total) * 100) : 0,
  };
}

export function summarizeAccessCodes(
  codes: readonly AccessCodeRow[],
): AccessCodesSummary {
  let totalRedemptions = 0;
  let fullCodes = 0;
  let trialCodes = 0;
  for (const code of codes) {
    totalRedemptions += code.redemption_count;
    if (code.kind === "full") fullCodes++;
    else if (code.kind === "trial") trialCodes++;
  }
  const totalCodes = codes.length;
  return {
    totalRedemptions,
    totalCodes,
    fullCodes,
    trialCodes,
    fullPct: totalCodes > 0 ? Math.round((fullCodes / totalCodes) * 100) : 0,
  };
}

export function summarizeSignalActivity(
  total: number | null | undefined,
  series: readonly MonthlySeriesPoint[],
): SignalActivitySummary {
  let newThisMonth = 0;
  let peakDaily = 0;
  for (const point of series) {
    newThisMonth += point.daily;
    if (point.daily > peakDaily) peakDaily = point.daily;
  }
  return {
    total: total ?? null,
    newThisMonth,
    peakDaily,
    sparkline: takeSparkline(series),
  };
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

export function latestRecapTimestamp(
  settings: JournalSettingsRow | null | undefined,
): string | null {
  if (!settings) return null;
  const candidates = [
    settings.daily_summary_last_sent_at,
    settings.weekly_summary_last_sent_at,
    settings.monthly_summary_last_sent_at,
  ];
  let bestIso: string | null = null;
  let bestTime = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    const parsed = parseTimestamp(candidate);
    if (parsed > bestTime && candidate) {
      bestTime = parsed;
      bestIso = candidate;
    }
  }
  return bestIso;
}

export function summarizeSchedulePipelines(
  settings: JournalSettingsRow | null | undefined,
): SchedulePipelinesSummary | null {
  if (!settings) return null;
  const daily = Boolean(settings.daily_summary_enabled);
  const weekly = Boolean(settings.weekly_summary_enabled);
  const monthly = Boolean(settings.monthly_summary_enabled);
  return {
    journal: {
      enabled: Boolean(settings.enabled),
      intervalMinutes: settings.interval_minutes,
      marketHoursOnly: Boolean(settings.market_hours_only),
      lastRunAt: settings.last_run_at,
    },
    selection: {
      enabled: Boolean(settings.discovery_enabled),
      maxPerMarket: settings.discovery_max_per_market,
      pruneDays: settings.discovery_prune_days,
      lastRunAt: settings.discovery_last_run_at,
    },
    recap: {
      enabled: daily || weekly || monthly,
      daily,
      weekly,
      monthly,
      hourWib: settings.daily_summary_hour,
      lastSentAt: latestRecapTimestamp(settings),
    },
  };
}

export function buildSparklinePath(
  values: readonly number[],
  width = 64,
  height = 22,
  pad = 2,
): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);
  const stepX = innerW / (values.length - 1);

  return values
    .map((val, idx) => {
      const x = pad + idx * stepX;
      const y =
        max === min
          ? height / 2
          : height - pad - ((val - min) / (max - min)) * innerH;
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
