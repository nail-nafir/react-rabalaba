import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider } from "react-redux";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { createServer } from "vite";

process.env.TZ = "UTC";
process.on("unhandledRejection", () => {});

const resources = Object.fromEntries(
  ["id", "en"].map((language) => [
    language,
    {
      translation: JSON.parse(
        readFileSync(`src/assets/locales/${language}.json`, "utf8"),
      ),
    },
  ]),
);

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
  try {
    await server?.close();
  } catch {
    // Vite SSR teardown rejection is harmless here.
  }
});

test("buildCalculatorViewModel, canvas geometry, drag clamping, and compounding drawdown stress work cleanly", async () => {
  const {
    buildCalculatorViewModel,
    parseCalculatorNumber,
    computeSnappedTarget,
    computePriceLadderGeometry,
    computeDrawdownStreaks,
    computeCanvasDomain,
    priceToCanvasPct,
    canvasPctToPrice,
    computeRulerTicks,
    clampDraggedPrice,
    computeVernierDomain,
    priceToVernierPct,
    vernierPctToPrice,
    clampVernierPinPrice,
    computeExpectancyMetrics,
    polarToCartesian,
    describePolarArc,
    stopPctToDialDeg,
    dialDegToStopPct,
    rrToDialDeg,
    dialDegToRR,
    projectLevelsFromStopAndRR,
    buildContextCandles,
    formatCalculatorCurrency,
    formatCompactPrice,
    formatQuickCapitalChip,
    formatQuickCapitalShort,
  } = await load("/src/features/learn/model/calculator-model.ts");

  // Default USD long stock ($10,000, 1%, 100 / 95 / 115)
  const longVm = buildCalculatorViewModel({
    accountBalance: 10000,
    riskPercent: 1,
    entryPrice: 100,
    stopLossPrice: 95,
    targetPrice: 115,
  });
  assert.equal(longVm.isLong, true);
  assert.equal(longVm.isShort, false);
  assert.equal(longVm.canCalculate, true);
  assert.equal(longVm.maxRiskDollar, 100);
  assert.equal(longVm.positionUnits, 20);
  assert.equal(longVm.totalPositionValue, 2000);
  assert.equal(longVm.potentialRewardDollar, 300);
  assert.equal(longVm.riskRewardRatio, 3);
  assert.equal(longVm.breakevenWinrate, 25);
  assert.equal(longVm.capitalSizingRatio, 0.2);
  assert.equal(longVm.ladder.riskSharePct, 25);
  assert.equal(longVm.ladder.rewardSharePct, 75);
  assert.equal(longVm.riskLevel, "safe");
  assert.equal(longVm.drawdownStreaks.length, 3);

  // Compounding drawdown stress math (1% for 5 losses, 5% for 10 losses)
  const onePctStreaks = computeDrawdownStreaks(10000, 1.0);
  assert.equal(onePctStreaks[1].losses, 5);
  assert.ok(Math.abs(onePctStreaks[1].drawdownPct - 4.900995) < 0.01);
  assert.ok(Math.abs(onePctStreaks[1].recoveryPct - 5.1536) < 0.05);

  const fivePctStreaks = computeDrawdownStreaks(10000, 5.0);
  assert.equal(fivePctStreaks[2].losses, 10);
  assert.ok(Math.abs(fivePctStreaks[2].drawdownPct - 40.1263) < 0.05);
  assert.ok(Math.abs(fivePctStreaks[2].recoveryPct - 67.018) < 0.1);

  // Canvas domain & invertible percentage mapping
  const domain = computeCanvasDomain(100, 95, 115);
  assert.ok(domain.min < 95 && domain.max > 115);
  const topY = priceToCanvasPct(115, domain);
  const midY = priceToCanvasPct(100, domain);
  const botY = priceToCanvasPct(95, domain);
  assert.ok(topY < midY && midY < botY);
  assert.ok(Math.abs(canvasPctToPrice(midY, domain) - 100) < 0.01);
  assert.ok(Math.abs(canvasPctToPrice(topY, domain) - 115) < 0.01);

  // Ruler ticks (long vs short)
  const longTicks = computeRulerTicks(100, 5, true, domain);
  assert.deepEqual(
    longTicks.map((t) => t.label),
    ["-1R", "0R", "+1R", "+2R", "+3R", "+4R"],
  );
  const shortDomain = computeCanvasDomain(100, 105, 85);
  const shortTicks = computeRulerTicks(100, 5, false, shortDomain);
  assert.ok(shortTicks.some((t) => t.label === "+3R" && t.price === 85));
  assert.ok(shortTicks.some((t) => t.label === "-1R" && t.price === 105));

  // Drag clamping keeps TP on profit side and SL on risk side
  assert.ok(clampDraggedPrice("tp", 80, 100, "long", "USD") > 100);
  assert.ok(clampDraggedPrice("sl", 120, 100, "long", "USD") < 100);
  assert.ok(clampDraggedPrice("tp", 120, 100, "short", "USD") < 100);
  assert.ok(clampDraggedPrice("sl", 80, 100, "short", "USD") > 100);

  // Short setup (100 / 105 / 85)
  const shortVm = buildCalculatorViewModel({
    accountBalance: 10000,
    riskPercent: 2.5,
    entryPrice: 100,
    stopLossPrice: 105,
    targetPrice: 85,
  });
  assert.equal(shortVm.isShort, true);
  assert.equal(shortVm.canCalculate, true);
  assert.equal(shortVm.positionUnits, 50);
  assert.equal(shortVm.riskLevel, "moderate");

  // Invalid setups
  const invalidSl = buildCalculatorViewModel({
    accountBalance: 10000,
    riskPercent: 1,
    entryPrice: 100,
    stopLossPrice: 105,
    targetPrice: 115,
  });
  assert.equal(invalidSl.canCalculate, false);
  assert.equal(invalidSl.positionUnits, 0);
  assert.equal(invalidSl.totalPositionValue, 0);

  const zeroCap = buildCalculatorViewModel({
    accountBalance: 0,
    riskPercent: 1,
    entryPrice: 100,
    stopLossPrice: 95,
    targetPrice: 115,
  });
  assert.equal(zeroCap.hasValidCapital, false);
  assert.equal(zeroCap.canCalculate, false);
  assert.equal(zeroCap.positionUnits, 0);

  // Number parsing & formatting
  assert.equal(parseCalculatorNumber("100.5"), 100.5);
  assert.equal(parseCalculatorNumber("100,5"), 100.5);
  assert.equal(parseCalculatorNumber("10,000.25"), 10000.25);
  assert.equal(parseCalculatorNumber(""), 0);
  assert.equal(parseCalculatorNumber("-5"), 0);
  assert.equal(parseCalculatorNumber("abc"), 0);

  assert.equal(computeSnappedTarget(100, 95, 2, "USD"), 110);
  assert.equal(computeSnappedTarget(100, 105, 3, "USD"), 85);
  assert.equal(computeSnappedTarget(100, 100, 2, "USD"), null);

  assert.deepEqual(computePriceLadderGeometry(0), {
    riskSharePct: 50,
    rewardSharePct: 50,
  });
  assert.equal(computePriceLadderGeometry(20).riskSharePct, 12);
  assert.equal(formatCalculatorCurrency(10000, "USD", 0), "$10,000");
  assert.equal(formatCalculatorCurrency(100000000, "IDR", 0), "Rp 100.000.000");
  assert.equal(formatCompactPrice(115, "USD"), "$115");
  assert.equal(formatQuickCapitalChip(5000, "USD"), "$5k");
  assert.equal(formatQuickCapitalChip(50000000, "IDR"), "Rp 50jt");
  assert.equal(formatQuickCapitalShort(5000, "USD"), "5k");
  assert.equal(formatQuickCapitalShort(50000000, "IDR"), "50jt");

  // Horizontal Vernier domain & invertible ascending percentage mapping
  const vDomain = computeVernierDomain(100, 95, 115, "USD");
  assert.ok(vDomain.min < 95 && vDomain.max > 115);
  const slXPct = priceToVernierPct(95, vDomain);
  const entryXPct = priceToVernierPct(100, vDomain);
  const tpXPct = priceToVernierPct(115, vDomain);
  assert.ok(slXPct < entryXPct && entryXPct < tpXPct);
  assert.ok(Math.abs(vernierPctToPrice(slXPct, vDomain) - 95) < 0.01);
  assert.ok(Math.abs(vernierPctToPrice(entryXPct, vDomain) - 100) < 0.01);
  assert.ok(Math.abs(vernierPctToPrice(tpXPct, vDomain) - 115) < 0.01);

  // clampVernierPinPrice keeps Entry bounded between SL and TP in both directions
  const clampedLongEntryLow = clampVernierPinPrice(
    "entry",
    80,
    100,
    95,
    115,
    "long",
    "USD",
  );
  assert.ok(clampedLongEntryLow > 95 && clampedLongEntryLow < 115);
  const clampedLongEntryHigh = clampVernierPinPrice(
    "entry",
    130,
    100,
    95,
    115,
    "long",
    "USD",
  );
  assert.ok(clampedLongEntryHigh > 95 && clampedLongEntryHigh < 115);

  const clampedShortEntry = clampVernierPinPrice(
    "entry",
    70,
    100,
    105,
    85,
    "short",
    "USD",
  );
  assert.ok(clampedShortEntry > 85 && clampedShortEntry < 105);
  assert.ok(
    clampVernierPinPrice("sl", 120, 100, 95, 115, "long", "USD") < 100,
  );
  assert.ok(
    clampVernierPinPrice("tp", 80, 100, 95, 115, "long", "USD") > 100,
  );

  // Expectancy simulation math (positive, neutral/breakeven, negative, invalid)
  const expPos = computeExpectancyMetrics({
    winRatePct: 45,
    riskRewardRatio: 3,
    maxRiskDollar: 100,
    canCalculate: true,
  });
  assert.ok(Math.abs(expPos.expectancyR - 0.8) < 0.001);
  assert.ok(Math.abs(expPos.expectancyPerTrade - 80) < 0.01);
  assert.ok(Math.abs(expPos.projection100Trades - 8000) < 0.1);
  assert.equal(expPos.edgeTone, "positive");

  const expNeutral = computeExpectancyMetrics({
    winRatePct: 25,
    riskRewardRatio: 3,
    maxRiskDollar: 100,
    canCalculate: true,
  });
  assert.ok(Math.abs(expNeutral.expectancyR) < 0.001);
  assert.equal(expNeutral.edgeTone, "neutral");

  const expNeg = computeExpectancyMetrics({
    winRatePct: 20,
    riskRewardRatio: 2,
    maxRiskDollar: 100,
    canCalculate: true,
  });
  assert.ok(Math.abs(expNeg.expectancyR + 0.4) < 0.001);
  assert.equal(expNeg.edgeTone, "negative");

  const expInvalid = computeExpectancyMetrics({
    winRatePct: 50,
    riskRewardRatio: 3,
    maxRiskDollar: 100,
    canCalculate: false,
  });
  assert.equal(expInvalid.expectancyR, 0);
  assert.equal(expInvalid.projection100Trades, 0);
  assert.equal(expInvalid.edgeTone, "neutral");

  // Polar chronograph dial geometry & invertible degree mapping
  const topPt = polarToCartesian(160, 140, 100, 0);
  assert.ok(Math.abs(topPt.x - 160) < 0.01 && Math.abs(topPt.y - 40) < 0.01);
  const rightPt = polarToCartesian(160, 140, 100, 90);
  assert.ok(Math.abs(rightPt.x - 260) < 0.01 && Math.abs(rightPt.y - 140) < 0.01);
  const arcCmd = describePolarArc(160, 140, 102, 0, 90);
  assert.match(arcCmd, /^M .* A 102 102 0 0 1 /);

  const degSl5 = stopPctToDialDeg(5);
  assert.ok(Math.abs(dialDegToStopPct(degSl5) - 5) <= 0.1);
  assert.equal(dialDegToStopPct(stopPctToDialDeg(0.5)), 0.5);
  assert.equal(dialDegToStopPct(stopPctToDialDeg(10)), 10);

  const degRr3 = rrToDialDeg(3);
  assert.ok(Math.abs(dialDegToRR(degRr3) - 3) <= 0.05);
  assert.equal(dialDegToRR(rrToDialDeg(1)), 1);
  assert.equal(dialDegToRR(rrToDialDeg(6)), 6);

  // Projecting levels from SL % and R:R in both directions and currencies
  const projLongUsd = projectLevelsFromStopAndRR({
    entryPrice: 100,
    slPct: 5,
    targetRR: 3,
    direction: "long",
    currency: "USD",
  });
  assert.equal(projLongUsd.stopLossPrice, 95);
  assert.equal(projLongUsd.targetPrice, 115);

  const projShortUsd = projectLevelsFromStopAndRR({
    entryPrice: 100,
    slPct: 5,
    targetRR: 3,
    direction: "short",
    currency: "USD",
  });
  assert.equal(projShortUsd.stopLossPrice, 105);
  assert.equal(projShortUsd.targetPrice, 85);

  const projLongIdr = projectLevelsFromStopAndRR({
    entryPrice: 2500,
    slPct: 4,
    targetRR: 3,
    direction: "long",
    currency: "IDR",
  });
  assert.equal(projLongIdr.stopLossPrice, 2400);
  assert.equal(projLongIdr.targetPrice, 2800);

  // Contextual 104-bar multi-regime fractal OHLC candle generation
  for (const presetCategory of ["stock", "crypto", "gold"]) {
    for (const isLong of [true, false]) {
      const candles = buildContextCandles({
        entryPrice: 100,
        stopDistance: 5,
        targetDistance: 15,
        isLong,
        presetCategory,
      });
      assert.equal(candles.length, 104);
      assert.equal(candles[candles.length - 1].close, 100);
      assert.ok(candles.some((c) => c.close > 100), "must swing above entry");
      assert.ok(candles.some((c) => c.close < 100), "must swing below entry");

      let bull = 0;
      let bear = 0;
      let curStreak = 0;
      let maxStreak = 0;
      let lastBull = null;

      for (const c of candles) {
        if (c.isBullish) bull += 1;
        else bear += 1;
        curStreak = c.isBullish === lastBull ? curStreak + 1 : 1;
        lastBull = c.isBullish;
        if (curStreak > maxStreak) maxStreak = curStreak;
        assert.ok(c.low > 0);
        assert.ok(c.low <= Math.min(c.open, c.close));
        assert.ok(c.high >= Math.max(c.open, c.close));
        assert.equal(c.isBullish, c.close >= c.open);
      }

      assert.ok(bull >= 38 && bear >= 38, `${presetCategory}/${isLong}: balanced bull/bear`);
      assert.ok(maxStreak <= 6, `${presetCategory}/${isLong}: no monotonous long ramp`);
    }
  }
});

