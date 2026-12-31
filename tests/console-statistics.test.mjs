import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { createServer } from "vite";

let server;

async function loadSummaryModel() {
  server ??= await createServer({
    appType: "custom",
    configFile: "vite.config.ts",
    logLevel: "silent",
    server: { middlewareMode: true, watch: null },
  });
  return server.ssrLoadModule(
    "/src/features/console/model/statistics-summary.ts",
  );
}

test.after(async () => {
  await server?.close();
});

test("statistics summary computes real KPI breakdowns and handles empty inputs safely", async () => {
  const {
    summarizeAdminUsers,
    summarizeJournalAssets,
    summarizeAccessCodes,
    summarizeSignalActivity,
  } = await loadSummaryModel();

  assert.deepEqual(summarizeAdminUsers([], []), {
    total: 0,
    premium: 0,
    trial: 0,
    blocked: 0,
    newThisMonth: 0,
    activeThisMonth: 0,
    sparkline: [],
  });

  const users = [
    { tier: "premium", is_blocked: false },
    { tier: "premium", is_blocked: true },
    { tier: "trial", is_blocked: false },
    { tier: "free", is_blocked: false },
  ];
  const userSeries = [
    { date: "2026-12-01", daily: 2, cumulative: 10, active: 3 },
    { date: "2026-12-02", daily: 1, cumulative: 11, active: 4 },
  ];
  assert.deepEqual(summarizeAdminUsers(users, userSeries), {
    total: 4,
    premium: 2,
    trial: 1,
    blocked: 1,
    newThisMonth: 3,
    activeThisMonth: 7,
    sparkline: [10, 11],
  });

  assert.deepEqual(summarizeJournalAssets([]), {
    total: 0,
    active: 0,
    paused: 0,
    auto: 0,
    admin: 0,
    activePct: 0,
  });

  assert.deepEqual(
    summarizeJournalAssets([
      { active: true, source: "admin" },
      { active: true, source: "auto" },
      { active: false, source: "auto" },
    ]),
    {
      total: 3,
      active: 2,
      paused: 1,
      auto: 2,
      admin: 1,
      activePct: 67,
    },
  );

  assert.deepEqual(summarizeAccessCodes([]), {
    totalRedemptions: 0,
    totalCodes: 0,
    fullCodes: 0,
    trialCodes: 0,
    fullPct: 0,
  });

  assert.deepEqual(
    summarizeAccessCodes([
      { kind: "full", redemption_count: 10 },
      { kind: "trial", redemption_count: 5 },
      { kind: "full", redemption_count: 3 },
    ]),
    {
      totalRedemptions: 18,
      totalCodes: 3,
      fullCodes: 2,
      trialCodes: 1,
      fullPct: 67,
    },
  );

  assert.deepEqual(summarizeSignalActivity(undefined, []), {
    total: null,
    newThisMonth: 0,
    peakDaily: 0,
    sparkline: [],
  });

  assert.deepEqual(
    summarizeSignalActivity(120, [
      { date: "2026-12-01", daily: 3, cumulative: 110, active: 0 },
      { date: "2026-12-02", daily: 7, cumulative: 117, active: 0 },
      { date: "2026-12-03", daily: 3, cumulative: 120, active: 0 },
    ]),
    {
      total: 120,
      newThisMonth: 13,
      peakDaily: 7,
      sparkline: [110, 117, 120],
    },
  );
});

test("schedule pipelines and sparkline path handle null, flat, and multi-point series", async () => {
  const {
    latestRecapTimestamp,
    summarizeSchedulePipelines,
    buildSparklinePath,
  } = await loadSummaryModel();

  assert.equal(latestRecapTimestamp(null), null);
  assert.equal(summarizeSchedulePipelines(null), null);

  const pipelines = summarizeSchedulePipelines({
    enabled: true,
    interval_minutes: 30,
    market_hours_only: true,
    last_run_at: "2026-12-29T06:00:00Z",
    discovery_enabled: false,
    discovery_max_per_market: 5,
    discovery_prune_days: 14,
    discovery_last_run_at: null,
    daily_summary_enabled: false,
    weekly_summary_enabled: true,
    monthly_summary_enabled: false,
    daily_summary_hour: 23,
    daily_summary_last_sent_at: "2026-12-20T16:00:00Z",
    weekly_summary_last_sent_at: "2026-12-27T16:00:00Z",
    monthly_summary_last_sent_at: null,
  });

  assert.deepEqual(pipelines, {
    journal: {
      enabled: true,
      intervalMinutes: 30,
      marketHoursOnly: true,
      lastRunAt: "2026-12-29T06:00:00Z",
    },
    selection: {
      enabled: false,
      maxPerMarket: 5,
      pruneDays: 14,
      lastRunAt: null,
    },
    recap: {
      enabled: true,
      daily: false,
      weekly: true,
      monthly: false,
      hourWib: 23,
      lastSentAt: "2026-12-27T16:00:00Z",
    },
  });

  assert.equal(buildSparklinePath([]), "");
  assert.equal(buildSparklinePath([42]), "");
  const flat = buildSparklinePath([5, 5, 5], 64, 22, 2);
  assert.match(flat, /^M2\.0,11\.0 L32\.0,11\.0 L62\.0,11\.0$/);
  const rising = buildSparklinePath([0, 50, 100], 64, 22, 2);
  assert.match(rising, /^M2\.0,20\.0 L32\.0,11\.0 L62\.0,2\.0$/);
});

test("statistics page implements Precision Terminal structure with real links and clean contracts", () => {
  const source = readFileSync(
    resolve("src/pages/console/statistics.tsx"),
    "utf8",
  );

  assert.match(source, /ComposedChart/);
  assert.match(source, /FilterGroup/);
  assert.match(source, /<Separator\s*\/>/);
  assert.match(source, /to="\/console\/users"/);
  assert.match(source, /to="\/console\/assets"/);
  assert.match(source, /to="\/console\/codes"/);
  assert.match(source, /to="\/console\/settings"/);
  assert.match(source, /e\.key === "Escape"/);
  assert.doesNotMatch(source, /<Dialog(?=[\s>])/);
  assert.doesNotMatch(source, /—/);
});
