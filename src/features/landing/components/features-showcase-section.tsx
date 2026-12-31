import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import { CORE_FEATURE_CARDS } from "@/features/landing/constants/landing-data";
import {
  REDUCED_MOTION_TIME,
  SCENE_CYCLE_SECONDS,
  createFeature3DScenes,
  type CardPointerInput,
} from "@/features/landing/model/feature-3d-scenes";
import { useInViewPause } from "@/features/landing/hooks/use-in-view-pause";
import { usePrefersReducedMotion } from "@/features/landing/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

export function FeaturesShowcaseSection() {
  const { t } = useTranslation();
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressBarRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const stepperRailRef = useRef<HTMLSpanElement | null>(null);
  const pointerRef = useRef<CardPointerInput>({ x: 0, y: 0, hovered: false });

  const reducedMotion = usePrefersReducedMotion();
  const isInView = useInViewPause(sectionRef, 0.05);

  const [activeIndex, setActiveIndex] = useState(0);
  const [actIndex, setActIndex] = useState(reducedMotion ? 3 : 0);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const terminalAssetLabels = useMemo<readonly string[]>(
    () => [
      t("common.asset_types.crypto"),
      t("common.asset_types.us_stock"),
      t("common.asset_types.id_stock"),
      t("common.asset_types.commodity"),
      t("common.asset_types.forex"),
    ],
    [t],
  );

  const activeIndexRef = useRef(0);
  const actIndexRef = useRef(reducedMotion ? 3 : 0);
  const dockHoveredRef = useRef(false);
  const chapterElapsedRef = useRef(reducedMotion ? REDUCED_MOTION_TIME : 0);
  const reducedMotionRef = useRef(reducedMotion);
  const inViewRef = useRef(isInView);
  const contentSkippedRef = useRef(false);
  const assetLabelsRef = useRef<readonly string[]>(terminalAssetLabels);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const syncLayoutRef = useRef<(() => void) | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const setLabelsRef = useRef<((labels: readonly string[]) => void) | null>(
    null,
  );

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
    syncLoopRef.current?.();
  }, [reducedMotion]);

  useEffect(() => {
    inViewRef.current = isInView;
    syncLoopRef.current?.();
  }, [isInView]);

  useEffect(() => {
    assetLabelsRef.current = terminalAssetLabels;
    setLabelsRef.current?.(terminalAssetLabels);
  }, [terminalAssetLabels]);

  // Direct contentvisibilityautostatechange listener (does not bubble)
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const onStateChange = (event: Event) => {
      const skipped = Boolean((event as Event & { skipped?: boolean }).skipped);
      contentSkippedRef.current = skipped;
      if (!skipped) {
        syncLayoutRef.current?.();
      }
      syncLoopRef.current?.();
    };
    section.addEventListener("contentvisibilityautostatechange", onStateChange);
    return () => {
      section.removeEventListener(
        "contentvisibilityautostatechange",
        onStateChange,
      );
    };
  }, []);

  // Single direct WebGLRenderer rendering the active centered Cinema Stage 3D scene
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let cancelled = false;
    let cleanupFn: (() => void) | null = null;

    async function initThreeCinemaStage() {
      try {
        const THREE = await import("three");
        if (cancelled || !canvas || !stage) return;

        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        });
        renderer.setClearColor(0x000000, 0);

        const suite = createFeature3DScenes(THREE);
        const isDarkNow = () =>
          document.documentElement.classList.contains("dark");
        suite.handles.forEach((h) => {
          h.setTheme(isDarkNow());
          h.setLabels?.(assetLabelsRef.current);
        });

        let lastTime = performance.now();
        let running = false;
        let lastW = 0;
        let lastH = 0;
        let lastDeviceDpr = 0;

        const syncProgressBars = (idx: number, ratio: number) => {
          const clamped = Math.max(0, Math.min(1, ratio));
          progressBarRefs.current.forEach((bar, i) => {
            if (!bar) return;
            bar.style.transform = `scaleX(${i === idx ? clamped : 0})`;
          });
          if (stepperRailRef.current) {
            const railScale = Math.min(1, (clamped * 4) / 3);
            stepperRailRef.current.style.transform = `scaleX(${railScale})`;
          }
        };

        const syncActIndicator = (ratio: number) => {
          const nextAct = Math.min(3, Math.floor(Math.max(0, ratio) * 4));
          if (actIndexRef.current !== nextAct) {
            actIndexRef.current = nextAct;
            setActIndex(nextAct);
          }
        };

        const syncLayout = () => {
          const rect = stage.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) return;

          const w = Math.max(1, Math.round(rect.width));
          const h = Math.max(1, Math.round(rect.height));
          const deviceDpr = window.devicePixelRatio || 1;
          const dpr = Math.min(deviceDpr, 2, 4096 / Math.max(w, h, 1));
          renderer.setPixelRatio(Math.max(0.75, dpr));
          renderer.setSize(w, h, false);
          lastW = w;
          lastH = h;
          lastDeviceDpr = deviceDpr;
        };
        syncLayoutRef.current = syncLayout;

        const renderFrame = (timeSec: number) => {
          if (
            Math.round(stage.clientWidth) !== lastW ||
            Math.round(stage.clientHeight) !== lastH ||
            (window.devicePixelRatio || 1) !== lastDeviceDpr
          ) {
            syncLayout();
          }
          if (lastW < 2 || lastH < 2) return;

          const idx = activeIndexRef.current % suite.handles.length;
          const handle = suite.handles[idx];
          handle.camera.aspect = lastW / lastH;
          handle.camera.updateProjectionMatrix();
          handle.update(timeSec, pointerRef.current);
          renderer.render(handle.scene, handle.camera);
        };

        const renderOnce = () => {
          const t = reducedMotionRef.current
            ? REDUCED_MOTION_TIME
            : chapterElapsedRef.current;
          const ratio = reducedMotionRef.current ? 1 : t / SCENE_CYCLE_SECONDS;
          renderFrame(t);
          syncProgressBars(activeIndexRef.current, ratio);
          syncActIndicator(reducedMotionRef.current ? 0.99 : ratio);
        };
        renderOnceRef.current = renderOnce;

        setLabelsRef.current = (labels) => {
          suite.handles.forEach((h) => h.setLabels?.(labels));
          renderOnce();
        };

        const tick = (now: number) => {
          const dt = Math.min((now - lastTime) / 1000, 0.05);
          lastTime = now;
          chapterElapsedRef.current += dt;

          if (chapterElapsedRef.current >= SCENE_CYCLE_SECONDS) {
            chapterElapsedRef.current -= SCENE_CYCLE_SECONDS;
            if (!dockHoveredRef.current) {
              const nextIdx =
                (activeIndexRef.current + 1) % CORE_FEATURE_CARDS.length;
              activeIndexRef.current = nextIdx;
              setActiveIndex(nextIdx);
            }
          }

          const ratio = chapterElapsedRef.current / SCENE_CYCLE_SECONDS;
          renderFrame(chapterElapsedRef.current);
          syncProgressBars(activeIndexRef.current, ratio);
          syncActIndicator(ratio);
        };

        const syncLoop = () => {
          const shouldRun =
            !contentSkippedRef.current &&
            inViewRef.current &&
            !document.hidden &&
            !reducedMotionRef.current;

          if (shouldRun && !running) {
            syncLayout();
            running = true;
            lastTime = performance.now();
            renderer.setAnimationLoop(tick);
          } else if (!shouldRun && running) {
            running = false;
            renderer.setAnimationLoop(null);
            if (reducedMotionRef.current) {
              renderOnce();
            }
          }
        };
        syncLoopRef.current = syncLoop;

        const onContextLost = (event: Event) => {
          event.preventDefault();
          running = false;
          renderer.setAnimationLoop(null);
          setWebglFailed(true);
        };
        canvas.addEventListener("webglcontextlost", onContextLost);

        const onResize = () => {
          syncLayout();
          renderOnce();
        };
        window.addEventListener("resize", onResize, { passive: true });

        const resizeObserver = new ResizeObserver(onResize);
        resizeObserver.observe(stage);

        const themeObserver = new MutationObserver(() => {
          const dark = isDarkNow();
          suite.handles.forEach((h) => h.setTheme(dark));
          renderOnce();
        });
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["class"],
        });

        document.addEventListener("visibilitychange", syncLoop);

        syncLayout();
        renderOnce();
        setWebglReady(true);
        syncLoop();

        cleanupFn = () => {
          renderer.setAnimationLoop(null);
          syncLoopRef.current = null;
          syncLayoutRef.current = null;
          renderOnceRef.current = null;
          setLabelsRef.current = null;
          canvas.removeEventListener("webglcontextlost", onContextLost);
          window.removeEventListener("resize", onResize);
          document.removeEventListener("visibilitychange", syncLoop);
          resizeObserver.disconnect();
          themeObserver.disconnect();
          suite.dispose();
          renderer.dispose();
        };
      } catch {
        if (!cancelled) {
          setWebglFailed(true);
        }
      }
    }

    void initThreeCinemaStage();

    return () => {
      cancelled = true;
      cleanupFn?.();
    };
  }, []);

  const selectChapter = useCallback((idx: number) => {
    activeIndexRef.current = idx;
    chapterElapsedRef.current = reducedMotionRef.current
      ? REDUCED_MOTION_TIME
      : 0;
    actIndexRef.current = reducedMotionRef.current ? 3 : 0;
    setActiveIndex(idx);
    setActIndex(actIndexRef.current);
    renderOnceRef.current?.();
  }, []);

  const handleStagePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      pointerRef.current = {
        x: Math.max(-1, Math.min(1, nx)),
        y: Math.max(-1, Math.min(1, ny)),
        hovered: true,
      };
    },
    [],
  );

  const handleStagePointerLeave = useCallback(() => {
    pointerRef.current = { x: 0, y: 0, hovered: false };
  }, []);

  const handleDockEnter = useCallback(() => {
    dockHoveredRef.current = true;
  }, []);

  const handleDockLeave = useCallback(() => {
    dockHoveredRef.current = false;
  }, []);

  const activeItem = CORE_FEATURE_CARDS[activeIndex] ?? CORE_FEATURE_CARDS[0];

  const activeActs = useMemo<string[]>(() => {
    const raw = t(`landing.features.items.${activeItem.id}.acts`, {
      returnObjects: true,
    });
    return Array.isArray(raw) ? (raw as string[]) : [];
  }, [activeItem.id, t]);

  const renderFeatureCard = (
    item: (typeof CORE_FEATURE_CARDS)[number],
    idx: number,
  ) => {
    const isActive = activeIndex === idx;

    return (
      <Card
        key={item.id}
        size="sm"
        className={cn(
          "overflow-hidden border bg-card/45 backdrop-blur-xs p-0 transition-colors duration-200",
          isActive
            ? "border-primary/60 bg-card/85"
            : "hover:border-border hover:bg-card/70",
        )}
      >
        <button
          type="button"
          aria-pressed={isActive}
          data-feature-3d={item.id}
          data-feature-active={isActive ? "true" : "false"}
          onClick={() => selectChapter(idx)}
          onFocus={handleDockEnter}
          onBlur={handleDockLeave}
          className="flex h-full w-full cursor-pointer flex-col justify-between gap-3 p-4 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <div className="space-y-1.5">
            <span
              className={cn(
                "block text-sm font-semibold tracking-tight transition-colors duration-200",
                isActive ? "text-primary" : "text-foreground",
              )}
            >
              {t(`landing.features.items.${item.id}.title`)}
            </span>
            <p className="mx-auto max-w-58 text-balance text-xs leading-relaxed text-muted-foreground">
              {t(`landing.features.items.${item.id}.desc`)}
            </p>
          </div>

          <span
            aria-hidden="true"
            className="block h-0.5 w-full overflow-hidden rounded-full bg-border/60"
          >
            <span
              ref={(el) => {
                progressBarRefs.current[idx] = el;
              }}
              className="block h-full w-full origin-left rounded-full bg-primary"
              style={{
                transform: `scaleX(${isActive && reducedMotion ? 1 : 0})`,
              }}
            />
          </span>
        </button>
      </Card>
    );
  };

  return (
    <section
      ref={sectionRef}
      id="features"
      aria-labelledby="features-heading"
      className="relative z-10 scroll-mt-16 bg-muted/40 py-12 [content-visibility:auto] [contain-intrinsic-size:auto_none_auto_760px] lg:flex lg:h-[calc(100dvh-4rem)] lg:max-h-[calc(100dvh-4rem)] lg:min-h-[calc(100dvh-4rem)] lg:flex-col lg:justify-start lg:pt-16 lg:pb-16 lg:overflow-hidden"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-between gap-6 px-6 text-center lg:min-h-0">
        {/* Centered 2-Color Section Header (No Badge) */}
        <div className="mx-auto max-w-2xl shrink-0 space-y-1.5">
          <h2
            id="features-heading"
            className="text-balance text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
          >
            {t("features.subtitle")}{" "}
            <span className="text-primary">{t("features.highlight")}</span>
          </h2>
          <p className="mx-auto max-w-xl text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
            {t("features.description")}
          </p>
        </div>

        {/* Opsi 3: Symmetrical Wing Layout (2 Left Cards + Center 3D Stage & Stepper + 2 Right Cards) */}
        <div className="grid w-full flex-1 grid-cols-1 gap-4 lg:min-h-0 lg:grid-cols-12 lg:items-center lg:gap-5">
          {/* Left Wing: 2 Feature Cards (No Numbering) */}
          <div
            onPointerEnter={handleDockEnter}
            onPointerLeave={handleDockLeave}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-3 lg:flex lg:flex-col lg:justify-center lg:gap-3.5"
          >
            {CORE_FEATURE_CARDS.slice(0, 2).map((item, idx) =>
              renderFeatureCard(item, idx),
            )}
          </div>

          {/* Center Column: Open-Air 3D Cinema Stage + Horizontal Animation Stepper */}
          <div className="order-first flex w-full flex-col items-center justify-center gap-3 lg:order-0 lg:col-span-6 lg:h-full lg:min-h-0">
            <div
              ref={stageRef}
              data-feature-stage={activeItem.id}
              onPointerMove={handleStagePointerMove}
              onPointerLeave={handleStagePointerLeave}
              className="relative h-75 w-full sm:h-90 lg:h-full lg:min-h-0 lg:flex-1"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_62%_65%_at_50%_50%,color-mix(in_oklab,var(--primary)_12%,transparent)_0%,transparent_72%)]"
              />
              <canvas
                ref={canvasRef}
                aria-hidden="true"
                hidden={webglFailed}
                className={cn(
                  "pointer-events-none absolute inset-0 block h-full w-full transition-opacity duration-500",
                  webglReady ? "opacity-100" : "opacity-0",
                )}
              />
            </div>

            {activeActs.length > 0 && (
              <Card
                size="sm"
                className="w-full max-w-xl shrink-0 border bg-card/45 backdrop-blur-xs px-3.5 py-2.5"
              >
                <div className="relative w-full">
                  {/* Continuous Background & Live GPU-Filled Gradient Progress Rail */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2.25 right-[12.5%] left-[12.5%] h-0.5 overflow-hidden rounded-full bg-border/70"
                  >
                    <span
                      ref={stepperRailRef}
                      data-feature-stepper-rail
                      className="block h-full w-full origin-left rounded-full bg-linear-to-r from-primary to-primary/70"
                      style={{
                        transform: `scaleX(${reducedMotion ? 1 : 0})`,
                      }}
                    />
                  </div>

                  <ol
                    data-feature-stepper
                    aria-label={t(
                      `landing.features.items.${activeItem.id}.title`,
                    )}
                    className="relative grid w-full grid-cols-4 items-start"
                  >
                    {activeActs.map((label, idx) => {
                      const isAct = actIndex === idx;
                      const isDone = idx < actIndex;

                      return (
                        <li
                          key={label}
                          aria-current={isAct ? "step" : undefined}
                          className="relative flex flex-col items-center gap-1.5 px-1 text-center"
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "relative z-10 flex h-5 w-5 items-center justify-center rounded-full border transition-all duration-300",
                              isAct
                                ? "border-primary bg-primary ring-4 ring-primary/25"
                                : isDone
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-card",
                            )}
                          >
                            {isDone ? (
                              <svg
                                viewBox="0 0 12 12"
                                className="h-2.5 w-2.5"
                                fill="none"
                                aria-hidden="true"
                              >
                                <path
                                  d="M2.5 6.2 5 8.7 9.5 3.5"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            ) : isAct ? (
                              <span className="h-2 w-2 rounded-full bg-primary-foreground" />
                            ) : (
                              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
                            )}
                          </span>
                          <span
                            className={cn(
                              "text-xs leading-tight transition-colors duration-200",
                              isAct
                                ? "font-semibold text-foreground"
                                : isDone
                                  ? "font-medium text-foreground/80"
                                  : "font-medium text-muted-foreground",
                            )}
                          >
                            {label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </Card>
            )}
          </div>

          {/* Right Wing: 2 Feature Cards (No Numbering) */}
          <div
            onPointerEnter={handleDockEnter}
            onPointerLeave={handleDockLeave}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-3 lg:flex lg:flex-col lg:justify-center lg:gap-3.5"
          >
            {CORE_FEATURE_CARDS.slice(2, 4).map((item, offset) =>
              renderFeatureCard(item, offset + 2),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