test("IDR capital and price grouping leave position sizing unchanged", async () => {
  const { buildCalculatorViewModel, parseCalculatorNumber } = await load(
    "/src/features/learn/model/calculator-model.ts",
  );
  const calculate = (capital, entry, stop, target) =>
    buildCalculatorViewModel({
      accountBalance: parseCalculatorNumber(capital, "IDR"),
      riskPercent: 1,
      entryPrice: parseCalculatorNumber(entry, "IDR"),
      stopLossPrice: parseCalculatorNumber(stop, "IDR"),
      targetPrice: parseCalculatorNumber(target, "IDR"),
    });

  const plain = calculate("100000", "2500", "2400", "2800");
  const grouped = calculate("100.000", "2.500", "2.400", "2.800");
  assert.equal(grouped.canCalculate, true);
  assert.equal(grouped.maxRiskDollar, 1000);
  assert.equal(grouped.totalPositionValue, 25000);
  assert.deepEqual(grouped, plain);

  assert.equal(parseCalculatorNumber("1.000.000", "IDR"), 1000000);
  assert.equal(parseCalculatorNumber("1.234,56", "IDR"), 1234.56);
  assert.equal(parseCalculatorNumber("100,5", "IDR"), 100.5);
  for (const invalid of ["", "-5", "12.34", "1.00.000", "1,000.25", "1 00"]) {
    assert.equal(parseCalculatorNumber(invalid, "IDR"), 0, invalid);
  }
  assert.equal(parseCalculatorNumber("100.000", "USD"), 100);
  assert.equal(parseCalculatorNumber("10,000.25", "USD"), 10000.25);
});

