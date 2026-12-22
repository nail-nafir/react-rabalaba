import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import type { MarketResearchContext, TerminalResearchContext } from "../terminal-context";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AssistantSetupChart } from "@/features/chat/components/assistant-setup-chart";
import {
  buildChartData,
  buildSetupChartModel,
  type ChartSpec,
} from "@/features/chat/chart-model";

export default function AssistantChart({
  spec,
  terminalContext,
  marketContexts,
}: {
  spec: ChartSpec | null;
  terminalContext: TerminalResearchContext | null;
  marketContexts: MarketResearchContext[];
}) {
  const { t } = useTranslation();
  const unavailable = (
    <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
      {t("chat.chart_unavailable")}
    </div>
  );
  if (!spec) return unavailable;
  if (spec.type === "setup") {
    const setup = buildSetupChartModel(
      spec.symbols[0],
      terminalContext,
      marketContexts,
    );
    return setup ? <AssistantSetupChart model={setup} /> : unavailable;
  }
  const model = buildChartData(spec, terminalContext, marketContexts);
  if (!model) return unavailable;

  const title =
    spec.type === "price" ? t("chat.chart_price") : t("chat.chart_relative");
  const colors = [
    "var(--color-chart-1)",
    "var(--color-chart-2)",
    "var(--color-chart-3)",
  ];
  const formatter = (value: number) =>
    spec.type === "relativePerformance"
      ? `${value > 0 ? "+" : ""}${value.toFixed(1)}%`
      : new Intl.NumberFormat(undefined, {
          maximumSignificantDigits: 6,
        }).format(value);

  return (
    <figure className="min-w-0 overflow-hidden rounded-lg border border-border bg-background/50 p-3">
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
        <span>{title}</span>
        {model.stale ? (
          <Badge
            variant="outline"
            className="border-amber-500/30 text-amber-800 dark:text-amber-300"
          >
            {t("chat.stale_data")}
          </Badge>
        ) : null}
      </figcaption>
      <div
        className="h-44 min-w-0 sm:h-52"
        role="img"
        aria-label={`${title}: ${spec.symbols.join(", ")}`}
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={model.data} accessibilityLayer>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="var(--border)"
              vertical={false}
            />
            <XAxis
              dataKey="time"
              minTickGap={28}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
            />
            <YAxis
              width={48}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              tickFormatter={(value) => formatter(Number(value))}
            />
            <Tooltip
              formatter={(value) => formatter(Number(value))}
              labelFormatter={(_, payload) =>
                String(payload?.[0]?.payload?.time ?? "")
              }
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            {model.assets.map((asset, index) => (
              <Line
                key={asset.symbol}
                type="monotone"
                dataKey={asset.symbol}
                name={asset.symbol}
                stroke={colors[index % colors.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {model.assets.map((asset, index) => (
          <span key={asset.symbol} className="inline-flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: colors[index % colors.length] }}
            />
            {asset.symbol}
          </span>
        ))}
      </div>
      <p className="sr-only">
        {model.assets
          .map((asset) => {
            const candle = asset.recentCandles.at(-1);
            return `${asset.symbol}: ${candle?.close ?? ""}`;
          })
          .join(". ")}
      </p>
    </figure>
  );
}
