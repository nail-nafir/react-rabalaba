import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  flexRender,
  type ColumnDef,
  type SortingState,
  type Column,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  X,
  RefreshCw,
  LogIn,
  LogOut,
  Hourglass,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMarketData } from "@/services/queries/use-market-data";
import {
  buildTradeWinrateSnapshots,
  computePnl,
  deriveFollowProgress,
  tradeOutcomeBucket,
  type FollowedTrade,
  type FollowProgress,
  type FollowSignal,
  type LifecycleStatus,
  type TradeWinrateSnapshot,
  LIFECYCLE_STATUSES,
  FOLLOW_SIGNALS,
} from "@/core/trade/follow-trade-model";
import { LifecycleBadge, TpProgress } from "./follow-status";
import {
  formatPrice,
  formatRatio,
  formatDayMonth,
  formatClock,
} from "@/lib/formatters";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebounce } from "@/hooks/use-debounce";
import { useDialogParam } from "@/hooks/use-dialog-param";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { Separator } from "@/components/ui/separator";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { DataTablePagination } from "@/components/shared/data-table-pagination";
import { SkeletonFollowHistoryRow } from "@/components/shared/skeleton-card";
import { StrengthBar } from "@/components/charts/strength-bar";
import { SuccessRateBar } from "@/components/charts/success-rate-bar";
import {
  FilterGroup,
  type FilterOption,
} from "@/components/shared/filter-group";
import {
  SIGNAL_COLORS,
  TIER_COLORS,
  SIGNAL_LABEL_KEYS,
  LIFECYCLE_LABEL_KEYS,
  ASSET_TYPE_OPTIONS,
  PALETTE,
  PNL_FILTERS,
  PNL_FILTER_LABEL_KEYS,
  type PnlFilter,
} from "@/constants";
import type { AssetFilterType } from "@/types/asset";
import { cn } from "@/lib/utils";
import { buildLiveProgressByTradeId } from "../model/live-progress";

const BADGE_CLASS = "font-bold tracking-wider uppercase text-[10px] rounded-md";

// Filter unions = the taxonomy value + the UI-only "all" sentinel. `PnlFilter`
// already bakes in "all" (it's purely a UI grouping), so it comes straight from
// the taxonomy.
type DirFilter = "all" | FollowSignal;
type LifecycleFilter = "all" | LifecycleStatus;

/** PnL filters that only make sense for CLOSED trades — an open position hasn't
 *  stopped out or reversal-closed yet, so picking one of these forces lifecycle
 *  off "open" (and vice-versa). */
const CLOSED_ONLY_PNL: PnlFilter[] = [
  "sl",
  "breakeven",
  "reversal_profit",
  "reversal_loss",
];

const RIGHT_ALIGNED_JOURNAL_COLS = new Set(["lastPrice", "pnl"]);

function SortIcon({
  column,
}: {
  column: Column<DataTableFeatures, FollowedTrade, unknown>;
}) {
  const isSorted = column.getIsSorted();
  if (isSorted === "asc")
    return <ArrowUp className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
  if (isSorted === "desc")
    return <ArrowDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
  return <ArrowUpDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />;
}

function SortButton({
  label,
  column,
  tooltip,
  align = "left",
}: {
  label: string;
  column: Column<DataTableFeatures, FollowedTrade, unknown>;
  tooltip?: string;
  align?: "left" | "right";
}) {
  const btn = (
    <Button
      type="button"
      variant="link"
      aria-description="Sortable"
      onClick={() => column.toggleSorting()}
      className={cn(
        "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors p-0 hover:no-underline h-auto cursor-pointer",
        align === "right" && "ml-auto",
      )}
    >
      {label} <SortIcon column={column} />
    </Button>
  );
  return tooltip ? (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side="top">{tooltip}</TooltipContent>
    </Tooltip>
  ) : (
    btn
  );
}

interface FollowHistoryTableProps {
  openTrades: FollowedTrade[];
  history: FollowedTrade[];
  isLoading: boolean;
  isFetching: boolean;
  onRefresh: () => void;
}

