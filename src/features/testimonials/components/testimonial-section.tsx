import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  MessageSquareQuote,
  RefreshCw,
  Star,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PALETTE } from "@/constants";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/formatters";
import {
  TESTIMONIAL_LOGIN_PATH,
  TESTIMONIAL_SECTION_ID,
} from "@/features/testimonials/constants";
import { UserTestimonialDialog } from "@/features/testimonials/components/user-testimonial-dialog";
import {
  useFeaturedTestimonials,
  useMyTestimonial,
  useTestimonialSummary,
} from "@/features/testimonials/hooks/use-testimonials";
import { usePremiumAccess } from "@/features/auth/hooks/use-premium-access";
import { useInViewPause } from "@/features/landing/hooks/use-in-view-pause";
import { usePrefersReducedMotion } from "@/features/landing/hooks/use-reduced-motion";
import { TERMINAL_NAV_ICON_BUTTON_CLASS } from "@/features/landing/constants/landing-data";

const AUTOPLAY_INTERVAL_MS = 4500;
const FULL_CIRCLE = Math.PI * 2;

function getShortestAngleDelta(from: number, to: number): number {
  let delta = (to - from) % FULL_CIRCLE;
  if (delta > Math.PI) delta -= FULL_CIRCLE;
  if (delta < -Math.PI) delta += FULL_CIRCLE;
  return delta;
}

