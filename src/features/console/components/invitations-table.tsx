/**
 * Admin list for invitations — mint, copy the shareable /invite/:code link,
 * and revoke/un-revoke. Reads via the admin RPCs in
 * 20260625000003_invitations.sql. Terminal-style data table (columnDef +
 * useTable + skeleton loading) — same visual language as the access-codes table.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { RefreshCw } from "lucide-react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { ConsoleRowAction, StatusBadge } from "./console-row-actions";
import { CopyInvitationButton } from "./copy-invitation-button";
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
import { SkeletonInvitationRow } from "@/components/shared/skeleton-card";
import { useConsoleInvitations } from "@/features/console/hooks/use-console-invitations";
import type { InvitationRow } from "@/services/supabase/database.types";
import { formatDateNumeric, formatClock } from "@/lib/formatters";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { cn } from "@/lib/utils";

function formatTs(iso: string | null): { date: string; time: string } | null {
  if (!iso) return null;
  const ts = Date.parse(iso) / 1000;
  if (!Number.isFinite(ts)) return null;
  return { date: formatDateNumeric(ts), time: formatClock(ts) };
}

export function InvitationsTable() {
  "use no memo";
  const { t } = useTranslation();
  const {
    invitations,
    isLoading,
    isError,
    refetch,
    revokeInvitation,
    deleteInvitation,
  } = useConsoleInvitations();
  const [origin] = useState(() =>
    typeof window !== "undefined" ? window.location.origin : "",
  );

  const columns = useMemo<ColumnDef<DataTableFeatures, InvitationRow>[]>(
    () => [
      {
        accessorKey: "code",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.invitations.col_invite")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="py-1">
            <div className="font-bold text-sm tracking-tight text-foreground">
              {row.original.code}
            </div>
            {row.original.recipient_label && (
              <div className="text-xs text-muted-foreground mt-0.5">
                {row.original.recipient_label}
              </div>
            )}
          </div>
        ),
      },
      {
        accessorKey: "kind",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.invitations.col_type")}
          </span>
        ),
        cell: ({ row }) => {
          const inv = row.original;
          const isTrial = inv.kind === "trial";
          return (
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] font-bold uppercase tracking-wider w-fit rounded-md",
                isTrial
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
              )}
            >
              {isTrial
                ? `${t("console.codes_form_type_trial")}${inv.trial_days ? ` ${inv.trial_days}` : ""}`
                : t("console.codes_form_type_full")}
            </Badge>
          );
        },
      },
      {
        accessorKey: "redemption_count",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.invitations.col_uses")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-foreground">
            {`${row.original.redemption_count}/${row.original.max_redemptions ?? "∞"}`}
          </span>
        ),
      },
      {
        accessorKey: "expires_at",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.invitations.col_expires")}
          </span>
        ),
        cell: ({ row }) => {
          const ts = formatTs(row.original.expires_at);
          if (!ts)
            return <span className="text-xs text-muted-foreground">—</span>;
          return (
            <div className="py-1">
              <div className="font-bold text-sm tracking-tight text-foreground">
                {ts.date}
              </div>
              <div className="text-xs text-muted-foreground">{ts.time}</div>
            </div>
          );
        },
      },
      {
        id: "status",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.status")}
          </span>
        ),
        cell: ({ row }) => <StatusBadge active={!row.original.revoked} />,
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => null,
        cell: ({ row }) => {
          const { code, revoked } = row.original;
          const action = revoked ? "activate" : "deactivate";
          return (
            <div className="flex items-center justify-end gap-1">
              <ConsoleRowAction
                action={action}
                title={t(`console.invitations.${action}_title`, { name: code })}
                description={t(`console.invitations.${action}_desc`, { name: code })}
                successKey="toasts.invitation.status_success"
                errorKey="toasts.invitation.status_error"
                onConfirm={() => revokeInvitation(code, !revoked)}
              />
              <CopyInvitationButton url={`${origin}/invite/${code}`} />
              <ConsoleRowAction
                action="delete"
                title={t("console.invitations.delete_title")}
                description={t("console.invitations.delete_desc")}
                successKey="toasts.invitation.delete_success"
                errorKey="toasts.invitation.delete_error"
                onConfirm={() => deleteInvitation(code)}
              />
            </div>
          );
        },
      },
    ],
    [t, revokeInvitation, deleteInvitation, origin],
  );

  const { pagination, onPaginationChange } = useTablePagination(invitations.length);
  const table = useAppTable({
    data: invitations,
    columns,
    state: { pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.code,
  });

  return (
    <div className="space-y-4">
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
                  <SkeletonInvitationRow />
                </TableRow>
              ))
            ) : isError && invitations.length === 0 ? (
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
                      <EmptyTitle>{t("console.invitations.empty_title")}</EmptyTitle>
                      <EmptyDescription>
                        {t("console.invitations.empty_desc")}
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
