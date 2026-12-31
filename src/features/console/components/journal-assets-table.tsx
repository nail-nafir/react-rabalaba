import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  Plus,
  Settings,
  RefreshCw,
} from "lucide-react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { ConsoleRowAction, StatusBadge } from "./console-row-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { AlertCircle, Inbox } from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { DataTablePagination } from "@/components/shared/data-table-pagination";
import { SkeletonJournalAssetRow } from "@/components/shared/skeleton-card";
import {
  FilterGroup,
  type FilterOption,
} from "@/components/shared/filter-group";
import { useJournalAssets } from "@/features/console/hooks/use-journal-assets";
import { useConsoleUsers } from "@/features/console/hooks/use-console-users";
import { useQueryClient } from "@tanstack/react-query";
import { useCachedMarketAsset, useMarketDataStatus } from "@/services/queries/use-market-data";
import type { JournalAssetRow } from "@/services/supabase/database.types";
import { ASSET_TYPE_OPTIONS } from "@/constants";
import type { AssetFilterType } from "@/types/asset";
import { formatDateNumeric, formatClock, formatPrice } from "@/lib/formatters";
import { PercentageChange } from "@/components/shared/percentage-change";
import { ConsoleTableHeader, ConsoleTableSearch, SortButton } from "./console-table-header";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { JournalAssetDialog } from "./journal-asset-dialog";

type StatusFilter = "all" | "active" | "inactive";
type SourceFilter = "all" | "admin" | "auto";

