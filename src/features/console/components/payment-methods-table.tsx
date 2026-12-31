/**
 * Admin list for payment_methods — add / edit / toggle-active / delete. Drives
 * the PaymentDialog account list on /subscription. Terminal-style data table
 * (columnDef + useTable + skeleton loading) — same visual language as the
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
import { SkeletonPaymentMethodRow } from "@/components/shared/skeleton-card";
import { usePaymentMethods } from "@/features/console/hooks/use-payment-methods";
import type { PaymentMethodRow } from "@/services/supabase/database.types";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { PaymentMethodDialog } from "./payment-method-dialog";

export function PaymentMethodsTable() {
  "use no memo";
  const { t } = useTranslation();
  const {
    methods,
    isLoading,
    isError,
    refetch,
    toggleActive,
    removeMethod,
  } = usePaymentMethods();
  const columns = useMemo<ColumnDef<DataTableFeatures, PaymentMethodRow>[]>(
    () => [
      {
        accessorKey: "name",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_method")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="font-bold text-sm tracking-tight text-foreground">
            {row.original.name}
          </span>
        ),
      },
      {
        accessorKey: "category",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_category")}
          </span>
        ),
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className="font-bold tracking-wider uppercase text-[10px] rounded-md bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground"
          >
            {t(
              `console.billing.cat_${row.original.category}`,
              row.original.category,
            )}
          </Badge>
        ),
      },
      {
        accessorKey: "account_no",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.billing.col_account")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-sm text-foreground">
            {row.original.account_no}
          </span>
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
          const m = row.original;
          const action = m.active ? "deactivate" : "activate";
          return (
            <div className="flex items-center justify-end gap-1">
              <ConsoleRowAction
                successKey="toasts.payment_method.status_success"
                errorKey="toasts.payment_method.status_error"
                action={action}
                title={t(`console.billing.${action}_title`, { name: m.name })}
                description={t(`console.billing.method_${action}_desc`)}
                onConfirm={() => toggleActive(m.id, !m.active)}
              />
              <PaymentMethodDialog
                method={m}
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
                successKey="toasts.payment_method.delete_success"
                errorKey="toasts.payment_method.delete_error"
                action="delete"
                title={t("console.billing.method_delete_title", { name: m.name })}
                description={t("console.billing.method_delete_desc", { name: m.name })}
                onConfirm={() => removeMethod(m.id)}
              />
            </div>
          );
        },
      },
    ],
    [t, toggleActive, removeMethod],
  );

  const { pagination, onPaginationChange } = useTablePagination(methods.length);
  const table = useAppTable({
    data: methods,
    columns,
    state: { pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.id,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
            {t("console.billing.methods_title")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t("console.billing.methods_desc")}
          </p>
        </div>
        <PaymentMethodDialog
          trigger={
            <Button
              size="lg"
              className="font-bold text-xs cursor-pointer items-center gap-1.5 shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only">
                {t("console.billing.add_method_btn")}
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
                  <SkeletonPaymentMethodRow />
                </TableRow>
              ))
            ) : isError && methods.length === 0 ? (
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
                      <EmptyTitle>{t("console.billing.methods_empty_title")}</EmptyTitle>
                      <EmptyDescription>
                        {t("console.billing.methods_empty_desc")}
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