test("RiskCalculator renders PriceActionChart, Order Ticket, and Drawdown Stress in ID and EN", async () => {
  const { RiskCalculator } = await load(
    "/src/features/learn/components/risk-calculator.tsx",
  );
  const { store } = await load("/src/store/index.ts");

  const instance = createInstance();
  await instance.init({ resources, lng: "id", fallbackLng: false });

  const renderCalculator = () => {
    const previousWindow = globalThis.window;
    globalThis.window = {
      matchMedia: () => ({
        matches: false,
        media: "",
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }),
    };
    try {
      return renderToStaticMarkup(
        React.createElement(
          Provider,
          { store },
          React.createElement(
            I18nextProvider,
            { i18n: instance },
            React.createElement(RiskCalculator),
          ),
        ),
      );
    } finally {
      if (previousWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = previousWindow;
      }
    }
  };

  for (const language of ["id", "en"]) {
    await instance.changeLanguage(language);
    const html = renderCalculator();

    // 3-card Terminal Triad layout, 104-bar pure fractal chart & centered handles
    assert.ok(
      html.includes("RABALABA"),
      `${language}: Terminal Journal watermark`,
    );
    assert.ok(
      html.includes("xl:grid-cols-[320px_minmax(0,1fr)_320px]"),
      `${language}: 3 independent cards grid`,
    );
    assert.ok(
      html.includes('id="btn-calculator-reset"'),
      `${language}: reset button in left config card`,
    );
    assert.ok(
      html.includes(instance.t("calculator.triptych_position_value_short")),
      `${language}: position value row`,
    );
    assert.ok(
      html.includes(instance.t("calculator.triptych_remaining_recover")),
      `${language}: full-width drawdown recovery header`,
    );
    assert.ok(
      html.includes('id="chart-handle-tp"') && html.includes("left-1/2"),
      `${language}: centered TP chart handle`,
    );
    assert.ok(
      html.includes('id="chart-handle-sl"'),
      `${language}: SL chart handle`,
    );
    const chartSvg = html.match(/<svg[^>]*role="img"[^>]*>[\s\S]*?<\/svg>/)?.[0] ?? "";
    assert.ok(chartSvg, `${language}: chart SVG rendered`);
    assert.equal(
      (chartSvg.match(/<rect\b/g) || []).length,
      104,
      `${language}: 104 pure fractal candlestick rects (no volume bars)`,
    );
    assert.doesNotMatch(chartSvg, /<polyline|<path\b|opacity-20/);
    assert.doesNotMatch(html, /EMA 12\/25|\bpr-28\b/);
    assert.ok(html.includes('aria-live="polite"'), `${language}: live announcer`);

    // Live hero sizing & inline telemetry metrics without modal dialog
    assert.ok(html.includes(">20<"), `${language}: live units 20`);
    assert.ok(html.includes("$2,000"), `${language}: live total position value`);
    assert.ok(html.includes("-$100"), `${language}: live max risk`);
    assert.ok(html.includes("+$300"), `${language}: live potential reward`);
    assert.ok(html.includes("1 : 3.00"), `${language}: live R:R`);
    assert.ok(html.includes("25.0%"), `${language}: live breakeven winrate`);

    // Compact consecutive loss drawdown streaks (3x, 5x, 10x)
    assert.ok(html.includes("3x"), `${language}: 3x loss streak`);
    assert.ok(html.includes("5x"), `${language}: 5x loss streak`);
    assert.ok(html.includes("10x"), `${language}: 10x loss streak`);

    // Always-editable inputs and accessible slider
    assert.ok(html.includes('id="account-capital"'), `${language}: capital input`);
    assert.ok(html.includes('id="risk-percent"'), `${language}: risk slider`);
    assert.ok(
      html.includes('aria-valuetext="1.0% ($100)"'),
      `${language}: slider valuetext`,
    );
    assert.ok(html.includes('id="entry-price"'), `${language}: entry input`);
    assert.ok(html.includes('id="stop-loss-price"'), `${language}: sl input`);
    assert.ok(html.includes('id="target-price"'), `${language}: tp input`);

    // Quick scenarios + copy action
    assert.ok(
      html.includes(instance.t("calculator.scenario_short.stock")),
      `${language}: stock scenario chip`,
    );
    assert.ok(
      html.includes(instance.t("calculator.copy_plan")),
      `${language}: copy plan button`,
    );
    assert.doesNotMatch(html, /NaN|undefined|{{|calculator\.|dialog\./);
  }
});

test("RiskCalculator, PriceActionChart, and CalculatorPage enforce full-width margin, drag, form, CSS token, and antislop invariants", () => {
  const componentSource = readFileSync(
    "src/features/learn/components/risk-calculator.tsx",
    "utf8",
  );
  const chartSource = readFileSync(
    "src/features/learn/components/price-action-chart.tsx",
    "utf8",
  );
  const modelSource = readFileSync(
    "src/features/learn/model/calculator-model.ts",
    "utf8",
  );
  const pageSource = readFileSync("src/pages/calculator.tsx", "utf8");

  // Enforces canonical full-width container and Terminal-aligned spacing
  assert.match(pageSource, /max-w-7xl/);
  assert.match(pageSource, /px-6/);
  assert.match(pageSource, /py-10/);
  assert.match(pageSource, /gap-8/);
  assert.match(pageSource, /text-3xl/);
  assert.match(pageSource, /mt-1/);
  assert.doesNotMatch(pageSource, /py-5\s+sm:py-6|\bgap-5\b|\bmt-0\.5\b|\btext-2xl\b/);
  assert.ok(
    componentSource.includes('header ? "flex flex-col gap-8" : "flex flex-col gap-4"'),
    "RiskCalculator header mode must match Terminal gap-8 rhythm",
  );
  assert.match(componentSource, /sm:items-start justify-between gap-4/);

  const sources = [componentSource, chartSource, modelSource, pageSource];

  // No modal dialog indirection, generic Sparkles icon, em dashes, or undefined CSS vars
  for (const src of sources) {
    assert.doesNotMatch(src, /<Dialog\b|<DialogTrigger\b/);
    assert.doesNotMatch(src, /\bSparkles\b/);
    assert.doesNotMatch(src, /—/);
    assert.doesNotMatch(src, /var\(--(?:success|error|warning)\)/);
    assert.doesNotMatch(src, /type="number"/);
  }

  // Uses inputMode="decimal" for numeric text inputs
  assert.match(componentSource, /inputMode="decimal"/);

  // Drag accessibility & Safari user-select invariants
  assert.match(chartSource, /setPointerCapture/);
  assert.match(chartSource, /touch-none/);
  assert.match(chartSource, /-webkit-user-select:none.*select-none/);
  assert.match(chartSource, /ArrowUp/);
  assert.match(chartSource, /ArrowDown/);

  // No fixed height on COMPACT_BADGE_CLASS
  for (const src of [componentSource, chartSource]) {
    const badgeConst = src.match(
      /const COMPACT_BADGE_CLASS\s*=\s*[\s\S]*?;/,
    )?.[0];
    assert.ok(badgeConst, "COMPACT_BADGE_CLASS must exist");
    assert.doesNotMatch(badgeConst, /\bh-\d/);
  }

  // Existing RabaLaba component & design-token consistency invariants
  for (const src of [componentSource, chartSource]) {
    assert.match(src, /ring-0 border border-border/);
    assert.match(src, /import \{ FilterGroup \} from "@\/components\/shared\/filter-group"/);
  }
  assert.doesNotMatch(componentSource, /grid h-9 grid-cols-3/);
  assert.match(
    componentSource,
    /import \{ Input \} from "@\/components\/ui\/input"/,
  );
  assert.match(chartSource, /bg-muted\/50 py-0/);
  assert.match(chartSource, /overflow-hidden bg-card/);
  assert.doesNotMatch(chartSource, /border-border\/70 bg-background/);

  // Circular chart legend markers + Terminal icon refresh & primary CTA parity
  assert.match(chartSource, /size-1\.5 shrink-0 rounded-full bg-emerald-400/);
  assert.match(chartSource, /size-1\.5 shrink-0 rounded-full bg-rose-400/);
  assert.doesNotMatch(chartSource, /h-3 w-2\.5 rounded-xs/);
  const resetStart = componentSource.indexOf('id="btn-calculator-reset"');
  assert.notEqual(resetStart, -1, "reset button must exist");
  const resetBlock = componentSource.slice(
    resetStart,
    componentSource.indexOf("</Button>", resetStart),
  );
  assert.match(resetBlock, /variant="link"/);
  assert.match(resetBlock, /size="icon"/);
  assert.match(resetBlock, /title=\{t\("calculator\.reset"\)\}/);
  assert.match(resetBlock, /aria-label=\{t\("calculator\.reset"\)\}/);
  assert.match(
    resetBlock,
    /h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer/,
  );
  assert.match(resetBlock, /<RefreshCw aria-hidden="true" className="h-4 w-4" \/>/);
  assert.doesNotMatch(resetBlock, /<span>\{t\("calculator\.reset"\)\}<\/span>/);
  assert.equal(
    (
      componentSource.match(
        /font-bold transition-all text-xs cursor-pointer items-center gap-1\.5 tracking-tight/g,
      ) || []
    ).length,
    1,
  );
  assert.match(componentSource, /className="h-3\.5 w-3\.5"/);
  assert.equal(resources.id.translation.calculator.copy_plan, "Salin Rencana");
});
