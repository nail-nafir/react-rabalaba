import type {
  JournalPeriodMonths,
  JournalSettingsRow,
} from "@/services/supabase/database.types";

export const SETTINGS_TABS = [
  "journal",
  "selection",
  "period",
  "summary",
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

export type SettingsTabStatusBadge =
  | {
      tab: "journal";
      active: boolean;
      intervalMinutes: number;
      marketHoursOnly: boolean;
    }
  | {
      tab: "selection";
      active: boolean;
      maxPerMarket: number;
      pruneDays: number;
    }
  | {
      tab: "period";
      active: true;
      periodMonths: JournalPeriodMonths;
      rolloverHourWib: number;
    }
  | {
      tab: "summary";
      active: boolean;
      hourWib: number;
      enabledCount: number;
      totalCount: 3;
    };

export function resolveSettingsTab(raw: string | null): SettingsTab {
  if (raw && (SETTINGS_TABS as readonly string[]).includes(raw)) {
    return raw as SettingsTab;
  }
  return "journal";
}

export function resolveSettingsTabBadge(
  tab: SettingsTab,
  settings: JournalSettingsRow,
): SettingsTabStatusBadge {
  switch (tab) {
    case "journal":
      return {
        tab: "journal",
        active: settings.enabled ?? true,
        intervalMinutes: settings.interval_minutes ?? 60,
        marketHoursOnly: settings.market_hours_only ?? false,
      };
    case "selection":
      return {
        tab: "selection",
        active: settings.discovery_enabled ?? false,
        maxPerMarket: settings.discovery_max_per_market ?? 5,
        pruneDays: settings.discovery_prune_days ?? 14,
      };
    case "period":
      return {
        tab: "period",
        active: true,
        periodMonths: settings.journal_period_months ?? 1,
        rolloverHourWib: 0,
      };
    case "summary": {
      const enabledCount =
        Number(Boolean(settings.daily_summary_enabled)) +
        Number(Boolean(settings.weekly_summary_enabled)) +
        Number(Boolean(settings.monthly_summary_enabled));
      return {
        tab: "summary",
        active: enabledCount > 0,
        hourWib: settings.daily_summary_hour ?? 23,
        enabledCount,
        totalCount: 3,
      };
    }
  }
}

export const DISCLAIMER_LANGS = ["id", "en"] as const;

export type DisclaimerLang = (typeof DISCLAIMER_LANGS)[number];

export function resolveDisclaimerLang(raw: string | null): DisclaimerLang {
  if (raw && (DISCLAIMER_LANGS as readonly string[]).includes(raw)) {
    return raw as DisclaimerLang;
  }
  return "id";
}

export interface ConsoleAccountProfile {
  displayName: string;
  email: string;
  avatarUrl: string | null;
  initials: string;
}

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function buildInitials(name: string): string {
  const parts = name
    .split(/[\s._-]+/)
    .map((part) => part.replace(/[^a-zA-Z0-9]/g, ""))
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return "AD";
}

export function resolveConsoleAccountProfile(
  user:
    | {
        email?: string | null;
        user_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined,
): ConsoleAccountProfile {
  const email = readTrimmedString(user?.email);
  const meta = user?.user_metadata ?? null;
  const rawName =
    readTrimmedString(meta?.full_name) || readTrimmedString(meta?.name);
  const emailHandle = email.includes("@")
    ? email.split("@")[0].trim()
    : email;
  const displayName = rawName || emailHandle || "Admin";
  const rawAvatar =
    readTrimmedString(meta?.avatar_url) || readTrimmedString(meta?.picture);
  const avatarUrl =
    rawAvatar.startsWith("https://") || rawAvatar.startsWith("http://")
      ? rawAvatar
      : null;

  return {
    displayName,
    email,
    avatarUrl,
    initials: buildInitials(displayName),
  };
}
