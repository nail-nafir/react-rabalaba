import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createInstance } from "i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

const root = process.cwd();
let server;

async function loadModule(path) {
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

test("removed capital flow and simulation files are deleted and landing renders 4 consolidated sections", () => {
  for (const deletedFile of [
    "src/features/landing/components/capital-flow-section.tsx",
    "src/features/landing/components/trading-simulation-section.tsx",
    "src/features/landing/components/terminal-candlestick-stage.tsx",
    "src/features/landing/model/simulation-candles.ts",
    "src/features/landing/model/simulation-playback.ts",
    "src/features/landing/components/scrolltide-shader-backdrop.tsx",
  ]) {
    assert.equal(
      existsSync(join(root, deletedFile)),
      false,
      `${deletedFile} must be removed`,
    );
  }

  const landing = readFileSync(join(root, "src/pages/landing.tsx"), "utf8");
  assert.match(landing, /bg-size-\[40px_40px\]/);
  assert.match(landing, /<HeroSection/);
  assert.match(landing, /<FeaturesShowcaseSection \/>/);
  assert.match(landing, /<TestimonialSection \/>/);
  assert.match(landing, /<FaqChatSection \/>/);
  assert.doesNotMatch(
    landing,
    /CapitalFlowSection|TradingSimulationSection|DISCORD_INVITE_URL|landing\.discord\.join_cta/,
    "Landing page must omit removed sections and keep Discord CTA in FAQ",
  );
});

test("Feature Showcase renders Opsi A Cinema Stage and 4 non-navigating pill buttons cleanly in ID and EN locales", async () => {
  const { CORE_FEATURE_CARDS } = await loadModule(
    "/src/features/landing/constants/landing-data.ts",
  );
  const { FeaturesShowcaseSection } = await loadModule(
    "/src/features/landing/components/features-showcase-section.tsx",
  );

  assert.equal(CORE_FEATURE_CARDS.length, 4);
  assert.deepEqual(
    CORE_FEATURE_CARDS.map((item) => item.id),
    ["terminal_suite", "capital_flow", "calendar", "learn_sensei"],
  );

  for (const lng of ["id", "en"]) {
    const translation = JSON.parse(
      readFileSync(join(root, `src/assets/locales/${lng}.json`), "utf8"),
    );
    const i18n = createInstance();
    await i18n.init({ lng, resources: { [lng]: { translation } } });

    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(
          I18nextProvider,
          { i18n },
          createElement(FeaturesShowcaseSection),
        ),
      ),
    );

    assert.doesNotMatch(html, /role="tablist"/, "must not use a tabbed layout");
    assert.doesNotMatch(
      html,
      /<a\b[^>]*href=/,
      "Feature dock buttons must not navigate to another page",
    );
    assert.match(html, /<button[^>]*type="button"/);
    assert.match(html, /aria-pressed=/);
    assert.match(html, /data-feature-stepper/);
    assert.match(html, /aria-current="step"/);
    assert.doesNotMatch(
      html,
      /\b0[1-4]\b/,
      "Feature cards must not render 01-04 numbering",
    );
    for (const item of CORE_FEATURE_CARDS) {
      const copy = translation.landing.features.items[item.id];
      const expectedTitle = copy.title.replaceAll("&", "&amp;");
      const expectedDesc = copy.desc.replaceAll("&", "&amp;");
      assert.ok(
        html.includes(expectedTitle),
        `${lng} must render title ${copy.title}`,
      );
      assert.ok(
        html.includes(expectedDesc),
        `${lng} must render description ${copy.desc} simultaneously in the 4-card Bento deck`,
      );
      assert.ok(
        html.includes(`data-feature-3d="${item.id}"`),
        `${lng} must mount Bento card switcher for ${item.id}`,
      );
    }
  }
});

