import { z } from "zod";

/** US spot Bitcoin ETF net flow for one trading day (USD; + inflow, − outflow). */
export interface EtfFlowDay {
  date: string;
  netFlowUsd: number;
}

/** Days kept for the dialog's 1D/5D reads. */
const KEEP_DAYS = 30;

const tftcSchema = z.object({
  days: z.array(z.object({ date: z.iso.date(), netFlowUsd: z.number().nullable() })),
});

/** TFTC `data.json`: one row per US session since launch; a day without a total is skipped. */
export function normalizeEtfFlows(body: unknown): EtfFlowDay[] {
  const days = tftcSchema.parse(body).days.flatMap(({ date, netFlowUsd }) =>
    netFlowUsd != null && Number.isFinite(netFlowUsd) ? [{ date, netFlowUsd }] : [],
  );
  return days.sort((a, b) => a.date.localeCompare(b.date)).slice(-KEEP_DAYS);
}

/** Latest day and the trailing five-day sum. */
export function summarizeEtfFlows(days: EtfFlowDay[]) {
  const last = days.at(-1);
  if (!last) return null;
  return { date: last.date, day1Usd: last.netFlowUsd, day5Usd: days.slice(-5).reduce((sum, day) => sum + day.netFlowUsd, 0) };
}
