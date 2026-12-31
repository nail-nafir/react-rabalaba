import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Monitor, CreditCard } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { TestimonialSection } from "@/features/testimonials/components/testimonial-section";
import { HeroSection } from "@/features/landing/components/hero-section";
import { FeaturesShowcaseSection } from "@/features/landing/components/features-showcase-section";
import { FaqChatSection } from "@/features/landing/components/faq-chat-section";
import { cn } from "@/lib/utils";

export default function LandingPage() {
  const { t } = useTranslation();

  return (
    <div className="relative -mt-16 min-h-screen bg-background selection:bg-primary/20 overflow-x-clip">
      {/* Background System - Minimalist Grid (Original) */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_2px,transparent_2px),linear-gradient(to_bottom,#80808012_2px,transparent_2px)] bg-size-[40px_40px] mask-[radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]" />
      </div>

      <HeroSection
        kickerSlot={
          <Badge className="bg-primary/15 text-primary border-primary/30 text-[11px] font-bold uppercase tracking-wider rounded-full shadow-sm">
            <span className="shimmer">{t("hero.badge")}</span>
          </Badge>
        }
        ctaSlot={
          <>
            <Link
              to="/terminal"
              className={cn(
                buttonVariants({ size: "lg" }),
                "font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight",
              )}
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{t("common.open_terminal")}</span>
            </Link>
            <Link
              to="/subscription"
              className={cn(
                buttonVariants({ variant: "secondary", size: "lg" }),
                "cursor-pointer transition-all",
              )}
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span className="text-xs font-bold tracking-tight">
                {t("common.view_plans")}
              </span>
            </Link>
          </>
        }
      />

      <FeaturesShowcaseSection />
      <TestimonialSection />
      <FaqChatSection />
    </div>
  );
}
