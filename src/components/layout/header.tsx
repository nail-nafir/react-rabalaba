import { useEffect, useState, type MouseEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Radio,
  BarChart3,
  Calculator,
  Calendar,
  CreditCard,
  GraduationCap,
} from "lucide-react";
import { LicenseStatus } from "./license-status";
import { UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";
import { buttonVariants } from "../ui/button";
import { LANDING_SECTION_ANCHORS } from "@/features/landing/constants/landing-data";
import { usePrefersReducedMotion } from "@/features/landing/hooks/use-reduced-motion";

const NAV_ITEMS = [
  { to: "/terminal", icon: BarChart3 },
  { to: "/calendar", icon: Calendar },
  { to: "/calculator", icon: Calculator },
  { to: "/learn", icon: GraduationCap },
  { to: "/subscription", icon: CreditCard },
] as const;

export function Header() {
  const { t } = useTranslation();
  const location = useLocation();
  const isLanding = location.pathname === "/";
  const reducedMotion = usePrefersReducedMotion();
  const [activeLandingSection, setActiveLandingSection] = useState<
    string | null
  >(null);

  const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";

  const handleLandingAnchorClick = (
    e: MouseEvent<HTMLAnchorElement>,
    id: string,
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    el.scrollIntoView({ behavior, block: "start" });
    window.history.replaceState(null, "", `#${id}`);
  };

  const handleLogoClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (
      !isLanding ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    e.preventDefault();
    window.scrollTo({ top: 0, behavior });
    if (window.location.hash) window.history.replaceState(null, "", "/");
  };

  useEffect(() => {
    if (!isLanding) return;

    const sectionIds = LANDING_SECTION_ANCHORS.map((item) => item.id);
    const updateActiveSection = () => {
      const heroEl = document.getElementById("hero");
      if (heroEl) {
        const heroRect = heroEl.getBoundingClientRect();
        if (heroRect.bottom > window.innerHeight * 0.55) {
          setActiveLandingSection(null);
          return;
        }
      }

      const pivotY = window.innerHeight * 0.35;
      let matched: string | null = null;
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= pivotY && rect.bottom > 80) {
          matched = id;
        }
      }
      setActiveLandingSection(matched);
    };

    const frame = requestAnimationFrame(updateActiveSection);
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("resize", updateActiveSection);
    };
  }, [isLanding]);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 flex h-16 w-full items-center border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60",
      )}
    >
      <div className="relative flex w-full max-w-7xl mx-auto px-6 items-center">
        {/* Left: Logo */}
        <div className="flex flex-1 items-center">
          <Link
            to="/"
            onClick={handleLogoClick}
            className={cn(
              buttonVariants({ variant: "link" }),
              "flex items-center gap-2.5 group hover:no-underline p-0 h-auto",
            )}
          >
            <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-linear-to-br from-primary via-primary/80 to-primary/60 text-primary-foreground shadow-lg shadow-primary/20 transition-all duration-300 group-hover:scale-110 group-hover:shadow-primary/30">
              <Radio className="h-4 w-4 relative z-10 transition-transform duration-500" />
              <div className="absolute inset-0 rounded-lg border border-white/20 z-0" />
            </div>
            <div className="flex flex-col -space-y-0.5">
              <span className="text-[15px] font-black tracking-tighter uppercase text-foreground leading-none">
                Raba<span className="text-primary">Laba</span>
              </span>
              <span className="text-[8px] font-bold tracking-[0.2em] uppercase text-muted-foreground mt-1 leading-none">
                Terminal
              </span>
            </div>
          </Link>
        </div>

        {/* Center: Nav (Absolute) */}
        {isLanding ? (
          <nav
            aria-label={t("landing.nav.aria_label")}
            className="hidden lg:flex absolute left-1/2 -translate-x-1/2 items-center gap-2 rounded-lg border border-input bg-card p-1"
          >
            {LANDING_SECTION_ANCHORS.map((item) => {
              const isActive = activeLandingSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={isActive ? "location" : undefined}
                  onClick={(e) => handleLandingAnchorClick(e, item.id)}
                  className={cn(
                    buttonVariants({
                      variant: isActive ? "default" : "ghost",
                      size: "xs",
                    }),
                    "text-[10px] font-bold uppercase tracking-wider",
                    !isActive && "text-muted-foreground",
                  )}
                >
                  {t(item.labelKey)}
                </a>
              );
            })}
          </nav>
        ) : (
          <nav className="hidden md:flex absolute left-1/2 -translate-x-1/2 items-center gap-2 rounded-lg border border-input bg-card p-1">
            {NAV_ITEMS.map(({ to, icon: Icon }) => {
              const isActive =
                location.pathname === to ||
                location.pathname.startsWith(`${to}/`);
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    buttonVariants({
                      variant: isActive ? "default" : "ghost",
                      size: "xs",
                    }),
                    "flex-row text-[10px] font-bold uppercase tracking-wider",
                    !isActive && "text-muted-foreground",
                  )}
                >
                  <Icon data-icon="inline-start" aria-hidden="true" />
                  {t(`common.${to.replace("/", "")}`)}
                </Link>
              );
            })}
          </nav>
        )}

        {/* Right: Actions */}
        <div className="flex flex-1 items-center justify-end gap-3">
          <div className="flex items-center gap-2">
            <LicenseStatus />
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
