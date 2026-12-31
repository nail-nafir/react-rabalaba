// TODO: replace with real Discord invite URL
export const DISCORD_INVITE_URL = "https://discord.gg/rabalaba-community";

/** Exact Landing primary CTA button styling matching Hero (`Cek Sinyal Market`) and Testimonials (`Bagikan pengalaman`). */
export const LANDING_PRIMARY_CTA_CLASS =
  "font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight";

/** Exact Terminal icon-only Reset/Refresh affordance (`asset-signal-table`, `follow-history-table`, `risk-calculator`, `trade-setup-chart`). */
export const TERMINAL_RESET_BUTTON_CLASS =
  "h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer";

/** Shared outline square arrow buttons matching Terminal DataTablePagination (`variant="outline" size="icon"`). */
export const TERMINAL_NAV_ICON_BUTTON_CLASS =
  "h-8 w-8 md:h-[34px] md:w-[34px] cursor-pointer";

export const LANDING_SECTION_ANCHORS = [
  { id: "features", labelKey: "landing.nav.features" },
  { id: "testimonials", labelKey: "landing.nav.testimonials" },
  { id: "faq", labelKey: "landing.nav.faq" },
] as const;

export type FeatureCardId =
  | "terminal_suite"
  | "capital_flow"
  | "calendar"
  | "learn_sensei";

export interface FeatureCardSpec {
  id: FeatureCardId;
}

export const CORE_FEATURE_CARDS: readonly FeatureCardSpec[] = [
  { id: "terminal_suite" },
  { id: "capital_flow" },
  { id: "calendar" },
  { id: "learn_sensei" },
] as const;
