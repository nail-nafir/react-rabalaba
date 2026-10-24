/** Read-only engine research: development selects one candidate before opening holdout. */
import { createServer } from "vite";
import { parseArgs } from "node:util";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { aggregate, windowTrades, compare, selectCandidate, cohortReport } from "./research-metrics.mjs";
import { ASSET_CLASSES, readJournal, journalTrades, journalAuditReport, readJson, writeJson, fetchChart, excursions, reconstructJournalEntries, digest, claimHoldout } from "./research-data.mjs";
import { STRATEGIES, CANDIDATES, BENCHMARKS, BEI_SHORTABLE, ARENA, tideByDay, tideOf, runAtr } from "./research-strategies.mjs";

const DAY = 86400;
/** engine-v7 went live 2026-10-01 13:19 WIB; the live parity check starts there. */
const V7_LIVE_FROM = Date.parse("2026-10-01T06:19:00Z") / 1000;

export function dateBounds(from, to) {
  const parse = (date) => {
    const timestamp = Date.parse(`${date}T00:00:00Z`) / 1000;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp) || new Date(timestamp * 1000).toISOString().slice(0, 10) !== date) throw new Error("Dates must be valid YYYY-MM-DD (UTC)");
    return timestamp;
  };
  const start = parse(from), end = parse(to);
  if (end <= start || end > Date.now() / 1000) throw new Error("Choose a completed historical date range");
  const holdoutStart = start + Math.floor((end - start) / DAY * 0.75) * DAY;
  const development = Array.from({ length: 3 }, (_, i) => [
    start + Math.floor((holdoutStart - start) / DAY * i / 3) * DAY,
    start + Math.floor((holdoutStart - start) / DAY * (i + 1) / 3) * DAY,
  ]);
  return { start, end, holdoutStart, development };
}

