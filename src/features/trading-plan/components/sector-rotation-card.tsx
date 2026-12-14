import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterGroup, type FilterOption } from "@/components/shared/filter-group";
import { BADGE, PALETTE, badgeClass } from "@/constants";
import { CardSourceFooter } from "./card-source-footer";
import {
  sortSectorRows,
  type SectorHorizon,
  type SectorRotationRow,
} from "@/features/market/model/sector-rotation";
import { cn } from "@/lib/utils";

interface SectorRotationCardProps {
  market: "us" | "id";
  activeSymbol?: string;
  rows: SectorRotationRow[];
  isLoading: boolean;
}

const HORIZON_LABEL_KEYS: Record<SectorHorizon, string> = {
  "1m": "intelligence.horizon_1m",
  "3m": "intelligence.horizon_3m",
  "1y": "intelligence.horizon_1y",
};

/**
 * Sorted diverging horizontal bar ranking for multi-horizon sector performance
 * (US 11 Select Sector SPDR ETFs or IDX 11 equal-weight IDX-IC sector proxies).
 */
export function SectorRotationCard({
  market,
  activeSymbol,
  rows,
  isLoading,
}: SectorRotationCardProps) {
  const { t } = useTranslation();
  const [horizon, setHorizon] = useState<SectorHorizon>("1m");

  const horizonOptions: FilterOption<SectorHorizon>[] = useMemo(
    () => [
      { value: "1m", label: t(HORIZON_LABEL_KEYS["1m"]) },
      { value: "3m", label: t(HORIZON_LABEL_KEYS["3m"]) },
      { value: "1y", label: t(HORIZON_LABEL_KEYS["1y"]) },
    ],
    [t],
  );

  const sortedRows = useMemo(
    () => sortSectorRows(rows, horizon),
    [rows, horizon],
  );

  const hasAnyReturn = sortedRows.some((row) => row.returns[horizon] !== null);
  const maxAbs = useMemo(() => {
    const absVals = sortedRows
      .map((row) => row.returns[horizon])
      .filter((val): val is number => val !== null)
      .map((val) => Math.abs(val));
    return Math.max(5, ...absVals);
  }, [sortedRows, horizon]);

  const normalizedActive = activeSymbol?.toUpperCase();
  const titleKey =
    market === "us"
      ? "intelligence.card_us_sectors_11"
      : "intelligence.card_id_sectors";
  const sourceKey =
    market === "us"
      ? "intelligence.source_us_sectors_1y"
      : "intelligence.source_id_sectors_proxy";

  return (
    <Card
      size="sm"
      className="flex flex-col gap-3 ring-0 border border-border bg-card p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="truncate text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          {t(titleKey)}
        </span>
        <FilterGroup
          value={horizon}
          onChange={setHorizon}
          options={horizonOptions}
          aria-label={t("intelligence.sector_horizon_label")}
          className="bg-muted/60"
        />
      </div>

      {isLoading && sortedRows.length === 0 ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-9 w-full rounded-lg" />
          ))}
        </div>
      ) : !hasAnyReturn ? (
        <p className="text-xs text-muted-foreground">
          {t("intelligence.unavailable")}
        </p>
      ) : (
        <div className="space-y-1.5">
          {sortedRows.map((row) => {
            const ret = row.returns[horizon];
            const isPositive = ret !== null && ret > 0;
            const isNegative = ret !== null && ret < 0;
            const barWidth =
              ret !== null && ret !== 0
                ? Math.max(4, Math.min(50, (Math.abs(ret) / maxAbs) * 50))
                : 0;
            const isAssetSector = Boolean(
              normalizedActive &&
                row.symbols.some((sym) => sym.toUpperCase() === normalizedActive),
            );
            const tickerList =
              market === "id"
                ? row.symbols.map((sym) => sym.replace(".JK", "")).join(", ")
                : row.symbols.join(", ");

            return (
              <div
                key={row.id}
                className={cn(
                  "grid grid-cols-[minmax(120px,1.2fr)_1fr_64px] items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-xs @sm:grid-cols-[minmax(160px,1.1fr)_1.4fr_72px]",
                  isAssetSector
                    ? "border-primary/40 bg-primary/10"
                    : "border-border bg-muted/50",
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate font-semibold text-foreground">
                      {t(row.labelKey)}
                    </span>
                    {isAssetSector && (
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 rounded-md px-1.5 py-0 text-[9px] font-bold uppercase tracking-wider",
                          badgeClass(BADGE.positive),
                        )}
                      >
                        {t("intelligence.sector_active_badge")}
                      </Badge>
                    )}
                  </div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground tabular-nums">
                    {tickerList}
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="relative flex h-3 items-center"
                >
                  <div className="relative h-2 w-full rounded-full bg-zinc-400/15">
                    <span className="absolute -inset-y-0.5 left-1/2 w-px bg-zinc-400/40" />
                    {ret !== null && barWidth > 0 && (
                      <span
                        className={cn(
                          "absolute inset-y-0",
                          ret >= 0
                            ? "left-1/2 rounded-r-full bg-emerald-400"
                            : "right-1/2 rounded-l-full bg-rose-400",
                        )}
                        style={{ width: `${barWidth}%` }}
                      />
                    )}
                  </div>
                </div>

                <div
                  className={cn(
                    "text-right font-bold tabular-nums",
                    ret === null
                      ? "text-muted-foreground"
                      : isPositive
                        ? PALETTE.positive.text
                        : isNegative
                          ? PALETTE.negative.text
                          : "text-foreground",
                  )}
                >
                  {ret !== null
                    ? `${ret >= 0 ? "+" : ""}${ret.toFixed(2)}%`
                    : "-"}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CardSourceFooter>{t(sourceKey)}</CardSourceFooter>
    </Card>
  );
}