/** Manual and discovered symbols for the journal and premium screener. */
export function JournalAssetsTable() {
  "use no memo";
  const { t } = useTranslation();
  const {
    assets,
    isLoading,
    isFetching,
    isError,
    refetch,
    addAssets,
    toggleActive,
    removeAsset,
  } = useJournalAssets();
  const { users, isLoadingUsers, isFetchingUsers, refetchUsers } = useConsoleUsers();
  const queryClient = useQueryClient();
  const userMap = useMemo(
    () => new Map(users.map((user) => [user.user_id, user])),
    [users],
  );

  const symbols = useMemo(() => assets.map((asset) => asset.symbol), [assets]);
  const { isLoading: isMarketDataLoading, isFetching: isFetchingPrices } =
    useMarketDataStatus(symbols);
  // A retry for a symbol without cached data is also "loading". Once the list
  // has appeared, keep it mounted through retries and membership changes.
  const [hasShownList, setHasShownList] = useState(false);
  const isTableLoading =
    !hasShownList && (isLoading || isLoadingUsers || isMarketDataLoading);
  if (!hasShownList && !isTableLoading && !isError) setHasShownList(true);
  const activeCount = assets.filter((asset) => asset.active).length;
  const handleRefresh = () => {
    void Promise.all([
      refetch(),
      refetchUsers(),
      queryClient.refetchQueries({ queryKey: ["asset-data"], type: "active" }),
    ]);
  };

  // ── List filters ──
  const [search, setSearch] = useState("");
  const [assetFilter, setAssetFilter] = useState<AssetFilterType>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  // Default sorting based on date added (created_at) descending.
  const [sorting, setSorting] = useState<SortingState>([
    { id: "created_at", desc: true },
  ]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (assetFilter !== "all" && a.asset_type !== assetFilter) return false;
      if (statusFilter === "active" && !a.active) return false;
      if (statusFilter === "inactive" && a.active) return false;
      if (sourceFilter !== "all" && a.source !== sourceFilter) return false;
      if (
        q &&
        !a.symbol.toLowerCase().includes(q) &&
        !(a.name?.toLowerCase().includes(q) ?? false)
      )
        return false;
      return true;
    });
  }, [assets, assetFilter, statusFilter, sourceFilter, search]);

  // Asset-type tabs reuse the screener's taxonomy options (all + the 5 types).
  const assetOptions: FilterOption<AssetFilterType>[] = ASSET_TYPE_OPTIONS.map(
    (opt) => ({ value: opt.value, label: t(opt.labelKey) }),
  );
  const statusOptions: FilterOption<StatusFilter>[] = [
    { value: "all", label: t("console.status_all") },
    { value: "active", label: t("console.status_active") },
    { value: "inactive", label: t("console.status_inactive") },
  ];
  const sourceOptions: FilterOption<SourceFilter>[] = [
    { value: "all", label: t("console.source_all") },
    { value: "admin", label: t("console.source_admin") },
    { value: "auto", label: t("console.source_auto") },
  ];

  const columns = useMemo<ColumnDef<DataTableFeatures, JournalAssetRow>[]>(
    () => [
      {
        accessorKey: "created_at",
        header: ({ column }) => (
          <SortButton label={t("table.added")} column={column} />
        ),
        cell: ({ row }) => {
          const ts = Date.parse(row.original.created_at) / 1000;
          return (
            <div className="py-1">
              <div className="font-bold text-sm tracking-tight text-foreground">
                {formatDateNumeric(ts)}
              </div>
              <div className="text-xs text-muted-foreground">
                {formatClock(ts)}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "created_by",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.added_by")}
          </span>
        ),
        cell: ({ row }) => {
          // Auto-discovered rows have no human author — show the Auto badge
          // (reason in the tooltip) instead of an email.
          if (row.original.source === "auto") {
            const reason = row.original.discovery_reason;
            return (
              <div
                className="py-1"
                title={
                  reason
                    ? t("console.source_auto_tooltip", {
                        reason: t(`console.discovery_reason.${reason.replaceAll("-", "_")}`),
                      })
                    : undefined
                }
              >
                <div className="font-bold text-sm tracking-tight text-foreground uppercase">
                  {t("console.source_system")}
                </div>
                <div className="text-xs truncate max-w-50 text-muted-foreground">
                  {t("console.source_auto")}
                </div>
              </div>
            );
          }
          const userId = row.original.created_by;
          const userMeta = userId ? userMap.get(userId) : null;
          if (!userMeta) {
            return <span className="text-xs text-muted-foreground">—</span>;
          }
          const isOwner = userMeta?.is_owner ?? false;
          const roleLabel = isOwner
            ? t("console.owner_console_title")
            : t("console.source_admin");
          return (
            <div className="py-1">
              <div className="font-bold text-sm tracking-tight text-foreground uppercase">
                {roleLabel}
              </div>
              {userMeta?.email && (
                <div className="text-xs truncate max-w-50 text-muted-foreground">
                  {userMeta.email}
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
        cell: function AssetName({ row }) {
          const liveAsset = useCachedMarketAsset(row.original.symbol);
          const displayName = liveAsset?.name || row.original.name;
          return (
            <div className="py-1">
              <div className="font-bold text-sm tracking-tight text-foreground">
                {row.original.symbol}
              </div>
              {displayName && (
                <div className="text-xs truncate max-w-50 text-muted-foreground">
                  {displayName}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "asset_type",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.type")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.asset_type
              ? t(`common.asset_types.${row.original.asset_type.replaceAll("-", "_")}`)
              : "—"}
          </span>
        ),
      },
      {
        id: "live_price",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.price")}
          </span>
        ),
        cell: function AssetPrice({ row }) {
          const liveAsset = useCachedMarketAsset(row.original.symbol);
          if (!liveAsset || liveAsset.price === undefined) {
            return <span className="text-xs text-muted-foreground">—</span>;
          }
          return (
            <span className="font-semibold text-sm text-foreground">
              {formatPrice(liveAsset.price, liveAsset.assetType)}
            </span>
          );
        },
      },
      {
        id: "live_change",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.change")}
          </span>
        ),
        cell: function AssetChange({ row }) {
          const liveAsset = useCachedMarketAsset(row.original.symbol);
          if (!liveAsset || liveAsset.changePercent === undefined) {
            return <span className="text-xs text-muted-foreground">—</span>;
          }
          return <PercentageChange value={liveAsset.changePercent} />;
        },
      },
      {
        accessorKey: "active",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.status")}
          </span>
        ),
        cell: ({ row }) => <StatusBadge active={row.original.active} />,
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => null,
        cell: ({ row }) => {
          const { symbol, active, source } = row.original;
          const action = active ? "deactivate" : "activate";
          return (
            <div className="flex items-center justify-end gap-1">
              <ConsoleRowAction
                successKey="toasts.journal_asset.status_success"
                errorKey="toasts.journal_asset.status_error"
                action={action}
                title={t(`console.${action}_confirm_title`, { symbol })}
                description={t(`console.${action}_confirm_desc`, { symbol })}
                onConfirm={() => toggleActive(symbol, !active)}
              />
              <ConsoleRowAction
                successKey="toasts.journal_asset.delete_success"
                errorKey="toasts.journal_asset.delete_error"
                action="delete"
                title={t("console.delete_confirm_title", { symbol })}
                description={t(
                  source === "auto" ? "console.delete_confirm_desc_auto" : "console.delete_confirm_desc",
                  { symbol },
                )}
                onConfirm={() => removeAsset(symbol)}
              />
            </div>
          );
        },
      },
    ],
    [t, toggleActive, removeAsset, userMap],
  );

  const { pagination, onPaginationChange } = useTablePagination(
    filtered.length,
    JSON.stringify([assetFilter, statusFilter, sourceFilter, search, sorting]),
  );
  const table = useAppTable({
    data: filtered,
    columns,
    state: { sorting, pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.symbol,
    onSortingChange: setSorting,
  });

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <ConsoleTableHeader
          title={t("console.asset_list_title")}
          count={`${activeCount} ${t("console.status_active").toLowerCase()} / ${assets.length} ${t("market.assets_found")}`}
          isLoading={isTableLoading}
          isRefreshing={isFetching || isFetchingUsers || isFetchingPrices}
          onRefresh={handleRefresh}
        />
        {/* Toolbar */}
        <div className="space-y-3">
          {/* Row 1: Filters */}
          <div className="flex items-center gap-2 min-w-0">
            <FilterGroup
              aria-label={t("table.type")}
              value={assetFilter}
              options={assetOptions}
              onChange={setAssetFilter}
              className="flex-1 md:flex-none shrink-0 min-w-0 sm:w-fit"
            />

            <Separator orientation="vertical" className="mx-1 h-8" />

            <FilterGroup
              aria-label={t("console.status_all")}
              value={statusFilter}
              options={statusOptions}
              onChange={setStatusFilter}
              variant="select"
              className="flex-1 sm:flex-none"
            />

            <FilterGroup
              aria-label={t("console.source_all")}
              value={sourceFilter}
              options={sourceOptions}
              onChange={setSourceFilter}
              variant="select"
              className="flex-1 sm:flex-none"
            />
          </div>

          {/* Row 2: Search + actions */}
          <div className="flex items-center gap-2">
            <ConsoleTableSearch
              placeholder={t("market.search_placeholder")}
              onSearch={setSearch}
            />

            <Separator orientation="vertical" className="mx-1 h-8" />

            <Link
              to="/console/settings?tab=selection"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight shrink-0",
              )}
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only">
                {t("console.settings_btn")}
              </span>
            </Link>

            <JournalAssetDialog
              symbols={symbols}
              addAssets={addAssets}
              trigger={
                <Button
                  size="lg"
                  className="font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="sr-only sm:not-sr-only">
                    {t("console.add_asset_btn")}
                  </span>
                </Button>
              }
            />
          </div>
        </div>

        {/* Table */}
        <div
          className="rounded-md border overflow-hidden shadow-sm"
          aria-busy={isTableLoading}
        >
          <Table>
            <TableHeader className="bg-muted">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent">
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {isTableLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i} className="hover:bg-transparent">
                    <SkeletonJournalAssetRow />
                  </TableRow>
                ))
              ) : isError && assets.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columns.length} className="h-40 text-center">
                    <Empty role="alert">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <AlertCircle aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>{t("common.load_error_title")}</EmptyTitle>
                        <EmptyDescription>
                          {t("common.load_error_description")}
                        </EmptyDescription>
                      </EmptyHeader>
                      <EmptyContent>
                        <Button
                          size="lg"
                          onClick={() => void refetch()}
                        >
                          <RefreshCw data-icon="inline-start" />
                          {t("common.retry")}
                        </Button>
                      </EmptyContent>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : table.getRowModel().rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={columns.length}
                    className="h-40 text-center"
                  >
                    <Empty>
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Inbox aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>{t("console.empty_title")}</EmptyTitle>
                        <EmptyDescription>
                          {search ||
                          assetFilter !== "all" ||
                          statusFilter !== "all" ||
                          sourceFilter !== "all"
                            ? t("console.empty_filter_desc")
                            : t("console.empty_desc")}
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getAllCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {!isTableLoading && (
          <DataTablePagination
            table={table}
            className="pt-3 border-t border-border/60"
          />
        )}
      </div>
    </div>
  );
}