async function sourceHash() {
  const files = [];
  for (const dir of ["src/core", "src/constants", "src/types", "scripts"]) {
    for (const file of await readdir(dir, { recursive: true })) {
      if (/\.(ts|mjs)$/.test(file)) files.push(join(dir, file));
    }
  }
  return digest(await Promise.all(files.sort().map(async (file) => `${file}\n${await readFile(file, "utf8")}`)));
}

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    out: { type: "string", default: "research.local/run" }, from: { type: "string" }, to: { type: "string" },
    "per-class": { type: "string" }, journal: { type: "string" },
    "journal-cache": { type: "string" }, "development-only": { type: "boolean", default: false },
    "journal-only": { type: "boolean", default: false },
    // Re-runs an already claimed holdout from the study's saved inputs (same selection, cached charts).
    "resume-holdout": { type: "boolean", default: false },
  } });
  const resume = values["resume-holdout"];
  const perClass = Number(values["per-class"] ?? positionals[0] ?? Infinity);
  if (!(perClass > 0) || (perClass !== Infinity && !Number.isInteger(perClass))) throw new Error("per-class must be a positive integer");
  const out = resolve(values.out);
  await mkdir(out, { recursive: true });
  // A directory is an immutable study, not a place to overwrite an inspected holdout.
  const to = values.to ?? new Date().toISOString().slice(0, 10);
  const from = values.from ?? new Date(Date.parse(to) - 360 * DAY * 1000).toISOString().slice(0, 10);
  const bounds = dateBounds(from, to);
  const protocol = {
    engine: "engine-v8", from, to, ...bounds, perClass: Number.isFinite(perClass) ? perClass : "all",
    candidates: CANDIDATES, references: ["v7"], arena: ARENA, benchmarks: BENCHMARKS,
    baseline: { exitMode: "runner", signalEpisodes: true, window: "60 observed exchange dates (crypto: UTC dates)" },
    holdoutPlan: "Opened once: v8 vs v7 always, plus the selected challenger vs v8 when one passes development.",
    exclusions: "Symbols without complete history at the window start, failed adapter parity or fetch errors are excluded and listed.",
    thresholds: { expectancyDeltaR: 0.05, minProfitFactor: 1.1, minRetention: 0.5 },
    sourceHash: await sourceHash(), createdAt: new Date().toISOString(),
    mode: values["journal-only"] ? "journal-audit" : "historical-experiments",
  };
  if (resume) {
    const saved = await readJson(join(out, "protocol.json"));
    if (saved.from !== from || saved.to !== to) throw new Error("--resume-holdout needs the study's own --from and --to");
  } else await writeJson(join(out, "protocol.json"), protocol, true);
  const server = await createServer({ appType: "custom", configFile: "vite.config.ts", logLevel: "silent", server: { middlewareMode: true, watch: null } });
  try {
    const load = (file) => server.ssrLoadModule(file);
    const [{ buildDecisionSeries, replayDecisionSeries }, { normalizeYahooCandles, closedCandlesForSignal, resampleCandlesToDaily },
      { entryDiagnostics, sessionStartIndices }, { rowToFollowedTrade }, { computePnl, ENTRY_BAR_TOLERANCE_MS },
      { TRADE_COSTS, MAX_COST_TO_RISK, ENGINE_VERSION }, assets, { adaptYahooChart }, { calculateEMA }, { computeTradingPlan }] = await Promise.all([
      load("/src/core/engine/backtest.ts"), load("/src/core/market/candles.ts"), load("/src/core/engine/research.ts"),
      load("/src/core/trade/journal-mapper.ts"), load("/src/core/trade/follow-trade-model.ts"), load("/src/constants/signals.ts"),
      load("/src/constants/assets.ts"), load("/src/services/adapters/yahoo-adapter.ts"), load("/src/core/engine/indicators.ts"),
      load("/src/core/engine/trading-plan.ts"),
    ]);
    const deps = { computeTradingPlan, TRADE_COSTS, MAX_COST_TO_RISK };
    const tideDeps = { sessionStartIndices, resampleCandlesToDaily, calculateEMA };
    if (ENGINE_VERSION !== protocol.engine) throw new Error("Research baseline must be reviewed for the current engine version");
    let journal;
    try {
      journal = values["journal-cache"] ? await readJson(values["journal-cache"])
        : resume ? await readJson(join(out, "journal-source.json")) : await readJournal(values.journal);
    }
    catch (error) { journal = { source: "unavailable", reason: error.message, rows: [], assets: [] }; }
    const actual = journalTrades(journal.rows, { rowToFollowedTrade, computePnl, costs: TRADE_COSTS, entryBarToleranceMs: ENTRY_BAR_TOLERANCE_MS });
    const reconstructDeps = { sessionStartIndices, adaptYahooChart, entryDiagnostics, engineVersion: ENGINE_VERSION };
    if (!resume) await writeJson(join(out, "journal-source.json"), journal, true);
    if (values["journal-only"]) {
      const errors = [];
      const symbols = [...new Set(actual.trades.filter((t) => t.engineVersion === ENGINE_VERSION).map((t) => t.symbol))].sort();
      for (const [index, symbol] of symbols.entries()) {
        console.log(`[${index + 1}/${symbols.length}] journal ${symbol}`);
        try {
          let raw;
          try { raw = await fetchChart(symbol, join(out, "charts")); }
          catch (error) {
            errors.push({ symbol, error: error.message, fallback: "60d; incomplete entry history stays unavailable" });
            raw = await fetchChart(symbol, join(out, "charts"), "60d");
          }
          const candles = normalizeYahooCandles(raw.indicators.quote[0], raw.timestamp, { requirePhysical: true, requireTimestamps: true });
          reconstructJournalEntries(actual.trades.filter((t) => t.symbol === symbol), raw, candles, reconstructDeps);
        } catch (error) { errors.push({ symbol, error: error.message }); }
      }
      const report = journalAuditReport(journal, actual, ENGINE_VERSION);
      await writeJson(join(out, "journal-audit.json"), { ...report, errors }, true);
      console.log(JSON.stringify({ versions: report.versions, diagnostics: report.diagnostics, dataFailures: errors.length }, null, 2));
      return { out, mode: "journal-audit" };
    }
    const universe = resume ? await readJson(join(out, "universe.json")) : [];
    const defaults = { crypto: assets.DEFAULT_CRYPTO_TICKERS, "us-stock": assets.DEFAULT_US_STOCK_TICKERS, "id-stock": assets.DEFAULT_ID_STOCK_TICKERS, commodity: assets.DEFAULT_COMMODITY_TICKERS, forex: assets.DEFAULT_FOREX_TICKERS };
    for (const assetType of resume ? [] : ASSET_CLASSES) {
      const configured = (journal.assets ?? []).filter((a) => a.asset_type === assetType).map((a) => a.symbol);
      const symbols = configured.length ? [...defaults[assetType].filter((s) => configured.includes(s)), ...configured] : defaults[assetType];
      for (const symbol of [...new Set(symbols)].slice(0, perClass)) universe.push({ symbol, assetType });
    }
    if (!resume) await writeJson(join(out, "universe.json"), universe, true);
    const history = [], coverage = [], errors = [];
    const all = Object.fromEntries(["baseline", ...Object.keys(STRATEGIES)].map((name) => [name, []]));
    const closedCandles = (raw) => closedCandlesForSignal(normalizeYahooCandles(raw.indicators.quote[0], raw.timestamp, { requirePhysical: true, requireTimestamps: true }), { interval: "1h", nowSeconds: bounds.end });

    // Tides only read completed days before each decision, so one full series per symbol is look-ahead free.
    const tides = new Map();
    const tideFor = async (symbol) => {
      if (!tides.has(symbol)) {
        const raw = await fetchChart(symbol, join(out, "charts"));
        tides.set(symbol, tideByDay(closedCandles(raw), raw.meta.exchangeTimezoneName ?? "UTC", tideDeps));
      }
      return tides.get(symbol);
    };
    const optionsFor = ({ assetType, sessionTimeZone = "UTC" }) => ({
      assetType, timeframe: "swing", includeResearchFeatures: true, lookbackSessions: 60, sessionTimeZone,
    });
    const halfYear = (timestamp) => { const d = new Date(timestamp * 1000); return `${d.getUTCFullYear()}-H${d.getUTCMonth() < 6 ? 1 : 2}`; };
    const replay = async ({ symbol, assetType, sessionTimeZone }, candles, decisions, name) => {
      const item = { symbol, assetType, sessionTimeZone };
      const classTides = await tideFor(BENCHMARKS[item.assetType] ?? item.symbol);
      const context = { candles, decisions, assetType: item.assetType, tides: classTides, ownTides: await tideFor(item.symbol), deps };
      const { decisions: own = decisions, ...options } = name === "baseline" ? {} : STRATEGIES[name](context);
      const byBar = new Map(decisions.map((d) => [d.barIndex, d]));
      return replayDecisionSeries(candles, own, {
        assetType: item.assetType, exitMode: "runner", signalEpisodes: true, ...options,
      }).trades.map((trade) => {
        const decision = byBar.get(trade.decisionIndex);
        const direction = trade.direction === "long" ? 1 : -1;
        return {
          ...trade, ...item, strategy: name, engineVersion: ENGINE_VERSION, decisionClosedAt: trade.decisionTimestamp + 3600,
          tide: decision ? tideOf(classTides, decision, direction) : "unknown",
          halfYear: halfYear(trade.exitTimestamp),
          executable: !(item.assetType === "id-stock" && trade.direction === "short" && !BEI_SHORTABLE.has(item.symbol)),
          diagnostics: {
            ...trade.research, runAtr: decision ? runAtr(candles, trade.decisionIndex, direction, decision.outlook.indicators.atr) : null,
            ...excursions(trade, candles), publicationLagSeconds: null,
          },
        };
      });
    };

    for (const [index, item] of (resume ? [] : universe).entries()) {
      console.log(`[${index + 1}/${universe.length}] ${item.symbol}`);
      try {
        const raw = await fetchChart(item.symbol, join(out, "charts"));
        item.sessionTimeZone = raw.meta.exchangeTimezoneName ?? "UTC";
        const allCandles = normalizeYahooCandles(raw.indicators.quote[0], raw.timestamp, { requirePhysical: true, requireTimestamps: true });
        const candles = closedCandles(raw);
        const developmentCandles = candles.filter((c) => c.timestamp + 3600 <= bounds.holdoutStart);
        const baseline = buildDecisionSeries(developmentCandles, optionsFor(item));
        const inDevelopment = baseline.filter((d) => d.research.decisionClosedAt >= bounds.start);
        const row = { ...item, candles: candles.length, decisions: inDevelopment.length, dataHash: digest(raw) };
        coverage.push(row);
        row.completeHistory = baseline.some((d) => d.research.decisionClosedAt <= bounds.start && d.research.candleCount >= 120);
        // Check the shared adapter using the exact source payload; no fetched quote enters research decisions.
        const recent = await fetchChart(item.symbol, join(out, "charts"), "60d");
        const recentCandles = closedCandlesForSignal(normalizeYahooCandles(recent.indicators.quote[0], recent.timestamp, { requirePhysical: true }), { interval: "1h", regularSessionEnd: recent.meta.currentTradingPeriod?.regular?.end });
        const sentinel = { ...recentCandles.at(-1), timestamp: recentCandles.at(-1).timestamp + 3600 };
        const last = buildDecisionSeries([...recentCandles, sentinel], { assetType: item.assetType }).at(-1);
        row.adapterParity = JSON.stringify(last?.outlook) === JSON.stringify(adaptYahooChart(recent)?.outlook);
        reconstructJournalEntries(actual.trades.filter((t) => t.symbol === item.symbol), raw, allCandles, reconstructDeps);
        row.excluded = !row.completeHistory ? "incomplete history" : !row.adapterParity ? "adapter parity" : null;
        if (row.excluded) continue;
        for (const name of Object.keys(all)) all[name].push(...await replay(item, developmentCandles, baseline, name));
        history.push({ ...item, candles });
      } catch (error) { errors.push({ ...item, error: error.message }); }
    }
    if (resume) {
      // Same symbols and the same cached chart bytes the development pass used.
      const saved = await readJson(join(out, "development.json"));
      for (const row of saved.coverage.filter((r) => !r.excluded)) {
        history.push({ symbol: row.symbol, assetType: row.assetType, sessionTimeZone: row.sessionTimeZone, candles: closedCandles(await fetchChart(row.symbol, join(out, "charts"))) });
      }
      const resumed = await openHoldout(await readJson(join(out, "selection.json")), true);
      console.log(JSON.stringify({ status: resumed.status, v8: resumed.v8VsV7.normal.candidate, v7: resumed.v8VsV7.normal.baseline }, null, 2));
      return { out, selected: null, holdout: resumed.status };
    }
    const slices = (trades) => bounds.development.flatMap(([start, end]) => windowTrades(trades, start, end));
    const baseline = slices(all.baseline);
    const excluded = coverage.filter((row) => row.excluded).map(({ symbol, assetType, excluded: reason }) => ({ symbol, assetType, reason }));
    const references = { v8VsV7: compare(baseline, slices(all.v7), bounds.start, bounds.holdoutStart, ASSET_CLASSES) };
    references.v8VsV7.cohorts = { v8: cohortReport(baseline).cohorts, v7: cohortReport(slices(all.v7)).cohorts };
    const development = {};
    for (const name of CANDIDATES) {
      const candidate = slices(all[name]);
      const result = compare(candidate, baseline, bounds.start, bounds.holdoutStart, ASSET_CLASSES);
      result.folds = bounds.development.map(([start, end]) => ({ start, end, baseline: aggregate(windowTrades(all.baseline, start, end)), candidate: aggregate(windowTrades(all[name], start, end)) }));
      result.gross = aggregate(candidate, { gross: true });
      result.cohorts = cohortReport(candidate).cohorts;
      const stable = result.folds.every((fold) => fold.candidate.trades && fold.candidate.expectancy >= fold.baseline.expectancy);
      if (!stable && result.status === "passed") result.status = "failed";
      development[name] = result;
    }
    const selected = selectCandidate(development);
    const selection = { candidate: selected, evaluates: ["baseline", "v7", ...(selected ? [selected] : [])], sourceHash: protocol.sourceHash, dataHash: digest(coverage), start: bounds.holdoutStart, end: bounds.end, chosenBeforeHoldout: true };
    await writeJson(join(out, "development.json"), { baseline: cohortReport(baseline), references, candidates: development, coverage, excluded, errors }, true);
    await writeJson(join(out, "selection.json"), selection, true);
    let holdout = { status: "unopened", reason: "Development-only run" };
    if (!values["development-only"]) holdout = await openHoldout(selection, false);
    const actualReport = journalAuditReport(journal, actual, ENGINE_VERSION);
    await writeJson(join(out, "journal-audit.json"), actualReport, true);
    await writeJson(join(out, "development-trades.json"), all, true);
    const candidateConfig = { productionEnabled: false, candidate: selected, stage: holdout.status === "passed" ? "forward-comparison-required" : "unproven", engineVersion: ENGINE_VERSION, protocolHash: digest(protocol) };
    await writeJson(join(out, "candidate.json"), candidateConfig, true);
    const summary = [
      "# Engine research report", "", `Baseline: ${ENGINE_VERSION}, runner (50% at TP1, open-ended stop ladder), signal episodes. Window: ${from} to ${to} (UTC).`,
      `Journal: ${journal.source}; ${actual.trades.length} valid completed trades, ${actual.rejected.length} rejected.`,
      `Universe: ${universe.length} symbols across all five classes; ${excluded.length} excluded, ${errors.length} data failures.`, "",
      "| Strategy | Status vs v8 | Net WR | Net R/trade | 2x cost R/trade |", "|---|---|---:|---:|---:|",
      `| baseline (v8) | reference | ${aggregate(baseline).winRate.toFixed(2)}% | ${aggregate(baseline).expectancy.toFixed(3)} | ${aggregate(baseline, { costMultiplier: 2 }).expectancy.toFixed(3)} |`,
      `| v7 | v8 vs v7: ${references.v8VsV7.status} | ${aggregate(slices(all.v7)).winRate.toFixed(2)}% | ${aggregate(slices(all.v7)).expectancy.toFixed(3)} | ${aggregate(slices(all.v7), { costMultiplier: 2 }).expectancy.toFixed(3)} |`,
      ...Object.entries(development).map(([name, result]) => `| ${name} | ${result.status} | ${result.normal.candidate.winRate.toFixed(2)}% | ${result.normal.candidate.expectancy.toFixed(3)} | ${result.stressed.candidate.expectancy.toFixed(3)} |`), "",
      `Selected: ${selected ?? "none"}. Holdout: ${holdout.status} (decision: ${holdout.decision ?? "n/a"}). Production stays unchanged.`, "",
      "Limits: current-universe survivorship; historical Yahoo revisions; OHLC cannot recover intrabar ordering; excursions are upper bounds; equal-risk basket DD is not account DD. Estimated costs exclude borrow, taxes and funding. Session windows approximate historical Yahoo payloads. Cron feed delay, schedule and reversals are not exactly reproduced by next-open execution. Missing original entry snapshots/flow remain unavailable. No forward result exists yet.",
      "", "See journal-audit.json for actual results by engine version, class, direction, regime, grade and exit reason; development.json for paired weekly bootstrap, folds, coverage and normal/double-cost comparisons.", "",
    ].join("\n");
    await writeFile(join(out, "report.md"), summary);
    console.log(summary);
    return { out, selected, holdout: holdout.status };

    /** One holdout pass for the pre-registered set; `resumed` re-runs an identical, already claimed selection. */
    async function openHoldout(selection, resumed) {
      const ledgerPath = resolve("research.local/holdouts.json");
      if (resumed) {
        const ledger = await readJson(ledgerPath);
        if (!ledger.some((run) => JSON.stringify(run) === JSON.stringify(selection))) throw new Error("No identical claimed holdout to resume");
      } else {
        await mkdir("research.local", { recursive: true });
        await claimHoldout(ledgerPath, selection);
      }
      const selected = selection.candidate;
      const held = Object.fromEntries(selection.evaluates.map((name) => [name, []]));
      for (const item of history) {
        const base = buildDecisionSeries(item.candles, optionsFor(item));
        for (const name of selection.evaluates) held[name].push(...windowTrades(await replay(item, item.candles, base, name), bounds.holdoutStart, bounds.end));
      }
      const v8VsV7 = compare(held.baseline, held.v7, bounds.holdoutStart, bounds.end, ASSET_CLASSES);
      const candidateVsV8 = selected ? compare(held[selected], held.baseline, bounds.holdoutStart, bounds.end, ASSET_CLASSES) : null;
      // Live parity: the v7 replay against the robot's own v7 journal on the same symbols.
      const symbols = new Set(history.map((item) => item.symbol));
      const live = actual.trades.filter((t) => t.engineVersion === "engine-v7" && symbols.has(t.symbol) && t.entryTimestamp >= V7_LIVE_FROM);
      const replayed = held.v7.filter((t) => t.entryTimestamp >= V7_LIVE_FROM && t.exitTimestamp <= bounds.end);
      const parity = Object.fromEntries(["all", ...ASSET_CLASSES].map((assetType) => {
        const pick = (rows) => assetType === "all" ? rows : rows.filter((t) => t.assetType === assetType);
        return [assetType, { journal: aggregate(pick(live), { gross: true }), replay: aggregate(pick(replayed), { gross: true }) }];
      }));
      const result = {
        status: candidateVsV8?.status ?? v8VsV7.status, decision: candidateVsV8?.status === "passed" ? selected : "see v8VsV7",
        resumed, v8VsV7, candidateVsV8, liveParityV7: parity,
        cohorts: Object.fromEntries(selection.evaluates.map((name) => [name, cohortReport(held[name]).cohorts])),
      };
      // Results first: a failing trade dump must never lose the one-time holdout again.
      await writeJson(join(out, "holdout.json"), result, true);
      await writeJson(join(out, "holdout-trades.json"), held, true);
      return result;
    }
  } finally { await server.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