test("all 4 landing sections keep full-screen alignment, consistent header spacing, and FAQ/Testimonial contracts", () => {
  const faqSrc = readFileSync(
    join(root, "src/features/landing/components/faq-chat-section.tsx"),
    "utf8",
  );
  assert.match(faqSrc, /DISCORD_INVITE_URL/);
  assert.match(faqSrc, /landing\.discord\.join_cta/);
  assert.match(faqSrc, /LANDING_PRIMARY_CTA_CLASS/);
  assert.match(faqSrc, /buttonVariants\(\{\s*size:\s*"lg"\s*\}\)/);
  assert.match(faqSrc, /landing\.faq\.chips/);
  assert.match(faqSrc, /landing\.faq\.tray_placeholder/);
  assert.match(faqSrc, /landing\.faq\.instant_send_label/);
  assert.match(faqSrc, /data-faq-composer-tray/);
  assert.match(faqSrc, /usePrefersReducedMotion/);
  assert.match(faqSrc, /role="log"/);
  assert.match(faqSrc, /overflow-y-auto/);
  assert.match(faqSrc, /TERMINAL_RESET_BUTTON_CLASS/);
  assert.match(faqSrc, /<Separator\s+orientation="vertical"/);
  assert.ok(
    faqSrc.indexOf("href={DISCORD_INVITE_URL}") <
      faqSrc.indexOf("onClick={handleResetChat}"),
    "FAQ Reset button must sit at the far-right corner after Discord CTA and Separator",
  );
  assert.doesNotMatch(
    faqSrc,
    /\bMessageSquare\b/,
    "FAQ Console header title must render without a decorative icon",
  );
  assert.doesNotMatch(
    faqSrc,
    /chatHistory\.slice\(-2\)/,
    "FAQ chat console must retain full scrollable conversation history without slicing to 2 turns",
  );
  assert.doesNotMatch(
    faqSrc,
    /disabled=\{/,
    "FAQ Reset button must stay always clickable",
  );

  const hero = readFileSync(
    join(root, "src/features/landing/components/hero-section.tsx"),
    "utf8",
  );
  assert.match(hero, /min-h-dvh/);
  assert.match(hero, /<MarketTicker showTitle \/>/);
  assert.match(hero, /pb-20/);
  assert.doesNotMatch(hero, /min-h-\[105vh\]/);

  for (const file of [
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/testimonials/components/testimonial-section.tsx",
    "src/features/landing/components/faq-chat-section.tsx",
  ]) {
    const src = readFileSync(join(root, file), "utf8");
    assert.match(
      src,
      /lg:min-h-\[calc\(100dvh-4rem\)\]/,
      `${file} must fit 1 full viewport screen on desktop`,
    );
    assert.match(
      src,
      /lg:justify-start lg:pt-16 lg:pb-16/,
      `${file} must share exact identical top header spacing across all content sections`,
    );
    assert.match(src, /text-primary/, `${file} must use 2-color heading`);
    assert.doesNotMatch(
      src,
      /ScrolltideShaderBackdrop/,
      `${file} must not mount shader backdrop`,
    );
    assert.doesNotMatch(
      src,
      /inset-x-0 top-0 h-0\.5/,
      `${file} must not render purple top accent bars on cards`,
    );
  }

  const testimonialSrc = readFileSync(
    join(root, "src/features/testimonials/components/testimonial-section.tsx"),
    "utf8",
  );
  assert.doesNotMatch(
    testimonialSrc,
    /testimonials\.badge/,
    "testimonial-section must not render a title badge (badge belongs only to Hero Section 1)",
  );
  assert.doesNotMatch(
    testimonialSrc,
    /go_to_slide/,
    "testimonial-section must use left/right arrow controls without dot pagination indicators",
  );
  assert.match(testimonialSrc, /prev_slide/);
  assert.match(testimonialSrc, /next_slide/);
  assert.match(testimonialSrc, /PALETTE\.positive\.textStrong/);
  assert.match(
    testimonialSrc,
    /h-3\.5 w-px shrink-0 bg-border/,
    "testimonial-section Option B1 must use exact height-aligned hairline dividers inside the inline trust strip",
  );
  assert.doesNotMatch(
    testimonialSrc,
    /autoplayPaused|PAUSE_RESUME_BUTTON_CLASS/,
    "testimonial-section must omit removed Pause/Resume controls",
  );
  assert.match(
    testimonialSrc,
    /CardHeader className="grid grid-cols-\[auto_1fr\] gap-3"/,
    "testimonial-section review card must match exact existing HEAD header layout",
  );
  assert.match(
    testimonialSrc,
    /<Avatar size="lg">/,
    "testimonial-section review card must restore exact existing HEAD large avatar",
  );
  assert.match(
    testimonialSrc,
    /<CardFooter className="mt-auto border-t border-border\/40">/,
    "testimonial-section review card must place 5-star row in CardFooter matching existing HEAD",
  );
  assert.match(
    testimonialSrc,
    /data-orbit-stage/,
    "testimonial-section must render Option 1 360-degree Orbital Ring stage",
  );
  assert.match(
    testimonialSrc,
    /data-orbit-ring/,
    "testimonial-section must render the visible elliptical 360-degree orbit track",
  );
  assert.match(
    testimonialSrc,
    /getShortestAngleDelta/,
    "testimonial-section 360-degree Orbital Ring must rotate along the shortest angular path",
  );
  assert.match(
    testimonialSrc,
    /useInViewPause/,
    "testimonial-section 360-degree Orbital Ring autoplay must pause when off-screen",
  );
});

test("all 3 landing header anchor IDs exist in landing section components", async () => {
  const { LANDING_SECTION_ANCHORS } = await loadModule(
    "/src/features/landing/constants/landing-data.ts",
  );
  assert.equal(LANDING_SECTION_ANCHORS.length, 3);
  assert.deepEqual(
    LANDING_SECTION_ANCHORS.map((a) => a.id),
    ["features", "testimonials", "faq"],
  );

  const sources = [
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/testimonials/components/testimonial-section.tsx",
    "src/features/testimonials/constants.ts",
    "src/features/landing/components/faq-chat-section.tsx",
  ]
    .map((p) => readFileSync(join(root, p), "utf8"))
    .join("\n");

  for (const anchor of LANDING_SECTION_ANCHORS) {
    assert.ok(
      sources.includes(`id="${anchor.id}"`) ||
        sources.includes(`"${anchor.id}"`),
      `Missing section target for anchor #${anchor.id}`,
    );
  }
});

test("public landing and faq locale copy has no em dashes and leaks no proprietary engine internals", () => {
  const forbiddenSecrets =
    /\b(?:SMA20|EMA20|EMA50|EMA200|ADX|ATR|OBV|MACD|Engine V8|scale-out|Trail 2 Rung)\b|0\.02%|0\.20%|25%/i;

  for (const lang of ["id", "en"]) {
    const json = JSON.parse(
      readFileSync(join(root, `src/assets/locales/${lang}.json`), "utf8"),
    );
    assert.equal("flow" in json.landing, false, `${lang}.json must remove landing.flow`);
    assert.equal("sim" in json.landing, false, `${lang}.json must remove landing.sim`);

    const forbiddenConnectors =
      /\b(?:dan|serta|atau|sambil|dengan|hingga|sampai|untuk|buat|agar|biar|supaya|karena|sebab|saat|ketika|sebelum|sesudah|lalu|kemudian|lewat|melalui|yang|tetapi|tapi|namun|maupun|bersama|and|or|with|plus|into|through|before|after|while|as|for|until|to|by|from|that|which|but|yet|so)\b/i;
    for (const [id, item] of Object.entries(json.landing.features.items)) {
      const actLabels = Array.isArray(item.acts) ? item.acts : [];
      assert.equal(actLabels.length, 4, `${lang}.json ${id} must define 4 act labels`);
      assert.match(item.title, /^[A-Za-z0-9 ]+\?$/);
      const amounts = item.desc.match(/(?:Rp|\$)\d+/g) ?? [];
      if (id === "learn_sensei") {
        assert.deepEqual(amounts, lang === "id" ? ["Rp10000", "Rp5000"] : ["$10", "$5"]);
      } else {
        assert.deepEqual(amounts, []);
      }
      assert.match(item.desc.replace(/(?:Rp|\$)\d+/g, ""), /^[A-Za-z0-9 ?!]+$/);
      for (const field of actLabels) {
        assert.match(
          field,
          /^[A-Za-z0-9 ]+$/,
          `${lang}.json ${id} copy must contain only letters, digits, and spaces (no symbols)`,
        );
        assert.doesNotMatch(
          field,
          forbiddenConnectors,
          `${lang}.json ${id} copy must not contain conjunctions or connectors`,
        );
      }
    }

    const serialized = JSON.stringify({
      landing: json.landing,
      faq: json.faq,
      features: json.features,
      testimonials: {
        title_prefix: json.testimonials.title_prefix,
        title_highlight: json.testimonials.title_highlight,
        subtitle: json.testimonials.subtitle,
      },
    });
    assert.doesNotMatch(
      serialized,
      /\u2014/,
      `${lang}.json landing/faq must not contain em dashes`,
    );
    assert.doesNotMatch(
      serialized,
      forbiddenSecrets,
      `${lang}.json landing/faq must not expose internal engine formulas`,
    );
    if (lang === "id") {
      assert.doesNotMatch(
        serialized,
        /\bga\b/i,
        "id.json landing/faq must standardize casual negation to 'gak' (never 'ga')",
      );
      assert.doesNotMatch(
        serialized,
        /\bliat\b/i,
        "id.json landing/faq must standardize to 'lihat' (never 'liat')",
      );
    }
  }
});

test("landing animations respect reduced motion, visibilitychange, setAnimationLoop, and Terminal buttons", () => {
  const idJson = JSON.parse(
    readFileSync(join(root, "src/assets/locales/id.json"), "utf8"),
  );
  const enJson = JSON.parse(
    readFileSync(join(root, "src/assets/locales/en.json"), "utf8"),
  );
  assert.equal("controls" in idJson.landing, false);
  assert.equal("controls" in enJson.landing, false);

  const landingDataSrc = readFileSync(
    join(root, "src/features/landing/constants/landing-data.ts"),
    "utf8",
  );
  assert.match(
    landingDataSrc,
    /export const LANDING_PRIMARY_CTA_CLASS =\s*"font-bold transition-all text-xs cursor-pointer items-center gap-1\.5 tracking-tight"/,
    "LANDING_PRIMARY_CTA_CLASS must match Hero and Testimonials primary CTA buttons character-for-character",
  );
  assert.doesNotMatch(
    landingDataSrc,
    /PAUSE_RESUME_BUTTON_CLASS/,
    "PAUSE_RESUME_BUTTON_CLASS must be removed along with Pause/Resume controls",
  );
  assert.match(
    landingDataSrc,
    /h-7 w-7 text-muted-foreground.*hover:text-primary hover:bg-muted/,
    "TERMINAL_RESET_BUTTON_CLASS must match exact Terminal refresh/reset icon button",
  );
  assert.match(
    landingDataSrc,
    /TERMINAL_NAV_ICON_BUTTON_CLASS/,
    "TERMINAL_NAV_ICON_BUTTON_CLASS must match Terminal DataTablePagination outline icon button",
  );

  const headerSrc = readFileSync(
    join(root, "src/components/layout/header.tsx"),
    "utf8",
  );
  assert.match(
    headerSrc,
    /variant: isActive \? "default" : "ghost",\s*size: "xs"/,
    "landing header nav must match Terminal header active/inactive tab styling",
  );
  assert.match(
    headerSrc,
    /usePrefersReducedMotion/,
    "landing header smooth scroll must respect prefers-reduced-motion",
  );
  assert.match(
    headerSrc,
    /reducedMotion \? "auto" : "smooth"/,
    "landing header must switch between smooth and auto scroll behavior",
  );
  assert.match(
    headerSrc,
    /scrollIntoView\(\{\s*behavior,\s*block:\s*"start"\s*\}\)/,
    "landing header must smoothly scroll target sections into view",
  );
  assert.match(
    headerSrc,
    /e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.altKey \|\| e\.button !== 0/,
    "landing header anchor clicks must preserve modified and middle clicks",
  );
  const indexCss = readFileSync(join(root, "src/index.css"), "utf8");
  assert.doesNotMatch(
    indexCss,
    /scroll-behavior:\s*smooth/,
    "global CSS must not force smooth scroll across React Router route switches",
  );

  for (const file of [
    "src/features/landing/components/hero-3d-stage.tsx",
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/testimonials/components/testimonial-section.tsx",
  ]) {
    const src = readFileSync(join(root, file), "utf8");
    assert.match(src, /usePrefersReducedMotion/);
    assert.doesNotMatch(
      src,
      /\b(?:Pause|Play)\b|PAUSE_RESUME_BUTTON_CLASS|landing\.controls\./,
      `${file} must remove Pause/Resume controls and unused pause code`,
    );
  }

  for (const file of [
    "src/features/landing/components/hero-3d-stage.tsx",
    "src/features/landing/components/features-showcase-section.tsx",
  ]) {
    const src = readFileSync(join(root, file), "utf8");
    assert.match(
      src,
      /renderer\.setAnimationLoop/,
      `${file} must drive WebGL rendering via setAnimationLoop`,
    );
    assert.match(
      src,
      /visibilitychange/,
      `${file} must pause rendering when the browser tab is hidden`,
    );
  }

  const faqSrc = readFileSync(
    join(root, "src/features/landing/components/faq-chat-section.tsx"),
    "utf8",
  );
  assert.match(faqSrc, /TERMINAL_RESET_BUTTON_CLASS/);
  assert.match(faqSrc, /variant="link"/);
  assert.match(faqSrc, /<Separator\s+orientation="vertical"/);

  const testimonialSrc = readFileSync(
    join(root, "src/features/testimonials/components/testimonial-section.tsx"),
    "utf8",
  );
  assert.match(testimonialSrc, /TERMINAL_NAV_ICON_BUTTON_CLASS/);
});

test("testimonial rating summary aggregates real rows cleanly and migration defines public summary RPC", async () => {
  const migrationPath = join(
    root,
    "supabase/migrations/20261227100000_public_testimonial_summary.sql",
  );
  assert.equal(existsSync(migrationPath), true);
  const sql = readFileSync(migrationPath, "utf8");
  assert.match(sql, /function public\.get_public_testimonial_summary\(\)/);
  assert.match(sql, /security definer/i);
  assert.match(sql, /ts\.status = 'approved'/);
  assert.match(sql, /not p\.is_blocked/);

  const {
    normalizeTestimonialSummaryRow,
    summarizeFeaturedTestimonials,
  } = await loadModule("/src/features/testimonials/hooks/use-testimonials.ts");

  const rpcSummary = normalizeTestimonialSummaryRow({
    total_count: 10,
    average_rating: 4.7,
    rating_5_count: 8,
    rating_4_count: 1,
    rating_3_count: 1,
    rating_2_count: 0,
    rating_1_count: 0,
    verified_count: 6,
  });
  assert.equal(rpcSummary.source, "all");
  assert.equal(rpcSummary.totalCount, 10);
  assert.equal(rpcSummary.averageRating, 4.7);
  assert.equal(rpcSummary.positivePercent, 90);

  const fallbackSummary = summarizeFeaturedTestimonials([
    {
      slot: 1,
      submission_id: "a",
      display_name: "Alpha",
      verified_purchase: true,
      body: "Sangat membantu untuk evaluasi harian.",
      rating: 5,
      published_at: "2026-12-01T00:00:00Z",
    },
    {
      slot: 2,
      submission_id: "b",
      display_name: "Beta",
      verified_purchase: false,
      body: "Rencana riset jadi lebih rapi dan disiplin.",
      rating: 4,
      published_at: "2026-12-02T00:00:00Z",
    },
  ]);
  assert.equal(fallbackSummary.source, "featured");
  assert.equal(fallbackSummary.totalCount, 2);
  assert.equal(fallbackSummary.averageRating, 4.5);
  assert.equal(fallbackSummary.positivePercent, 100);
});

test("Opsi A Cinema Stage Feature Showcase uses single WebGL stage, isometric 3D geometry, Lottie easing, and 4-pill dock", () => {
  const indexCss = readFileSync(join(root, "src/index.css"), "utf8");
  assert.doesNotMatch(
    indexCss,
    /landing-spotlight|landing-spring|landing-scroll-reveal/,
  );

  for (const file of [
    "src/features/landing/components/hero-3d-stage.tsx",
    "src/features/landing/components/hero-section.tsx",
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/testimonials/components/testimonial-section.tsx",
    "src/features/landing/components/faq-chat-section.tsx",
  ]) {
    const src = readFileSync(join(root, file), "utf8");
    assert.match(src, /max-w-7xl/, `${file} must align to max-w-7xl`);
    assert.doesNotMatch(src, /MagneticSlot|rotateX\(|rotateY\(|translateZ\(/);
  }

  for (const file of [
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/landing/components/faq-chat-section.tsx",
  ]) {
    const src = readFileSync(join(root, file), "utf8");
    assert.doesNotMatch(src, /<Badge\b/, `${file} must not render a section Badge`);
    assert.match(src, /from "@\/components\/ui\/card"/, `${file} must reuse existing Card`);
  }

  const featuresSrc = readFileSync(
    join(root, "src/features/landing/components/features-showcase-section.tsx"),
    "utf8",
  );
  const featureScenesSrc = readFileSync(
    join(root, "src/features/landing/model/feature-3d-scenes.ts"),
    "utf8",
  );

  assert.match(featuresSrc, /CORE_FEATURE_CARDS/);
  assert.match(featuresSrc, /lg:grid-cols-12/);
  assert.match(featuresSrc, /lg:col-span-3/);
  assert.match(featuresSrc, /lg:col-span-6/);
  assert.match(featuresSrc, /data-feature-stepper/);
  assert.match(featuresSrc, /data-feature-stepper-rail/);
  assert.doesNotMatch(featuresSrc, /md:col-span-3/);
  assert.match(featuresSrc, /lg:h-\[calc\(100dvh-4rem\)\]/);
  assert.match(featuresSrc, /lg:max-h-\[calc\(100dvh-4rem\)\]/);
  assert.match(featuresSrc, /lg:overflow-hidden/);
  assert.match(featuresSrc, /lg:flex-1/);
  assert.match(featuresSrc, /createFeature3DScenes/);
  assert.match(featuresSrc, /WebGLRenderer/);
  assert.match(featuresSrc, /data-feature-stage=/);
  assert.doesNotMatch(
    featuresSrc,
    /drawImage/,
    "Feature Showcase must render directly to WebGL without 2D canvas drawImage blits",
  );
  assert.match(featuresSrc, /\[content-visibility:auto\]/);
  assert.match(featuresSrc, /contentvisibilityautostatechange/);
  assert.match(featuresSrc, /useInViewPause/);
  assert.match(featuresSrc, /data-feature-3d=/);
  assert.match(featuresSrc, /onPointerMove/);
  assert.doesNotMatch(
    featuresSrc,
    /from "lucide-react"/,
    "Feature Showcase stays clean without decorative lucide icons",
  );

  for (const sceneId of [
    "terminal_suite",
    "capital_flow",
    "calendar",
    "learn_sensei",
  ]) {
    assert.match(
      featureScenesSrc,
      new RegExp(`id:\\s*"${sceneId}"`),
      `feature-3d-scenes must define dedicated 3D scene for ${sceneId}`,
    );
  }
  assert.match(featuresSrc, /common\.asset_types\./);
  assert.doesNotMatch(
    featuresSrc,
    /lg:left-0/,
    "Opsi 1 must place feature description centered above the pill dock instead of floating on the left",
  );
  assert.match(featureScenesSrc, /ExtrudeGeometry/);
  assert.match(featureScenesSrc, /CapsuleGeometry/);
  assert.match(featureScenesSrc, /CylinderGeometry/);
  assert.match(featureScenesSrc, /OctahedronGeometry/);
  assert.match(featureScenesSrc, /EdgesGeometry/);
  assert.match(featureScenesSrc, /HemisphereLight/);
  assert.match(featureScenesSrc, /setLabels/);
  assert.match(featureScenesSrc, /arrivalStart/);
  assert.match(featureScenesSrc, /btcOrange:\s*0xf7931a/);
  assert.match(featureScenesSrc, /ethIndigo:\s*0x627eea/);
  assert.match(featureScenesSrc, /solGreen:\s*0x14f195/);
  assert.match(featureScenesSrc, /reactorCoreGroup/);
  assert.match(featureScenesSrc, /gaugeGroup/);
  assert.doesNotMatch(
    featureScenesSrc,
    /replyBars/,
    "Sensei right zone must replace legacy replyBars with 3D Risk Score Gauge",
  );
  assert.match(featureScenesSrc, /side:\s*-1/);
  assert.match(featureScenesSrc, /side:\s*1/);
  assert.match(featureScenesSrc, /easeOutBack/);
  assert.match(featureScenesSrc, /setDrawRange/);
  assert.match(featureScenesSrc, /CanvasTexture/);
  assert.doesNotMatch(
    featureScenesSrc,
    /createOrbitalRing/,
    "Feature 3D dioramas must not wrap every scene in a repetitive giant orbital ring",
  );
});

test("all landing page components avoid font-mono and share exact Terminal Card surface and footer anatomy", () => {
  const allLandingFiles = [
    "src/pages/landing.tsx",
    "src/features/landing/components/hero-section.tsx",
    "src/features/landing/components/hero-3d-stage.tsx",
    "src/features/landing/model/feature-3d-scenes.ts",
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/testimonials/components/testimonial-section.tsx",
    "src/features/landing/components/faq-chat-section.tsx",
  ];

  for (const file of allLandingFiles) {
    const src = readFileSync(join(root, file), "utf8");
    assert.doesNotMatch(
      src,
      /\bfont-mono\b/,
      `${file} must not use font-mono anywhere`,
    );
  }

  const cardSections = [
    "src/features/landing/components/features-showcase-section.tsx",
    "src/features/testimonials/components/testimonial-section.tsx",
    "src/features/landing/components/faq-chat-section.tsx",
  ];

  for (const file of cardSections) {
    const src = readFileSync(join(root, file), "utf8");
    assert.match(
      src,
      /bg-card\/45 backdrop-blur-xs/,
      `${file} must match Terminal Card surface`,
    );
    if (src.includes("<CardFooter")) {
      assert.match(
        src,
        /border-t border-border\/40/,
        `${file} must match Terminal CardFooter divider`,
      );
    }
    assert.doesNotMatch(
      src,
      /\bring-0\b/,
      `${file} must preserve native Card ring-1 ring-foreground/10`,
    );
  }
});
