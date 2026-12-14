import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { once } from "node:events";
import { Worker as NodeWorker } from "node:worker_threads";
import { build } from "esbuild";
import { createServer } from "vite";
import React from "react";
import { renderToString } from "react-dom/server";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

let server;
async function load(path) {
  server ??= await createServer({
    appType: "custom",
    configFile: "vite.config.ts",
    logLevel: "silent",
    server: { middlewareMode: true, watch: null },
  });
  return server.ssrLoadModule(path);
}
test.after(async () => {
  await server?.close();
});

const candles = Array.from({ length: 360 }, (_, i) => {
  const close = 100 + i * 0.1 + Math.sin(i / 8) * 8;
  return {
    timestamp: 1704067200 + i * 3600,
    open: close - 0.3,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10000 + i * 100,
  };
});
const asset = { symbol: "BTC-USD", assetType: "crypto", timeframe: "swing" };

test("chart controls keep the Auto reset button and terminal settings affordance", () => {
  const terminal = readFileSync(
    "src/features/market/components/asset-signal-table.tsx",
    "utf8",
  );
  const chart = readFileSync(
    "src/features/trading-plan/components/trade-setup-chart.tsx",
    "utf8",
  );
  const refreshControl = terminal.match(
    /\{t\("market\.screener"\)\}[\s\S]*?<Button[\s\S]*?<\/Button>/,
  )?.[0];
  const controls = chart.match(
    /\{\/\* Chart controls, top-right[\s\S]*?\{settings\}/,
  )?.[0];
  const autoControl = chart.match(
    /<Button[\s\S]*?\{t\("dialog\.chart_auto"\)\}[\s\S]*?<\/Button>/,
  )?.[0];
  const expectedClass =
    "h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer";

  assert.ok(refreshControl);
  assert.ok(autoControl);
  assert.match(refreshControl, /variant="link"/);
  assert.match(refreshControl, /size="icon"/);
  assert.ok(refreshControl.includes(`className="${expectedClass}"`));
  // Top-right cluster holds actions + settings using the plain terminal control
  // affordance and stops drags/double-clicks from firing underneath. Auto lives
  // in the top bar without a duplicate RefreshCw icon.
  assert.ok(controls);
  assert.match(controls, /className="absolute right-2 top-2 z-10 flex items-center gap-1"/);
  assert.match(controls, /onPointerDown=\{\(e\) => e\.stopPropagation\(\)\}/);
  assert.match(controls, /onDoubleClick=\{\(e\) => e\.stopPropagation\(\)\}/);
  assert.doesNotMatch(controls, /RefreshCw/);
  assert.doesNotMatch(
    controls,
    /bg-background|backdrop-blur|rounded-md|border-border|shadow-xs/,
  );
  assert.match(autoControl, /aria-pressed=\{viewport === null\}/);
  assert.match(autoControl, /setViewport\(null\)/);
  assert.ok(chart.includes(`const CHART_CONTROL =\n  "${expectedClass}";`));
  const settingsTrigger = chart.match(/<DropdownMenuTrigger asChild>[\s\S]*?<\/Button>/)?.[0];
  assert.match(settingsTrigger, /variant="link"/);
  assert.match(settingsTrigger, /className=\{CHART_CONTROL\}/);

  assert.match(chart, /overscroll-x-none/);
  assert.match(chart, /overflow-x-auto/);
  assert.match(chart, /touchAction: "pan-y"/);
  assert.match(chart, /addEventListener\("wheel", onWheel, \{ passive: false \}\)/);

  for (const path of [
    "src/features/trading-plan/components/asset-detail-dialog.tsx",
    "src/features/follow-trade/components/trade-detail-dialog.tsx",
  ]) {
    const dialog = readFileSync(path, "utf8");
    assert.match(dialog, /TradeSetupChart/);
    assert.match(dialog, /<TradeSetupChart/);
  }
});

test("closed market and journal dialogs do not mount detail queries or analysis", async () => {
  const { AssetDetailDialog } = await load(
    "/src/features/trading-plan/components/asset-detail-dialog.tsx",
  );
  const { TradeDetailDialog } = await load(
    "/src/features/follow-trade/components/trade-detail-dialog.tsx",
  );
  // No query/auth providers: rendering a detail child here would throw.
  // Both open from the URL (?symbol= / ?trade=); closed renders nothing.
  for (const [component, props] of [
    [
      AssetDetailDialog,
      {
        symbol: asset.symbol,
        signalStateAvailable: false,
        signalStateFetching: false,
      },
    ],
    [TradeDetailDialog, { trade: { id: "saved-trade", symbol: asset.symbol } }],
  ]) {
    const html = renderToString(
      React.createElement(component, {
        ...props,
        open: false,
        onOpenChange() {},
      }),
    );
    assert.equal(html, "");
  }
});

test("mini charts render through Recharts with their SSR-safe dimensions", async () => {
  const { Sparkline } = await load("/src/components/charts/sparkline.tsx");
  const { StrengthBar } = await load(
    "/src/components/charts/strength-bar.tsx",
  );
  const { SuccessRateBar } = await load(
    "/src/components/charts/success-rate-bar.tsx",
  );
  const i18n = createInstance();
  await i18n.init({
    lng: "en",
    resources: { en: { translation: {} } },
  });
  const html = renderToString(
    React.createElement(
      I18nextProvider,
      { i18n },
      React.createElement(
        "div",
        null,
        React.createElement(Sparkline, {
          values: [100, 102, 101, 104],
          width: 64,
          height: 32,
        }),
        React.createElement(StrengthBar, { value: 71 }),
        React.createElement(SuccessRateBar, { wins: 13, total: 40 }),
      ),
    ),
  );
  assert.match(html, /recharts-surface/);
  assert.doesNotMatch(html, /<polyline|<polygon/);
});

test("worker runs the same engine and preserves metrics across the message boundary", async () => {
  const { runBacktest } = await load("/src/core/engine/backtest.ts");
  const { outputFiles } = await build({
    entryPoints: ["src/features/trading-plan/model/backtest.worker.ts"],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    alias: { "@": "./src" },
  });
  const worker = new NodeWorker(
    `const { parentPort } = require('node:worker_threads'); global.self = { postMessage: value => parentPort.postMessage(value) };\n${outputFiles[0].text}\nparentPort.on('message', data => self.onmessage({ data }));`,
    { eval: true },
  );
  try {
    for (const assetType of [
      "crypto",
      "us-stock",
      "id-stock",
      "forex",
      "commodity",
    ]) {
      const message = once(worker, "message");
      worker.postMessage({ candles, assetType, timeframe: "swing" });
      // The dialog backtest mirrors the live journal's engine-v8 runner exits.
      assert.deepEqual((await message)[0], {
        metrics: runBacktest(candles, {
          assetType,
          timeframe: "swing",
          exitMode: "runner",
        }).metrics,
      });
    }
    const message = once(worker, "message");
    worker.postMessage({
      candles: null,
      assetType: "crypto",
      timeframe: "swing",
    });
    assert.equal(typeof (await message)[0].error, "string");
  } finally {
    await worker.terminate();
  }
});

test("backtest cache revisions, close cancellation, errors and retry release their workers", async (t) => {
  const { assetBacktestOptions, runBacktestInWorker } = await load(
    "/src/features/trading-plan/hooks/use-asset-backtest.ts",
  );
  const workers = [];
  class FakeWorker {
    terminated = false;
    constructor() {
      workers.push(this);
    }
    postMessage(input) {
      this.input = input;
    }
    terminate() {
      this.terminated = true;
    }
    finish(data) {
      this.onmessage({ data });
    }
  }
  const originalWorker = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  globalThis.Worker = FakeWorker;
  t.after(() => {
    if (originalWorker)
      Object.defineProperty(globalThis, "Worker", originalWorker);
    else delete globalThis.Worker;
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const metrics = { trades: 0, profitFactor: Infinity };
  try {
    const first = client.fetchQuery(assetBacktestOptions(asset, candles, 1));
    workers.at(-1).finish({ metrics });
    assert.deepEqual(await first, metrics);
    assert.equal(workers.at(-1).terminated, true);
    assert.deepEqual(
      await client.fetchQuery(assetBacktestOptions(asset, candles, 1)),
      metrics,
    );
    assert.equal(
      workers.length,
      1,
      "warm revision must not start another worker",
    );

    const updated = client.fetchQuery(assetBacktestOptions(asset, candles, 2));
    assert.equal(workers.length, 2, "new candle revision gets fresh metrics");
    workers.at(-1).finish({ metrics });
    await updated;
    assert.notDeepEqual(
      assetBacktestOptions(asset, candles, 2).queryKey,
      assetBacktestOptions({ ...asset, timeframe: "position" }, candles, 2)
        .queryKey,
    );
    assert.equal(
      assetBacktestOptions(asset, candles.slice(0, 149), 1).enabled,
      false,
    );

    const options = assetBacktestOptions(asset, candles, 3);
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});
    const cancelled = workers.at(-1);
    unsubscribe();
    assert.equal(
      cancelled.terminated,
      true,
      "closing the last observer aborts computation",
    );
    cancelled.finish({ metrics });
    assert.equal(
      client.getQueryData(options.queryKey),
      undefined,
      "cancelled output must not enter cache",
    );

    const failed = client.fetchQuery(assetBacktestOptions(asset, candles, 4));
    workers.at(-1).finish({ error: "engine failure" });
    await assert.rejects(failed, /engine failure/);
    assert.equal(workers.at(-1).terminated, true);
    const retried = client.fetchQuery(assetBacktestOptions(asset, candles, 4));
    workers.at(-1).finish({ metrics });
    assert.deepEqual(await retried, metrics);

    for (const event of ["onerror", "onmessageerror"]) {
      const promise = runBacktestInWorker(
        { candles, assetType: "crypto", timeframe: "swing" },
        new AbortController().signal,
      );
      workers.at(-1)[event]({ message: "worker crash", preventDefault() {} });
      await assert.rejects(promise);
      assert.equal(workers.at(-1).terminated, true);
    }
    const aborted = new AbortController();
    aborted.abort();
    const count = workers.length;
    await assert.rejects(runBacktestInWorker({ candles }, aborted.signal), {
      name: "AbortError",
    });
    assert.equal(
      workers.length,
      count,
      "pre-cancelled work never creates a worker",
    );
  } finally {
    client.clear();
  }
});

test("dialog accordions keep card ring-1 unclipped, follow decision order, and scale backtest WR% correctly", () => {
  const dialog = readFileSync(
    "src/features/trading-plan/components/asset-detail-dialog.tsx",
    "utf8",
  );
  const chart = readFileSync(
    "src/features/trading-plan/components/trade-setup-chart.tsx",
    "utf8",
  );

  // 1. Padding lives inside AccordionTrigger & AccordionContent, never on AccordionItem,
  //    so AccordionPrimitive.Content's overflow-hidden never clips nested Card ring-1 edges.
  const itemTags = dialog.match(/<AccordionItem[^>]*>/g) ?? [];
  const triggerTags = dialog.match(/<AccordionTrigger[^>]*>/g) ?? [];
  const contentTags = dialog.match(/<AccordionContent[^>]*>/g) ?? [];
  assert.equal(itemTags.length, 4);
  assert.equal(triggerTags.length, 4);
  assert.equal(contentTags.length, 4);
  for (const tag of itemTags) {
    assert.doesNotMatch(tag, /\bpx-4\b/);
  }
  for (const tag of triggerTags) {
    assert.match(tag, /\bpx-4\b/);
  }
  for (const tag of contentTags) {
    assert.match(tag, /\bpx-4\b/);
  }

  // 2. Accordion order below Chart (#1) and Trading Setup (#2):
  //    score -> indicators -> backtest -> context.
  const order = [...dialog.matchAll(/<AccordionItem\s+value="([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(order, ["score", "indicators", "backtest", "context"]);

  // 3. Backtest winRate is 0..1; header badge must scale by 100 and compare against 0.5.
  assert.match(dialog, /backtest\.winRate\)\)\s*\*\s*100/);
  assert.match(dialog, /backtest\.winRate\s*>=\s*0\.5/);
  assert.doesNotMatch(dialog, /backtest\.winRate\s*>=\s*50/);

  // 4. Day Range gauge lives inside the Technical Indicators accordion (not below TradeSetupChart).
  const dayRangeCard = readFileSync(
    "src/features/trading-plan/components/day-range-card.tsx",
    "utf8",
  );
  assert.match(dialog, /<DayRangeCard\b[\s\S]*?embedded/);
  assert.match(dayRangeCard, /dialog\.chart_range_pos/);
  assert.doesNotMatch(chart, /dialog\.chart_day_range/);
  assert.doesNotMatch(chart, /from "@\/components\/ui\/progress"/);

  // 5. Dialog header shows only the single trend badge (no duplicate ribbon flip badge).
  assert.match(dialog, /<TrendIndicator\s+trend=\{outlook\.trend\}\s+variant="badge"\s*\/>/);
  assert.doesNotMatch(dialog, /flipText|chart_flip_bull|chart_flip_bear/);
});

test("TrendIndicator badge variant renders text-only without an icon while inline keeps its icon", async () => {
  const { TrendIndicator } = await load(
    "/src/components/shared/trend-indicator.tsx",
  );
  const idLocale = JSON.parse(
    readFileSync("src/assets/locales/id.json", "utf8"),
  );
  const i18n = createInstance();
  await i18n.init({
    lng: "id",
    resources: { id: { translation: idLocale } },
  });

  const badgeHtml = renderToString(
    React.createElement(
      I18nextProvider,
      { i18n },
      React.createElement(TrendIndicator, {
        trend: "bullish",
        variant: "badge",
      }),
    ),
  );
  assert.doesNotMatch(badgeHtml, /<svg/);
  assert.match(badgeHtml, /Bullish/i);

  const inlineHtml = renderToString(
    React.createElement(
      I18nextProvider,
      { i18n },
      React.createElement(TrendIndicator, {
        trend: "bearish",
        variant: "inline",
      }),
    ),
  );
  assert.match(inlineHtml, /<svg/);
  assert.match(inlineHtml, /Bearish/i);
});

test("BacktestPerformancePanel renders scorecard, tier breakdown, loading, error, and insufficient states", async () => {
  const { BacktestPerformancePanel } = await load(
    "/src/features/trading-plan/components/backtest-performance-panel.tsx",
  );
  const idLocale = JSON.parse(
    readFileSync("src/assets/locales/id.json", "utf8"),
  );
  const i18n = createInstance();
  await i18n.init({
    lng: "id",
    resources: { id: { translation: idLocale } },
  });

  const renderPanel = (props) =>
    renderToString(
      React.createElement(
        I18nextProvider,
        { i18n },
        React.createElement(BacktestPerformancePanel, {
          backtestLoading: false,
          backtestFetching: false,
          backtestError: false,
          onRetry() {},
          calibration: null,
          ...props,
        }),
      ),
    );

  // Ready state with real 0..1 winRate, tier breakdown, and active regime summary.
  const readyHtml = renderPanel({
    backtest: {
      trades: 40,
      winRate: 0.6,
      expectancy: 0.42,
      profitFactor: 1.95,
      maxDrawdownR: 2.8,
      perTier: {
        A: { trades: 10, winRate: 0.7, expectancy: 0.65 },
        B: { trades: 20, winRate: 0.6, expectancy: 0.4 },
        C: { trades: 0, winRate: 0, expectancy: 0 },
      },
      perRegime: {
        trending: { trades: 25, winRate: 0.64, expectancy: 0.5 },
        ranging: { trades: 15, winRate: 0.53, expectancy: 0.25 },
        high_volatility: { trades: 0, winRate: 0, expectancy: 0 },
        low_volatility: { trades: 0, winRate: 0, expectancy: 0 },
      },
    },
    calibration: {
      tier: "B",
      winRate: 0.6,
      expectancy: 0.4,
      sample: 32,
      regimeWinRate: 0.64,
      regimeSample: 25,
      sufficient: true,
    },
    activeTier: "B",
    activeRegime: "trending",
  });
  const plainReady = readyHtml.replace(/<!-- -->/g, "");
  assert.match(plainReady, /60%/);
  assert.match(plainReady, /\+0\.42R/);
  assert.match(plainReady, /1\.95x/);
  assert.match(plainReady, /-2\.80R/);
  assert.match(plainReady, /Menang 24 · Kalah 16/);
  assert.match(plainReady, /Menang<\/span><strong[^>]*>24<\/strong>/);
  assert.match(plainReady, /Kalah<\/span><strong[^>]*>16<\/strong>/);
  assert.match(plainReady, /<svg\b[^>]*viewBox="0 0 120 120"/);
  assert.match(plainReady, /Tingkat B<\/span><span[^>]*>Aktif<\/span>/);
  assert.match(plainReady, /0 transaksi/);
  assert.match(plainReady, /Belum ada data historis/);
  assert.match(plainReady, /64% WR · 25 trade/);
  assert.doesNotMatch(plainReady, /<table\b/);

  // Loading, error, and insufficient states.
  assert.match(renderPanel({ backtestLoading: true }), /role="status"/);
  assert.match(renderPanel({ backtestError: true }), /role="alert"/);
  assert.match(
    renderPanel({ backtest: { trades: 0, winRate: 0, expectancy: 0, profitFactor: 0, maxDrawdownR: 0, perTier: {}, perRegime: {} } }),
    /terlalu pendek/,
  );
});

test("resolveAnalysisText formats trend prices in Rp for id-stock and USD for non-id assets", async () => {
  const { resolveAnalysisText } = await load("/src/lib/analysis-text.ts");
  const idLocale = JSON.parse(
    readFileSync("src/assets/locales/id.json", "utf8"),
  );
  const enLocale = JSON.parse(
    readFileSync("src/assets/locales/en.json", "utf8"),
  );
  const i18n = createInstance();
  await i18n.init({
    lng: "id",
    resources: {
      id: { translation: idLocale },
      en: { translation: enLocale },
    },
  });

  const bearishTrend = {
    key: "analysis.trend.bearish",
    params: {
      close: "8500.00",
      ema20: "9243.74",
      ema50: "9509.79",
      adx: "34.0",
      plusDI: "7.6",
      minusDI: "42.5",
      adxStrength: { tkey: "analysis.trend.adx_strong" },
      readiness: "",
    },
  };
  const sidewaysTrend = {
    key: "analysis.trend.sideways",
    params: { ...bearishTrend.params },
  };

  for (const lang of ["id", "en"]) {
    await i18n.changeLanguage(lang);
    const idText = resolveAnalysisText(i18n.t.bind(i18n), bearishTrend, "id-stock");
    assert.match(idText, /EMA20 \(Rp9\.244\)/);
    assert.match(idText, /EMA50 \(Rp9\.510\)/);
    assert.doesNotMatch(idText, /\$/);

    const idSideways = resolveAnalysisText(i18n.t.bind(i18n), sidewaysTrend, "id-stock");
    assert.match(idSideways, /Rp8\.500/);
    assert.doesNotMatch(idSideways, /\$/);

    const usText = resolveAnalysisText(i18n.t.bind(i18n), bearishTrend, "us-stock");
    assert.match(usText, /EMA20 \(\$9,243\.74\)/);
    assert.match(usText, /EMA50 \(\$9,509\.79\)/);
  }
});

test("AssetDetailDialog Context follows top-down order and avoids duplicate VIX in UsMacroCard", () => {
  const dialog = readFileSync(
    "src/features/trading-plan/components/asset-detail-dialog.tsx",
    "utf8",
  );
  const cards = readFileSync(
    "src/features/trading-plan/components/dialog-radar-cards.tsx",
    "utf8",
  );

  const contextAccordion = dialog.indexOf('value="context"');
  assert.notEqual(contextAccordion, -1);
  const contextStart = dialog.indexOf(
    '<div className="@container space-y-3">',
    contextAccordion,
  );
  assert.notEqual(contextStart, -1);
  const block = dialog.slice(contextStart, dialog.indexOf("</AccordionContent>", contextStart));

  const idxOf = (needle) => {
    const pos = block.indexOf(needle);
    assert.notEqual(pos, -1, `Missing ${needle} in Context accordion`);
    return pos;
  };

  // Tier 1 (Global) -> Tier 2 (Market & Sector) -> Tier 3 (Asset-Specific)
  const globalPos = idxOf("<GlobalMacroAgendaCard");
  const marketEnd = Math.max(
    idxOf("<CryptoSentimentCycleCard"),
    idxOf("<IdxMacroPressureCard"),
    idxOf("<UsMacroCard"),
    idxOf('group="leveraged_funds"'),
  );
  const sectorPos = idxOf("<SectorRotationCard");
  const assetStart = Math.min(
    idxOf("<IdxExecutionRulesCard"),
    idxOf("<PerpDerivativesCard"),
    idxOf("<CotPositionCard"),
    idxOf('t("dialog.fund_title")'),
  );
  const insiderPos = idxOf('t("dialog.fund_insider_recent")');

  assert.ok(globalPos < idxOf("<CryptoMajorPerpsCard"));
  assert.ok(globalPos < idxOf("<IdxForeignFlowCard"));
  assert.ok(globalPos < idxOf("<UsMacroCard"));
  assert.ok(globalPos < idxOf("<CotOverviewCard"));
  assert.ok(marketEnd < sectorPos);
  assert.ok(sectorPos < assetStart);
  assert.ok(idxOf('t("dialog.fund_title")') < insiderPos);

  // VIX belongs in GlobalMacroAgendaCard and must not duplicate inside UsMacroCard.
  const globalCard = cards.slice(
    cards.indexOf("export function GlobalMacroAgendaCard"),
    cards.indexOf("export function CryptoMajorPerpsCard"),
  );
  const usMacroCard = cards.slice(
    cards.indexOf("export function UsMacroCard"),
    cards.indexOf("export function CotOverviewCard"),
  );
  assert.ok(globalCard.includes('t("intelligence.metric_vix")'));
  assert.equal(usMacroCard.includes('t("intelligence.metric_vix")'), false);
});
