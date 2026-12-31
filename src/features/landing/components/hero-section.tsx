import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MarketTicker } from "@/components/layout/market-ticker";
import { Hero3DStage } from "@/features/landing/components/hero-3d-stage";

interface HeroSectionProps {
  kickerSlot: ReactNode;
  ctaSlot: ReactNode;
}

export function HeroSection({ kickerSlot, ctaSlot }: HeroSectionProps) {
  const { t } = useTranslation();

  return (
    <section
      id="hero"
      className="relative z-10 flex min-h-dvh flex-col items-center justify-center overflow-hidden pt-16"
    >
      <Hero3DStage />

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <div className="space-y-6">
          <div className="flex justify-center">{kickerSlot}</div>

          <div className="mx-auto max-w-3xl space-y-4">
            <h1 className="text-balance text-4xl font-bold tracking-tight text-foreground leading-[1.1] sm:text-7xl">
              {t("common.research")}. {t("common.analyze")}.{" "}
              <span className="text-primary">{t("common.execute")}.</span>
            </h1>

            <p className="mx-auto max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t("hero.subtitle")}
            </p>
          </div>

          <div className="flex flex-col justify-center gap-3 pt-2 sm:flex-row">
            {ctaSlot}
          </div>
        </div>
      </div>

      {/* Integrated Ticker inside Hero - Bottom Aligned cleanly above floating Sensei bar */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-20">
        <MarketTicker showTitle />
      </div>
    </section>
  );
}