export function TestimonialSection() {
  const { t } = useTranslation();
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  const ringAngleRef = useRef(0);
  const targetAngleRef = useRef(0);
  const rafRef = useRef(0);

  const { user, isAuthenticated } = useAuth();
  const { isOwner, isAdmin, tier } = usePremiumAccess();
  const { submission: mySubmission } = useMyTestimonial(isAuthenticated);
  const { testimonials, isLoading, isError, refetch } =
    useFeaturedTestimonials();
  const {
    summary,
    isLoading: isSummaryLoading,
    refetch: refetchSummary,
  } = useTestimonialSummary(testimonials);

  const reducedMotion = usePrefersReducedMotion();
  const isInView = useInViewPause(sectionRef, 0.05);

  const [activeIndex, setActiveIndex] = useState(0);
  const [stageSize, setStageSize] = useState({ width: 1148, height: 350 });
  const [isInteracting, setIsInteracting] = useState(false);

  const total = testimonials.length;
  const canScroll = total > 1;
  const safeActiveIndex = total > 0 ? activeIndex % total : 0;

  const isMobileStage = stageSize.width < 640;
  const cardWidth = isMobileStage
    ? stageSize.width
    : Math.min(402, Math.max(270, Math.round(stageSize.width * 0.35)));
  const cardHeight = isMobileStage ? 240 : 232;
  const halfStageWidth = stageSize.width / 2;
  const maxRx60 = (halfStageWidth - 6 - cardWidth * 0.425) / 0.866;
  const maxRx90 = (halfStageWidth - 6 - cardWidth * 0.3605) / 0.92;
  const orbitRx = isMobileStage
    ? 0
    : Math.min(464, Math.max(96, Math.floor(Math.min(maxRx60, maxRx90))));
  const orbitRy = isMobileStage
    ? 0
    : Math.min(
        68,
        Math.max(38, Math.round((stageSize.height - cardHeight) * 0.54)),
      );
  const frontCenterY = isMobileStage
    ? stageSize.height / 2
    : stageSize.height - cardHeight / 2 - 6;
  const orbitCenterY = frontCenterY - orbitRy;
  const ringSvgRx = Math.max(96, halfStageWidth - 6);
  const ringSvgRy = Math.min(orbitCenterY - 10, orbitRy + 42);

  const layoutOrbitNodes = useCallback(() => {
    if (total === 0) return;
    const step = FULL_CIRCLE / total;
    const angle = ringAngleRef.current;

    for (let i = 0; i < total; i++) {
      const shell = nodeRefs.current[i];
      const cardEl = cardRefs.current[i];
      if (!shell) continue;

      if (isMobileStage) {
        const isCurrent = i === safeActiveIndex;
        shell.style.transform = "translate(-50%, -50%) scale(1)";
        shell.style.opacity = isCurrent ? "1" : "0";
        shell.style.zIndex = isCurrent ? "30" : "0";
        if (cardEl) {
          cardEl.style.opacity = "1";
        }
        continue;
      }

      const theta = i * step + angle;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const depth = (cosT + 1) / 2; // 1 = dead front, 0 = dead back
      // Smooth 3rd-harmonic ellipse keeps side cards wide across the stage without clipping at +-90deg
      const x = (sinT + 0.08 * Math.sin(3 * theta)) * orbitRx;
      const y = (cosT - 1) * orbitRy; // front sits at 0, back rises by -2 * orbitRy
      const scale = 0.56 + 0.44 * Math.pow(depth, 1.45);
      const zIndex = Math.round(depth * 50) + 1;
      const innerOpacity = 0.36 + 0.64 * Math.pow(depth, 1.35);

      shell.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(3)})`;
      shell.style.opacity = "1";
      shell.style.zIndex = String(zIndex);
      if (cardEl) {
        cardEl.style.opacity = innerOpacity.toFixed(3);
      }
    }
  }, [total, isMobileStage, safeActiveIndex, orbitRx, orbitRy]);

  const startOrbitLoop = useCallback(() => {
    if (rafRef.current) return;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const diff = targetAngleRef.current - ringAngleRef.current;

      if (reducedMotion || isMobileStage || Math.abs(diff) < 0.0012) {
        ringAngleRef.current = targetAngleRef.current;
        layoutOrbitNodes();
        rafRef.current = 0;
        return;
      }

      const factor = 1 - Math.exp(-9 * dt);
      ringAngleRef.current += diff * factor;
      layoutOrbitNodes();
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [layoutOrbitNodes, reducedMotion, isMobileStage]);

  const rotateToIndex = useCallback(
    (nextIndex: number, explicitStepDelta?: number) => {
      if (total <= 1) return;
      const wrapped = ((nextIndex % total) + total) % total;
      const step = FULL_CIRCLE / total;

      if (explicitStepDelta !== undefined) {
        targetAngleRef.current -= explicitStepDelta * step;
      } else {
        const desired = -wrapped * step;
        targetAngleRef.current += getShortestAngleDelta(
          targetAngleRef.current,
          desired,
        );
      }

      setActiveIndex(wrapped);
      if (reducedMotion || isMobileStage) {
        ringAngleRef.current = targetAngleRef.current;
        layoutOrbitNodes();
      } else {
        startOrbitLoop();
      }
    },
    [total, reducedMotion, isMobileStage, layoutOrbitNodes, startOrbitLoop],
  );

  const handleStep = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      rotateToIndex(safeActiveIndex + delta, delta);
    },
    [total, safeActiveIndex, rotateToIndex],
  );

  // Measure live orbital stage bounds so all cards stay inside the frame across viewports
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setStageSize({ width: el.clientWidth, height: el.clientHeight });
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [total, isLoading]);

  // Synchronize node transforms whenever data, stage geometry, or reduced-motion state updates
  useEffect(() => {
    if (total === 0) return;
    if (reducedMotion || isMobileStage) {
      const step = FULL_CIRCLE / total;
      const snapped = -safeActiveIndex * step;
      ringAngleRef.current = snapped;
      targetAngleRef.current = snapped;
    }
    layoutOrbitNodes();
  }, [
    total,
    safeActiveIndex,
    stageSize,
    reducedMotion,
    isMobileStage,
    layoutOrbitNodes,
  ]);

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, []);

  // Smooth auto-advance while visible (paused on hover/focus or OS reduced-motion)
  useEffect(() => {
    if (!canScroll || reducedMotion || !isInView || isInteracting) return;
    const timer = window.setInterval(() => {
      handleStep(1);
    }, AUTOPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [canScroll, reducedMotion, isInView, isInteracting, handleStep]);

  const contributionButton = (variant: "default" | "secondary" = "default") => {
    const className =
      variant === "secondary"
        ? "cursor-pointer transition-all"
        : "font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight";
    const content = (
      <>
        <MessageSquareQuote className="h-3.5 w-3.5" />
        <span className="text-xs font-bold tracking-tight">
          {t("testimonials.cta")}
        </span>
      </>
    );

    return isAuthenticated ? (
      <UserTestimonialDialog
        trigger={
          <Button size="lg" variant={variant} className={className}>
            {content}
          </Button>
        }
      />
    ) : (
      <Link
        to={TESTIMONIAL_LOGIN_PATH}
        className={cn(buttonVariants({ variant, size: "lg" }), className)}
      >
        {content}
      </Link>
    );
  };

  return (
    <section
      ref={sectionRef}
      id={TESTIMONIAL_SECTION_ID}
      className="relative z-10 scroll-mt-16 py-12 lg:flex lg:min-h-[calc(100dvh-4rem)] lg:flex-col lg:justify-start lg:pt-16 lg:pb-16"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col items-center gap-4 px-6 text-center">
        {/* Centered Gen-Z 1-Line 2-Color Header (No Badge) */}
        <div className="mx-auto max-w-2xl space-y-2">
          <h2 className="text-balance text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {t("testimonials.title_prefix")}{" "}
            <span className="text-primary">
              {t("testimonials.title_highlight")}
            </span>
          </h2>
          <p className="mx-auto max-w-xl text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
            {t("testimonials.subtitle")}
          </p>
        </div>

        {/* Centered Inline Rating Summary + Mobile Prev/Next Controls */}
        {(isSummaryLoading || summary.totalCount > 0 || canScroll) && (
          <div className="flex w-full flex-col items-center justify-center gap-3">
            <div className="flex justify-center">
              {isSummaryLoading ? (
                <Skeleton className="h-5 w-72 rounded-md" aria-hidden="true" />
              ) : summary.totalCount > 0 ? (
                <div className="inline-flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-sm leading-none tabular-nums">
                  <div className="inline-flex items-center gap-2">
                    <div
                      role="img"
                      aria-label={t("landing.testimonials.summary_stars_aria", {
                        rating: summary.averageRating.toFixed(1),
                      })}
                      className="inline-flex items-center gap-0.5"
                    >
                      {[1, 2, 3, 4, 5].map((star) => {
                        const fillFraction = Math.max(
                          0,
                          Math.min(1, summary.averageRating - (star - 1)),
                        );
                        return (
                          <span
                            key={star}
                            className="relative inline-flex size-3.5"
                            aria-hidden="true"
                          >
                            <Star className="size-3.5 text-muted-foreground/25" />
                            {fillFraction > 0 && (
                              <span
                                className="absolute inset-y-0 left-0 overflow-hidden"
                                style={{ width: `${fillFraction * 100}%` }}
                              >
                                <Star className="size-3.5 fill-amber-400 text-amber-400" />
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                    <span className="inline-flex items-baseline gap-1 text-sm leading-none">
                      <span className="font-bold leading-none text-foreground">
                        {summary.averageRating.toFixed(1)}
                      </span>
                      <span className="font-medium leading-none text-muted-foreground">
                        / 5
                      </span>
                    </span>
                  </div>

                  <span
                    aria-hidden="true"
                    className="hidden h-3.5 w-px shrink-0 bg-border sm:block"
                  />

                  <span className="inline-flex items-baseline gap-1 leading-none text-muted-foreground">
                    <strong className="font-semibold text-foreground">
                      {summary.totalCount}
                    </strong>
                    <span>
                      {summary.source === "all"
                        ? t("landing.testimonials.summary_short_all")
                        : t("landing.testimonials.summary_short_featured")}
                    </span>
                  </span>

                  <span
                    aria-hidden="true"
                    className="hidden h-3.5 w-px shrink-0 bg-border sm:block"
                  />

                  <span
                    className={cn(
                      "leading-none font-semibold",
                      PALETTE.positive.textStrong,
                    )}
                  >
                    {summary.positivePercent}%{" "}
                    {t("landing.testimonials.positive_short")}
                  </span>
                </div>
              ) : null}
            </div>

            {canScroll && !isLoading && testimonials.length > 0 && (
              <div className="flex items-center justify-center gap-1.5 sm:hidden">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => handleStep(-1)}
                  aria-label={t("landing.testimonials.prev_slide")}
                  className={TERMINAL_NAV_ICON_BUTTON_CLASS}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => handleStep(1)}
                  aria-label={t("landing.testimonials.next_slide")}
                  className={TERMINAL_NAV_ICON_BUTTON_CLASS}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Review Stage */}
        {isLoading ? (
          <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Card
                key={index}
                className="flex h-full w-full flex-col justify-between border border-border bg-card/45 backdrop-blur-xs"
                aria-hidden="true"
              >
                <CardHeader className="grid grid-cols-[auto_1fr] gap-3">
                  <Skeleton className="size-10 rounded-full" />
                  <div className="min-w-0">
                    <div className="flex min-h-5 items-center gap-1.5">
                      <Skeleton className="h-4 w-32 max-w-full" />
                      <Skeleton className="h-5 w-16 shrink-0 rounded-md" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="flex min-w-0 flex-col gap-2">
                  <Skeleton className="h-3 w-full max-w-full" />
                  <Skeleton className="h-3 w-full max-w-full" />
                  <Skeleton className="h-3 w-3/4 max-w-full" />
                </CardContent>
                <CardFooter className="mt-auto border-t border-border/40">
                  <div className="flex gap-1">
                    {Array.from({ length: 5 }).map((_, star) => (
                      <Skeleton key={star} className="size-4 rounded-md" />
                    ))}
                  </div>
                </CardFooter>
              </Card>
            ))}
          </div>
        ) : isError && testimonials.length === 0 ? (
          <Card className="mx-auto w-full max-w-2xl border border-border bg-card/45 backdrop-blur-xs">
            <Empty role="alert">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AlertCircle aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("testimonials.load_error_title")}</EmptyTitle>
                <EmptyDescription>
                  {t("testimonials.load_error_description")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  size="lg"
                  onClick={() => {
                    void refetch();
                    void refetchSummary();
                  }}
                >
                  <RefreshCw data-icon="inline-start" />
                  {t("common.retry")}
                </Button>
                {contributionButton("secondary")}
              </EmptyContent>
            </Empty>
          </Card>
        ) : testimonials.length === 0 ? (
          <Card className="mx-auto w-full max-w-2xl border border-border bg-card/45 backdrop-blur-xs">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageSquareQuote aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("testimonials.empty_title")}</EmptyTitle>
                <EmptyDescription>
                  {t("testimonials.empty_description")}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>{contributionButton()}</EmptyContent>
            </Empty>
          </Card>
        ) : (
          <>
            {/* Option 1: True 360-Degree Circular Orbital Ring */}
            <div
              className="flex w-full items-center gap-2"
              onMouseEnter={() => setIsInteracting(true)}
              onMouseLeave={() => setIsInteracting(false)}
              onFocusCapture={() => setIsInteracting(true)}
              onBlurCapture={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setIsInteracting(false);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  handleStep(-1);
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  handleStep(1);
                }
              }}
            >
              {canScroll && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => handleStep(-1)}
                  aria-label={t("landing.testimonials.prev_slide")}
                  className={cn(
                    TERMINAL_NAV_ICON_BUTTON_CLASS,
                    "hidden shrink-0 sm:inline-flex",
                  )}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
              )}

              <div
                ref={stageRef}
                data-orbit-stage="true"
                aria-roledescription="carousel"
                aria-label={t("landing.nav.testimonials")}
                className="relative h-64 min-w-0 flex-1 overflow-hidden text-left sm:h-83.5 lg:h-87.5"
              >
                {/* Visible 360-degree elliptical orbit track */}
                {!isMobileStage && canScroll && (
                  <svg
                    data-orbit-ring="true"
                    viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
                    className="pointer-events-none absolute inset-0 hidden h-full w-full text-primary/45 sm:block"
                    aria-hidden="true"
                  >
                    <ellipse
                      cx={stageSize.width / 2}
                      cy={orbitCenterY}
                      rx={ringSvgRx}
                      ry={ringSvgRy}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      strokeDasharray="4 6"
                    />
                  </svg>
                )}

                {testimonials.map((testimonial, index) => {
                  const rating = Math.max(
                    1,
                    Math.min(5, Math.round(testimonial.rating)),
                  );

                  const isMyCard = Boolean(
                    (mySubmission &&
                      testimonial.submission_id === mySubmission.id) ||
                    (user &&
                      ((user.user_metadata?.full_name &&
                        user.user_metadata.full_name.trim() ===
                          testimonial.display_name.trim()) ||
                        (user.email &&
                          user.email.split("@")[0].trim() ===
                            testimonial.display_name.trim()))),
                  );

                  const role = isMyCard
                    ? isOwner
                      ? "owner"
                      : isAdmin
                        ? "admin"
                        : "member"
                    : "member";

                  const isPremium = isMyCard
                    ? tier === "premium" ||
                      tier === "trial" ||
                      testimonial.verified_purchase
                    : testimonial.verified_purchase;

                  const kasta = isPremium ? "premium" : "free";
                  const badgeKey = `testimonials.membership.${role}_${kasta}`;

                  const isFront = index === safeActiveIndex;
                  const isHiddenOnMobile = isMobileStage && !isFront;

                  return (
                    <div
                      key={testimonial.slot}
                      ref={(el) => {
                        nodeRefs.current[index] = el;
                      }}
                      data-orbit-index={index}
                      data-orbit-active={isFront ? "true" : "false"}
                      aria-hidden={isHiddenOnMobile || undefined}
                      style={{
                        width: `${cardWidth}px`,
                        height: `${cardHeight}px`,
                        left: "50%",
                        top: `${frontCenterY}px`,
                      }}
                      className={cn(
                        "absolute rounded-xl bg-background will-change-transform",
                        isHiddenOnMobile && "pointer-events-none",
                      )}
                    >
                      <Card
                        ref={(el) => {
                          cardRefs.current[index] = el;
                        }}
                        className={cn(
                          "relative flex h-full w-full flex-col justify-between border bg-card/45 backdrop-blur-xs transition-colors duration-300",
                          isFront
                            ? "border-primary shadow-lg"
                            : "border-border hover:border-primary/60",
                        )}
                      >
                        {!isFront && !isHiddenOnMobile && (
                          <button
                            type="button"
                            onClick={() => rotateToIndex(index)}
                            aria-label={t(
                              "landing.testimonials.select_review",
                              {
                                name: testimonial.display_name,
                              },
                            )}
                            className="absolute inset-0 z-20 cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        )}

                        <CardHeader className="grid grid-cols-[auto_1fr] gap-3">
                          <Avatar size="lg">
                            <AvatarFallback>
                              {getInitials(testimonial.display_name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <CardTitle className="truncate">
                              {testimonial.display_name}
                            </CardTitle>
                            <CardDescription className="mt-0.5 flex min-h-5 items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "px-1.5 py-0 text-[9px] font-bold uppercase",
                                  isPremium
                                    ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-500"
                                    : "border-transparent bg-muted text-muted-foreground",
                                )}
                              >
                                {t(badgeKey)}
                              </Badge>
                            </CardDescription>
                          </div>
                        </CardHeader>

                        <CardContent>
                          <blockquote className="line-clamp-3 text-sm leading-relaxed text-foreground">
                            &ldquo;{testimonial.body}&rdquo;
                          </blockquote>
                        </CardContent>

                        <CardFooter className="mt-auto border-t border-border/40">
                          <div
                            role="img"
                            aria-label={t(
                              `testimonials.rating.${rating}`,
                              `${rating} dari 5 bintang`,
                            )}
                            className="flex gap-1"
                          >
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                aria-hidden
                                className={cn(
                                  "size-4",
                                  star <= rating
                                    ? "fill-amber-400 text-amber-400"
                                    : "text-muted-foreground/40",
                                )}
                              />
                            ))}
                          </div>
                        </CardFooter>
                      </Card>
                    </div>
                  );
                })}
              </div>

              {canScroll && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => handleStep(1)}
                  aria-label={t("landing.testimonials.next_slide")}
                  className={cn(
                    TERMINAL_NAV_ICON_BUTTON_CLASS,
                    "hidden shrink-0 sm:inline-flex",
                  )}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>

            <div className="flex justify-center pt-1">
              {contributionButton()}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
