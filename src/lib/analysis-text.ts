import type { TFunction } from "i18next";
import { formatPrice } from "@/lib/formatters";
import type { AssetType } from "@/types/asset";
import type { AnalysisText } from "@/types/engine";

const PRICE_PARAM_KEYS = new Set(["close", "ema20", "ema50"]);

/** Translate an engine analysis descriptor in the active UI language. */
export function resolveAnalysisText(
  t: TFunction,
  text: AnalysisText,
  assetType?: AssetType,
): string {
  if (!text.params) return t(text.key);

  const resolved: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(text.params)) {
    if (value !== null && typeof value === "object" && "tkey" in value) {
      resolved[name] = t(value.tkey);
      continue;
    }
    if (PRICE_PARAM_KEYS.has(name)) {
      const numeric = typeof value === "number" ? value : Number(value);
      if (Number.isFinite(numeric)) {
        resolved[name] = formatPrice(numeric, assetType);
        continue;
      }
    }
    resolved[name] = value;
  }
  return t(text.key, resolved);
}
