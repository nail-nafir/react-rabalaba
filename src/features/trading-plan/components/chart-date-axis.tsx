import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { NormalizedYahooCandle } from "@/core/market/candles";
import { chartDateTicks } from "../model/trade-setup-model";

interface ChartDateAxisProps {
  view: readonly NormalizedYahooCandle[];
  previousTimestamp?: number;
  slot: number;
  xAt: (index: number) => number;
  top: number;
  bottom: number;
  showGrid?: boolean;
  crosshair: { dateStr: string; timeCx: number; timeW: number } | null;
}

export function ChartDateAxis({
  view,
  previousTimestamp,
  slot,
  xAt,
  top,
  bottom,
  showGrid = true,
  crosshair,
}: ChartDateAxisProps) {
  const { i18n } = useTranslation();
  const ticks = useMemo(
    () => chartDateTicks(view, previousTimestamp, slot, i18n.language),
    [view, previousTimestamp, slot, i18n.language],
  );

  return ticks.map(({ index, label }) => {
    const cx = xAt(index);
    // Reserve space for the hovered date and time while the grid slides underneath.
    const hidden =
      crosshair &&
      (label === crosshair.dateStr ||
        (cx + label.length * 6.5 + 6 > crosshair.timeCx - crosshair.timeW / 2 &&
          cx < crosshair.timeCx + crosshair.timeW / 2));
    return (
      <g key={label}>
        {showGrid && (
          <line
            x1={cx}
            y1={top}
            x2={cx}
            y2={bottom}
            className="stroke-border"
            strokeWidth={1}
            strokeDasharray="2 3"
            opacity={0.35}
          />
        )}
        {!hidden && (
          <text
            x={cx}
            y={bottom + 12}
            textAnchor="start"
            className="fill-muted-foreground"
            fontSize={10.5}
          >
            {label}
          </text>
        )}
      </g>
    );
  });
}
