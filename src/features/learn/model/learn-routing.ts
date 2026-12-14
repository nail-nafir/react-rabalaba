export type LearnTab = "patterns" | "strategies" | "quiz";

export const LEARN_TAB_PATHS: Record<LearnTab, string> = {
  patterns: "/learn/patterns",
  strategies: "/learn/strategies",
  quiz: "/learn/quiz",
};

/** Returns the canonical route path for a Learn hub tab. */
export function getLearnTabPath(tab: LearnTab): string {
  return LEARN_TAB_PATHS[tab];
}

function isLearnTab(value: string | null): value is LearnTab {
  return value === "patterns" || value === "strategies" || value === "quiz";
}

/**
 * Resolves the active Learn tab from the current URL and normalizes legacy
 * `/learn?tab=...` or bare `/learn?strategy=...` links onto clean path routes.
 */
export function resolveLearnRoute(
  pathname: string,
  search: string,
): { activeTab: LearnTab; redirectTo: string | null } {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const pathTab: LearnTab | null =
    normalized === LEARN_TAB_PATHS.patterns
      ? "patterns"
      : normalized === LEARN_TAB_PATHS.strategies
        ? "strategies"
        : normalized === LEARN_TAB_PATHS.quiz
          ? "quiz"
          : null;

  const params = new URLSearchParams(search);
  if (params.has("tab")) {
    const rawTab = params.get("tab");
    const resolvedTab: LearnTab = isLearnTab(rawTab)
      ? rawTab
      : pathTab ?? (params.has("strategy") ? "strategies" : "patterns");
    const nextParams = new URLSearchParams(params);
    nextParams.delete("tab");
    const nextSearch = nextParams.toString();
    const targetPath = getLearnTabPath(resolvedTab);
    return {
      activeTab: resolvedTab,
      redirectTo: nextSearch ? `${targetPath}?${nextSearch}` : targetPath,
    };
  }

  if (pathTab !== null) {
    return { activeTab: pathTab, redirectTo: null };
  }

  if (params.has("strategy")) {
    const nextSearch = params.toString();
    return {
      activeTab: "strategies",
      redirectTo: `${LEARN_TAB_PATHS.strategies}?${nextSearch}`,
    };
  }

  return { activeTab: "patterns", redirectTo: null };
}
