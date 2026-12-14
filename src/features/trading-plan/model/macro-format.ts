import type { TFunction } from "i18next";
import { PALETTE } from "@/constants";
import { releaseFamily } from "@/features/economic-calendar/model/calendar";

const RELEASE_LABELS: Record<string, string> = {
  fomc: "FOMC",
  "fomc-press": "FOMC",
  "fomc-minutes": "FOMC",
  cpi: "CPI",
  jobs: "NFP",
  ppi: "PPI",
  gdp: "GDP",
  pce: "PCE",
  jolts: "JOLTS",
};

export function eventLabel(title: string, country: string, t: TFunction): string {
  const family = country === "US" ? releaseFamily(title) : null;
  if (family) return RELEASE_LABELS[family];
  return t(
    /interest rate/i.test(title)
      ? "dialog.macro_rate_decision"
      : "dialog.macro_release",
  );
}

export function untilLabel(ms: number, t: TFunction): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return t("dialog.macro_in_minutes", { count: minutes });
  if (minutes < 48 * 60) {
    return t("dialog.macro_in_hours", { count: Math.round(minutes / 60) });
  }
  return t("dialog.macro_in_days", { count: Math.round(minutes / 1440) });
}

export const eventDate = (timestamp: number, locale: string) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(timestamp);

export const dayDate = (date: string, locale: string, withYear = false) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(Date.parse(`${date}T00:00:00Z`));

export const usdFlow = (value: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    notation: "compact",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value);

export const flowTone = (value: number) =>
  value > 0 ? PALETTE.positive.text : value < 0 ? PALETTE.negative.text : "";