export function FollowHistoryTable({
  openTrades,
  history,
  isLoading,
  isFetching,
  onRefresh,
}: FollowHistoryTableProps) {
  "use no memo";
  const { t, i18n } = useTranslation();
  const { open: openTrade } = useDialogParam("trade");
  // Live prices for open ("running") trades so their P/L updates each refetch.
  // Kept in a ref so the (memoized) column defs read fresh prices WITHOUT being
  // recreated every render — that churn is what made recharts hang earlier.
  const openSymbols = useMemo(
    () => [...new Set(openTrades.map((tr) => tr.symbol))],
    [openTrades],
  );
  const { data: liveAssets } = useMarketData(openSymbols);
  const livePriceRef = useRef<Record<string, number>>({});
  livePriceRef.current = Object.fromEntries(
    (liveAssets ?? []).map((a) => [a.symbol, a.price]),
  );

  // Live TP/SL milestone per OPEN trade, replayed off the same fetched candles
  // with the cron-persisted milestone as its monotonic floor. Kept in a ref so
  // the memoized column defs read fresh progress WITHOUT being recreated each
  // render — same reason as prices.
  const progressByTradeId = useMemo(
    () => buildLiveProgressByTradeId(openTrades, liveAssets ?? []),
    [openTrades, liveAssets],
  );
  const progressRef = useRef<Record<string, FollowProgress>>({});
  progressRef.current = progressByTradeId;

  // Historical win rate snapshot at each trade's point in time, stored in a ref
  // so memoized column defs stay stable across refetches.
  const winrateByTradeId = useMemo(
    () => buildTradeWinrateSnapshots([...openTrades, ...history]),
    [openTrades, history],
  );
  const winrateRef = useRef<Record<string, TradeWinrateSnapshot>>({});
  winrateRef.current = winrateByTradeId;

  const [sorting, setSorting] = useState<SortingState>([
    { id: "date", desc: true },
  ]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 100);
  const [assetFilter, setAssetFilter] = useState<AssetFilterType>("all");
  const [dirFilter, setDirFilter] = useState<DirFilter>("all");
  const [lifecycleFilter, setLifecycleFilter] =
    useState<LifecycleFilter>("all");
  const [pnlFilter, setPnlFilter] = useState<PnlFilter>("all");

  const handleLifecycleChange = (val: LifecycleFilter) => {
    setLifecycleFilter(val);
    if (val === "open" && CLOSED_ONLY_PNL.includes(pnlFilter)) {
      setPnlFilter("all");
    }
  };

  const handlePnlChange = (val: PnlFilter) => {
    setPnlFilter(val);
    if (CLOSED_ONLY_PNL.includes(val) && lifecycleFilter === "open") {
      setLifecycleFilter("all");
    }
  };

  // One table = every trade. Open ("open") rows on top, then closed history.
  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return [...openTrades, ...history].filter((tr) => {
      if (assetFilter !== "all" && tr.assetType !== assetFilter) return false;
      if (dirFilter !== "all" && tr.signal !== dirFilter) return false;
      // Lifecycle (open/closed) and PnL/Laba-Rugi (terminal close reason) are two
      // independent axes — mirrors the table's lifecycle badge + TP/SL stepper.
      if (lifecycleFilter === "open" && tr.status !== "open") return false;
      if (lifecycleFilter === "closed" && tr.status === "open") return false;
      if (pnlFilter !== "all") {
        const progress =
          tr.status === "open"
            ? (progressByTradeId[tr.id] ??
              deriveFollowProgress(tr, tr.entryPrice))
            : deriveFollowProgress(tr, tr.closePrice ?? tr.entryPrice);

        if (tr.status === "open") {
          if (pnlFilter !== "tp" || progress.tpReached === 0) return false;
        } else if (tradeOutcomeBucket(tr) !== pnlFilter) {
          return false;
        }
      }

      if (
        q &&
        !tr.symbol.toLowerCase().includes(q) &&
        !tr.name.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
    // liveAssets dep: re-run so open trades re-classify as live prices refresh.
  }, [
    openTrades,
    history,
    debouncedSearch,
    assetFilter,
    dirFilter,
    lifecycleFilter,
    pnlFilter,
    progressByTradeId,
  ]);

  const dirOptions: FilterOption<DirFilter>[] = [
    { value: "all", label: t("common.signals.all") },
    ...FOLLOW_SIGNALS.map((signal) => ({
      value: signal,
      label: t(SIGNAL_LABEL_KEYS[signal]),
    })),
  ];
  const lifecycleOptions: FilterOption<LifecycleFilter>[] = [
    { value: "all", label: t("journal.filter_all_status") },
    ...LIFECYCLE_STATUSES.map((status) => ({
      value: status,
      label: t(LIFECYCLE_LABEL_KEYS[status]),
    })),
  ];
  const pnlOptions: FilterOption<PnlFilter>[] = PNL_FILTERS.map((value) => ({
    value,
    label: t(PNL_FILTER_LABEL_KEYS[value]),
  }));
  const assetOptions: FilterOption<AssetFilterType>[] = ASSET_TYPE_OPTIONS.map(
    (opt) => ({
      value: opt.value,
      label: t(opt.labelKey),
    }),
  );

  const activeLifecycleOptions = CLOSED_ONLY_PNL.includes(pnlFilter)
    ? lifecycleOptions.filter((opt) => opt.value !== "open")
    : lifecycleOptions;

  const activePnlOptions =
    lifecycleFilter === "open"
      ? pnlOptions.filter((opt) => opt.value === "all" || opt.value === "tp")
      : pnlOptions;

  const columns = useMemo<ColumnDef<DataTableFeatures, FollowedTrade>[]>(
    () => [
      {
        id: "date",
        // Sort by closedAt descending — open trades float to top, closed trades sort newest to oldest.
        accessorFn: (tr) => tr.closedAt ?? Infinity,
        header: ({ column }) => (
          <SortButton
            label={t("journal.col_date")}
            column={column}
            tooltip={t("journal.col_date_methodology")}
          />
        ),
        cell: ({ row }) => {
          const tr = row.original;
          const entrySec = tr.followedAt / 1000;
          const closeSec =
            tr.closedAt != null ? (tr.closedAt as number) / 1000 : null;
          const nowSec = Date.now() / 1000;

          return (
            <div className="py-1 flex flex-col items-start text-xs gap-1 leading-none tabular-nums">
              {/* Row 1: entry date */}
              <div className="text-foreground flex items-center gap-1 font-medium">
                <LogIn
                  className="h-3 w-3 text-foreground shrink-0"
                  aria-hidden="true"
                />
                <span>{formatDayMonth(entrySec, i18n.language)}</span>
                <span className="text-muted-foreground/40">•</span>
                <span className="text-[10px] font-normal text-muted-foreground/75">
                  {formatClock(entrySec)}
                </span>
              </div>

              {/* Row 2: close date or live now (amber) */}
              {closeSec != null ? (
                <div className="text-muted-foreground flex items-center gap-1 font-medium">
                  <LogOut
                    className="h-3 w-3 text-muted-foreground shrink-0"
                    aria-hidden="true"
                  />
                  <span>{formatDayMonth(closeSec, i18n.language)}</span>
                  <span className="text-muted-foreground/40">•</span>
                  <span className="text-[10px] font-normal opacity-75">
                    {formatClock(closeSec)}
                  </span>
                </div>
              ) : (
                <div className="text-amber-400 flex items-center gap-1 font-medium">
                  <Hourglass
                    className="h-3 w-3 text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{formatDayMonth(nowSec, i18n.language)}</span>
                  <span className="text-amber-500/40">•</span>
                  <span className="text-[10px] font-normal opacity-75">
                    {formatClock(nowSec)}
                  </span>
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "symbol",
        header: ({ column }) => (
          <SortButton label={t("table.symbol")} column={column} />
        ),
        cell: ({ row }) => {
          const assetTypeLabel = t(
            `common.asset_types.${row.original.assetType.replaceAll("-", "_")}`,
          );
          return (
            <div className="py-1">
              <div className="font-bold text-sm tracking-tight text-foreground">
                {row.original.symbol}
              </div>
              <div className="text-xs truncate max-w-32 xl:max-w-44 text-muted-foreground">
                {row.original.name} · {assetTypeLabel}
              </div>
            </div>
          );
        },
      },
      {
        id: "lastPrice",
        accessorFn: (tr) =>
          tr.status === "open"
            ? (livePriceRef.current[tr.symbol] ?? 0)
            : (tr.closePrice ?? 0),
        header: ({ column }) => (
          <SortButton
            label={t("table.price")}
            column={column}
            tooltip={t("table.price_methodology")}
            align="right"
          />
        ),
        cell: ({ row }) => {
          const tr = row.original;
          const isClosed = tr.status !== "open" && tr.closePrice != null;
          const livePrice = livePriceRef.current[tr.symbol];

          // Row 2 value: close price if done, live price if open.
          const secondPrice = isClosed ? tr.closePrice : livePrice;

          let secondColor = "text-muted-foreground";
          if (!isClosed && secondPrice != null) {
            const { pct } = computePnl(tr, secondPrice);
            secondColor =
              pct > 0
                ? "text-emerald-400"
                : pct < 0
                  ? "text-rose-400"
                  : "text-foreground";
          }

          return (
            <div className="py-1 flex flex-col items-end text-xs gap-1 leading-none tabular-nums">
              {/* Row 1: entry price */}
              <div className="text-foreground flex items-center justify-end gap-1 font-medium">
                <span>{formatPrice(tr.entryPrice, tr.assetType)}</span>
                <LogIn
                  className="h-3 w-3 text-foreground shrink-0"
                  aria-hidden="true"
                />
              </div>

              {/* Row 2: close or live price */}
              <div
                className={cn(
                  "flex items-center justify-end gap-1 font-medium",
                  secondColor,
                )}
              >
                <span>
                  {secondPrice != null
                    ? formatPrice(secondPrice, tr.assetType)
                    : "-"}
                </span>
                {isClosed ? (
                  <LogOut
                    className={cn("h-3 w-3 shrink-0", secondColor)}
                    aria-hidden="true"
                  />
                ) : (
                  <Hourglass
                    className={cn("h-3 w-3 shrink-0", secondColor)}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "signal",
        header: ({ column }) => (
          <SortButton label={t("table.signal")} column={column} />
        ),
        cell: ({ row }) => {
          const c = SIGNAL_COLORS[row.original.signal];
          return (
            <div className="py-1">
              <Badge
                variant="outline"
                className={cn(BADGE_CLASS, c.bg, c.text, c.border)}
              >
                {t(SIGNAL_LABEL_KEYS[row.original.signal])}
              </Badge>
            </div>
          );
        },
      },
      {
        id: "strength",
        accessorFn: (tr) => tr.strengthAtEntry,
        sortDescFirst: true,
        header: ({ column }) => (
          <SortButton label={t("table.strength")} column={column} />
        ),
        cell: ({ row }) => {
          const grade = row.original.grade;
          const gc = grade ? TIER_COLORS[grade] : null;
          return (
            <div className="flex items-center gap-1.5 py-1 tabular-nums">
              <StrengthBar
                value={row.original.strengthAtEntry}
                barWidth="w-12 xl:w-14"
                className="gap-1.5 [&>span]:w-8 [&>span]:text-right"
              />
              {grade && gc && (
                <Badge
                  variant="outline"
                  className={cn(
                    "min-w-5 justify-center rounded-md px-1.5 text-[10px] font-bold",
                    gc.border,
                    gc.bg,
                    gc.text,
                  )}
                >
                  {grade}
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        // Historical win rate snapshot for this exact trade row.
        id: "successrate",
        accessorFn: (tr) => {
          const s = winrateRef.current[tr.id];
          return s && s.total > 0 ? s.wins / s.total : undefined;
        },
        sortUndefined: "last",
        header: ({ column }) => (
          <SortButton
            label={t("journal.col_successrate")}
            column={column}
            tooltip={t("journal.col_successrate_methodology")}
          />
        ),
        cell: ({ row }) => {
          const s = winrateRef.current[row.original.id];
          return (
            <div className="py-1 tabular-nums">
              <SuccessRateBar
                wins={s?.wins ?? 0}
                total={s?.total ?? 0}
                barWidth="w-12 xl:w-14"
              />
            </div>
          );
        },
      },
      {
        id: "pnl",
        accessorFn: (tr) => {
          const price =
            tr.status === "open"
              ? livePriceRef.current[tr.symbol]
              : (tr.closePrice ?? tr.entryPrice);
          return price == null ? 0 : computePnl(tr, price).pct;
        },
        header: ({ column }) => (
          <SortButton
            label={t("journal.col_pnl")}
            column={column}
            tooltip={t("journal.col_pnl_methodology")}
            align="right"
          />
        ),
        cell: ({ row }) => {
          const tr = row.original;
          const price =
            tr.status === "open"
              ? livePriceRef.current[tr.symbol]
              : (tr.closePrice ?? tr.entryPrice);
          if (price == null) {
            return <span className="text-muted-foreground">-</span>;
          }
          const { pct, r } = computePnl(tr, price);
          const pnlTone = r > 0 ? "profit" : r < 0 ? "loss" : "flat";
          const pnlColor =
            pnlTone === "profit"
              ? PALETTE.positive.textStrong
              : pnlTone === "loss"
                ? PALETTE.negative.textStrong
                : PALETTE.neutral.textStrong;
          const progress =
            tr.status === "open"
              ? (progressRef.current[tr.id] ??
                deriveFollowProgress(tr, tr.entryPrice))
              : deriveFollowProgress(tr, tr.closePrice ?? tr.entryPrice);
          return (
            <div className="py-1 flex flex-col items-end gap-1 leading-none tabular-nums">
              <div className="flex items-baseline justify-end gap-1">
                <span
                  className={cn(
                    "text-sm font-bold tracking-tight leading-none",
                    pnlColor,
                  )}
                >
                  {pct >= 0 ? "+" : ""}
                  {pct.toFixed(2)}%
                </span>
                <span className={cn("opacity-40", pnlColor)}>•</span>
                <span
                  className={cn(
                    "text-[10px] leading-none",
                    pnlTone === "profit"
                      ? "text-emerald-600/70 dark:text-emerald-400/70"
                      : pnlTone === "loss"
                        ? "text-rose-600/70 dark:text-rose-400/70"
                        : "text-muted-foreground",
                  )}
                >
                  {r >= 0 ? "+" : ""}
                  {formatRatio(r)}R
                </span>
              </div>
              <TpProgress
                reached={progress.tpReached}
                secured={progress.tpSecured}
                total={progress.tpTotal}
                runner={progress.runner}
                exitReason={progress.exitReason}
                pnlTone={pnlTone}
                isClosed={tr.status !== "open"}
              />
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.status")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="py-1">
            <LifecycleBadge open={row.original.status === "open"} />
          </div>
        ),
      },
    ],
    [t, i18n.language],
  );

  const { pagination, onPaginationChange } = useTablePagination(
    filtered.length,
    JSON.stringify([
      assetFilter,
      dirFilter,
      lifecycleFilter,
      pnlFilter,
      debouncedSearch,
      sorting,
    ]),
  );
  const table = useAppTable({
    data: filtered,
    columns,
    state: { sorting, pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.id,
    onSortingChange: setSorting,
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2
            id="journal-transactions-heading"
            className="text-sm font-semibold text-foreground uppercase tracking-wider"
          >
            {t("journal.transactions")}
          </h2>
          <Button
            variant="link"
            size="icon"
            onClick={onRefresh}
            disabled={isFetching}
            title={t("journal.refresh")}
            aria-label={t("journal.refresh")}
            className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer"
          >
            <RefreshCw
              className={cn("h-4 w-4", isFetching && "animate-spin")}
            />
          </Button>
        </div>
        <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest shrink-0">
          {filtered.length} {t("journal.transactions")}
        </div>
      </div>

      {/* Filters — asset tab and the dropdowns share one row */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Asset type — segmented tabs, like the market screener */}
        <FilterGroup
          value={assetFilter}
          aria-label={t("table.type")}
          options={assetOptions}
          onChange={(v) => setAssetFilter(v as AssetFilterType)}
          className="flex-1 sm:flex-none"
        />
        <Separator orientation="vertical" className="mx-1" />
        <FilterGroup
          value={dirFilter}
          aria-label={t("table.signal")}
          options={dirOptions}
          onChange={(v) => setDirFilter(v as DirFilter)}
          variant="select"
          className="flex-1 sm:flex-none"
        />
        <FilterGroup
          value={lifecycleFilter}
          aria-label={t("journal.filter_all_status")}
          options={activeLifecycleOptions}
          onChange={(v) => handleLifecycleChange(v as LifecycleFilter)}
          variant="select"
          className="flex-1 sm:flex-none"
        />
        <FilterGroup
          value={pnlFilter}
          aria-label={t("journal.filter_all_pnl")}
          options={activePnlOptions}
          onChange={(v) => handlePnlChange(v as PnlFilter)}
          variant="select"
          className="flex-1 sm:flex-none"
        />
      </div>

      {/* Search */}
      <div className="relative group">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground group-focus-within:text-primary transition-colors" />
        <Input
          type="text"
          placeholder={t("market.search_placeholder")}
          aria-label={t("market.search_placeholder")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 pr-9 h-9 text-sm focus:ring-primary/20 transition-all shadow-sm"
        />
        {search && (
          <button
            aria-label={t("common.clear_search")}
            type="button"
            onClick={() => setSearch("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Table */}
      <div
        role="region"
        aria-labelledby="journal-transactions-heading"
        tabIndex={0}
        className="rounded-md border overflow-x-auto shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&>[data-slot=table-container]]:overflow-visible"
      >
        <Table className="md:max-xl:[&_th]:px-1.5 md:max-xl:[&_td]:px-1.5">
          <TableHeader className="bg-muted">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const ariaSort =
                    sorted === "asc"
                      ? "ascending"
                      : sorted === "desc"
                        ? "descending"
                        : undefined;
                  const isRight = RIGHT_ALIGNED_JOURNAL_COLS.has(
                    header.column.id,
                  );
                  const isSticky = header.column.id === "symbol";
                  return (
                    <TableHead
                      key={header.id}
                      scope="col"
                      aria-sort={ariaSort}
                      className={cn(
                        isRight && "text-right",
                        isSticky &&
                          "max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-muted",
                      )}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 10 }).map((_, i) => (
                <TableRow key={i} className="h-15 hover:bg-transparent">
                  <SkeletonFollowHistoryRow />
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns.length}
                  className="h-48 text-center"
                >
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Hourglass aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>{t("journal.no_history_title")}</EmptyTitle>
                      <EmptyDescription>
                        {t("journal.no_history")}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              // The detail dialog lives once in the journal page, keyed by
              // ?trade=<id>, so a row only writes the URL.
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="group/row cursor-pointer hover:bg-muted/50 active:bg-muted/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  role="button"
                  tabIndex={0}
                  aria-label={`${t("journal.view_detail")} ${row.original.symbol}`}
                  onClick={() => openTrade(row.original.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openTrade(row.original.id);
                    }
                  }}
                >
                  {row.getAllCells().map((cell) => {
                    const isRight = RIGHT_ALIGNED_JOURNAL_COLS.has(
                      cell.column.id,
                    );
                    const isSticky = cell.column.id === "symbol";
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          isRight && "text-right",
                          isSticky &&
                            "max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-background max-md:group-hover/row:bg-muted",
                        )}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <DataTablePagination table={table} />
    </div>
  );
}
