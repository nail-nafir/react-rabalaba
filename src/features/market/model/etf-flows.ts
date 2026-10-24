import { z } from "zod";

/** US spot crypto ETF net flow for one trading day (USD; + inflow, − outflow). */
export interface EtfFlowDay {
  date: string;
  netFlowUsd: number;
}

export const ETF_FLOW_ASSETS = { btc: "bitcoin", eth: "ethereum" } as const;
export type EtfFlowAsset = keyof typeof ETF_FLOW_ASSETS;

/** Days kept for the dialog's 1D/5D reads. */
const KEEP_DAYS = 30;

const coinGlassSchema = z.object({
  code: z.union([z.string(), z.number()]),
  data: z.array(z.record(z.string(), z.unknown())),
});

/** CoinGlass v4 documents both `flow_usd` and `change_usd` for this payload, so either is accepted. */
export function normalizeEtfFlows(body: unknown): EtfFlowDay[] {
  const { code, data } = coinGlassSchema.parse(body);
  if (String(code) !== "0") throw new Error(`CoinGlass returned code ${code}`);
  const days = data.flatMap((row) => {
    const timestamp = Number(row.timestamp);
    const netFlowUsd = Number(row.flow_usd ?? row.change_usd);
    return Number.isFinite(timestamp) && timestamp > 0 && Number.isFinite(netFlowUsd)
      ? [{ date: new Date(timestamp).toISOString().slice(0, 10), netFlowUsd }]
      : [];
  });
  if (data.length && !days.length) throw new Error("CoinGlass flow rows are unreadable");
  return days.sort((a, b) => a.date.localeCompare(b.date)).slice(-KEEP_DAYS);
}

/** Latest day and the trailing five-day sum. */
export function summarizeEtfFlows(days: EtfFlowDay[]) {
  const last = days.at(-1);
  if (!last) return null;
  return { date: last.date, day1Usd: last.netFlowUsd, day5Usd: days.slice(-5).reduce((sum, day) => sum + day.netFlowUsd, 0) };
}
