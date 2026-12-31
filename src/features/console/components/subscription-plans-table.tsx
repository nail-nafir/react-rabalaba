/**
 * Admin list for subscription_plans — add / edit / toggle-active / delete. Drives
 * the public /subscription page. Terminal-style data table (columnDef +
 * useTable + skeleton loading) — same visual language as the
 * registered-users / journal-assets / access-codes tables.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { Plus, Pencil, RefreshCw } from "lucide-react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { ConsoleRowAction, StatusBadge } from "./console-row-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { SkeletonSubscriptionPlanRow } from "@/components/shared/skeleton-card";
import { useSubscriptionPlans } from "@/features/console/hooks/use-subscription-plans";
import { pickLocale } from "@/lib/localized";
import type { SubscriptionPlanRow } from "@/services/supabase/database.types";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { cn } from "@/lib/utils";
import { SubscriptionPlanDialog } from "./subscription-plan-dialog";
import { TIER_COLORS } from "@/constants/taxonomy/colors";
import { badgeClass } from "@/constants/taxonomy/palette";

export function SubscriptionPlansTable() {
  "use no memo";
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const {
    plans,
    isLoading,
    isError,
    refetch,
    toggleActive,
    removePlan,
  } = useSubscriptionPlans();
  const columns = useMemo<ColumnDef<DataTableFeatures, SubscriptionPlanRow>[]>(
    () => [
      {
        accessorKey: "name",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_plan")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="py-1">
            <div className="flex items-center gap-2 font-bold text-sm tracking-tight text-foreground">
              {pickLocale(row.original.name, lang, row.original.slug) as string}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "slug",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_tier")}
          </span>
        ),
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className="font-bold tracking-wider uppercase text-[10px] rounded-md bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground"
          >
            {row.original.slug}
          </Badge>
        ),
      },
      {
        accessorKey: "price",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_price")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-sm text-foreground">
            {pickLocale(row.original.price, lang, "—") as string}
          </span>
        ),
      },
      {
        accessorKey: "highlighted",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_highlight")}
          </span>
        ),
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={cn(
              "w-fit rounded-md text-[10px] font-bold uppercase tracking-wider",
              row.original.highlighted
                ? badgeClass(TIER_COLORS.A)
                : badgeClass(TIER_COLORS.C),
            )}
          >
            {row.original.highlighted
              ? t("console.billing.col_highlight")
              : t("common.no")}
          </Badge>
        ),
      },
      {
        accessorKey: "active",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_active")}
          </span>
        ),
        cell: ({ row }) => <StatusBadge active={row.original.active} />,
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => null,
        cell: ({ row }) => {
          const plan = row.original;
          const planName = pickLocale(plan.name, lang, plan.slug) as string;
          const action = plan.active ? "deactivate" : "activate";
          return (
            <div className="flex items-center justify-end gap-1">
              <ConsoleRowAction
                successKey="toasts.plan.status_success"
                errorKey="toasts.plan.status_error"
                action={action}
                title={t(`console.billing.${action}_title`, { name: planName })}
                description={t(`console.billing.plan_${action}_desc`)}
                onConfirm={() => toggleActive(plan.slug, !plan.active)}
              />
              <SubscriptionPlanDialog
                plan={plan}
                trigger={
                  <Button
                    variant="link"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-muted"
                    title={t("common.edit")}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                }
              />
              <ConsoleRowAction
                successKey="toasts.plan.delete_success"
                errorKey="toasts.plan.delete_error"
                action="delete"
                title={t("console.billing.plan_delete_title", { name: planName })}
                description={t("console.billing.plan_delete_desc", { name: planName })}
                onConfirm={() => removePlan(plan.slug)}
              />
            </div>
          );
        },
      },
    ],
    [t, lang, toggleActive, removePlan],
  );

  const { pagination, onPaginationChange } = useTablePagination(plans.length);
  const table = useAppTable({
    data: plans,
    columns,
    state: { pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.slug,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
            {t("console.billing.plans_title")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t("console.billing.plans_desc")}
          </p>
        </div>
        <SubscriptionPlanDialog
          trigger={
            <Button
              size="lg"
              className="font-bold text-xs cursor-pointer items-center gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only">
                {t("console.billing.add_plan_btn")}
              </span>
            </Button>
          }
        />
      </div>

      {/* Table */}
      <div className="rounded-md border overflow-hidden shadow-sm" aria-busy={isLoading}>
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
            {isLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <TableRow key={i} className="hover:bg-transparent">
                  <SkeletonSubscriptionPlanRow />
                </TableRow>
              ))
            ) : isError && plans.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length} className="h-32 text-center">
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
                  className="h-32 text-center"
                >
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Inbox aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>{t("console.billing.plans_empty_title")}</EmptyTitle>
                      <EmptyDescription>
                        {t("console.billing.plans_empty_desc")}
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
      <DataTablePagination
        table={table}
        hideWhenSinglePage
        className="pt-3 border-t border-border/60"
      />
    </div>
  );
}
