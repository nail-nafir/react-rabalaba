import { useMemo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  Plus,
  Trash2,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { ConsoleUserDialog } from "./console-user-dialog";
import { useAuth } from "@/features/auth/hooks/use-auth";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { SkeletonConsoleUserRow } from "@/components/shared/skeleton-card";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import {
  FilterGroup,
  type FilterOption,
} from "@/components/shared/filter-group";
import { useConsoleUsers } from "@/features/console/hooks/use-console-users";
import type { AdminUserRow } from "@/services/supabase/database.types";
import { formatDateNumeric, formatClock } from "@/lib/formatters";
import { ConsoleTableHeader, ConsoleTableSearch, SortButton } from "./console-table-header";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ── Tiny helpers (same style as journal-asset-manager) ──────────────── */

type TierFilter = "all" | "premium" | "trial" | "free";
type RoleFilter = "all" | "member" | "admin" | "owner";

/** Tier badge with colour coding: premium=emerald, trial=amber, free=muted. */
function TierBadge({ tier }: { tier: string }) {
  const { t } = useTranslation();
  const isPremium = tier === "premium" || tier === "trial";
  const cls =
    tier === "premium"
      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
      : tier === "trial"
        ? "bg-amber-500/15 border-amber-500/30 text-amber-400"
        : "bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground";

  const label = isPremium
    ? t("console.users_tier_premium")
    : t(`console.users_tier_${tier}`, tier);

  return (
    <Badge
      variant="outline"
      className={cn(
        "font-bold tracking-wider uppercase text-[10px] rounded-md",
        cls,
      )}
    >
      {label}
    </Badge>
  );
}

/** Format a timestamptz ISO string to DD-MM-YYYY + HH:MM; returns null if missing. */
function formatTs(iso: string | null): { date: string; time: string } | null {
  if (!iso) return null;
  const ts = Date.parse(iso) / 1000;
  if (!Number.isFinite(ts)) return null;
  return { date: formatDateNumeric(ts), time: formatClock(ts) };
}

function DeleteUserButton({
  user,
  onDelete,
}: {
  user: AdminUserRow;
  onDelete: (userId: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const handleDelete = async (): Promise<boolean> => {
    const success = await onDelete(user.user_id);
    if (success) {
      toast.success(t("toasts.user.delete_success"));
    } else {
      toast.error(t("toasts.user.delete_error"));
    }
    return success;
  };
  const handleAction = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      if (await handleDelete()) setOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isDeleting) setOpen(nextOpen);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          variant="link"
          size="icon"
          aria-label={t("console.users_delete_confirm_title", {
            email: user.email,
          })}
          className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-destructive hover:bg-muted cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-destructive">
            <Trash2 />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("console.users_delete_confirm_title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("console.users_delete_confirm_desc", { email: user.email })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={handleAction}
            disabled={isDeleting}
            aria-busy={isDeleting}
          >
            <ActionButtonContent
              label={t("common.actions.delete")}
              pending={isDeleting}
            />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* ── Main: Users table ───────────────────────────────────────────────── */

export function RegisteredUsersTable() {
  "use no memo";
  const {
    users,
    isLoadingUsers: isLoading,
    isFetchingUsers,
    isErrorUsers,
    refetchUsers,
    deleteUser,
  } = useConsoleUsers();
  const { t } = useTranslation();
  const { user } = useAuth();
  const currentUserEmail = user?.email?.toLowerCase();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [sorting, setSorting] = useState<SortingState>([
    { id: "created_at", desc: true },
  ]);

  const roleOptions: FilterOption<RoleFilter>[] = [
    { value: "all", label: t("console.users_role_all") },
    { value: "owner", label: t("console.users_role_owner") },
    { value: "admin", label: t("console.users_role_admin") },
    { value: "member", label: t("console.users_role_member") },
  ];

  const tierOptions: FilterOption<TierFilter>[] = [
    { value: "all", label: t("console.users_tier_all") },
    { value: "premium", label: t("console.users_tier_premium_full") },
    { value: "trial", label: t("console.users_tier_premium_trial") },
    { value: "free", label: t("console.users_tier_free") },
  ];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (tierFilter !== "all" && u.tier !== tierFilter) return false;
      if (roleFilter !== "all") {
        const isOwner = u.is_owner;
        const isAdmin = u.is_admin;
        const role = isOwner ? "owner" : isAdmin ? "admin" : "member";
        if (role !== roleFilter) return false;
      }
      if (q && !u.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, tierFilter, roleFilter, search]);

  const columns = useMemo<ColumnDef<DataTableFeatures, AdminUserRow>[]>(
    () => [
      {
        accessorKey: "created_at",
        header: ({ column }) => (
          <SortButton label={t("table.joined")} column={column} />
        ),
        cell: ({ row }) => {
          const ts = formatTs(row.original.created_at);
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
        accessorKey: "email",
        header: ({ column }) => (
          <SortButton label={t("table.email")} column={column} />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2 py-1">
            <span
              className={cn(
                "font-bold text-sm tracking-tight truncate max-w-56 block",
                row.original.is_blocked
                  ? "text-muted-foreground/60 line-through"
                  : "text-foreground",
              )}
            >
              {row.original.email}
            </span>
            {row.original.is_blocked && (
              <Badge
                variant="outline"
                className="rounded-md text-[9px] font-extrabold uppercase tracking-wider border-destructive/40 bg-destructive/10 text-destructive shrink-0"
              >
                {t("console.users_form_status_blocked")}
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "role",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.role")}
          </span>
        ),
        cell: ({ row }) => {
          const isOwner = row.original.is_owner;
          const isAdmin = row.original.is_admin;
          const role = isOwner ? "owner" : isAdmin ? "admin" : "member";
          const badgeClass =
            role === "owner"
              ? "bg-primary/15 border-primary/30 text-primary"
              : role === "admin"
                ? "bg-amber-500/15 border-amber-500/30 text-amber-400"
                : "bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground";
          return (
            <Badge
              variant="outline"
              className={`font-bold tracking-wider uppercase text-[10px] rounded-md ${badgeClass}`}
            >
              {t(`console.users_role_${role}`)}
            </Badge>
          );
        },
      },
      {
        accessorKey: "tier",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.tier")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="py-1">
            <TierBadge tier={row.original.tier} />
            {row.original.tier === "premium" && (
              <div className="text-[10px] text-muted-foreground mt-0.5 font-medium whitespace-nowrap">
                {t("console.tier_lifetime")}
              </div>
            )}
            {row.original.tier === "trial" && row.original.trial_expires_at && (
              <div className="text-[10px] text-muted-foreground mt-0.5 font-medium whitespace-nowrap">
                {t("console.tier_expires")}{" "}
                {formatTs(row.original.trial_expires_at)?.date}
              </div>
            )}
          </div>
        ),
      },
      {
        accessorKey: "last_active_at",
        header: ({ column }) => (
          <SortButton label={t("table.last_access")} column={column} />
        ),
        cell: ({ row }) => {
          const ts = formatTs(row.original.last_active_at);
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
        accessorKey: "disclaimer_agreed_at",
        enableSorting: false,
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("table.disclaimer")}
          </span>
        ),
        cell: ({ row }) => {
          const ts = formatTs(row.original.disclaimer_agreed_at);
          if (!ts)
            return (
              <Badge
                variant="outline"
                className="font-bold tracking-wider uppercase text-[10px] rounded-md bg-rose-500/15 border-rose-500/30 text-rose-400"
              >
                {t("console.users_disclaimer_pending")}
              </Badge>
            );
          return (
            <div className="py-1">
              <Badge
                variant="outline"
                className="font-bold tracking-wider uppercase text-[10px] rounded-md bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
              >
                v{row.original.disclaimer_version ?? "?"}
              </Badge>
              <div className="text-[10px] text-muted-foreground mt-0.5 whitespace-nowrap">
                {ts.date}
              </div>
            </div>
          );
        },
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => null,
        cell: ({ row }) => {
          const isSelf = row.original.email.toLowerCase() === currentUserEmail;
          if (isSelf) return null;

          return (
            <div className="flex items-center justify-end gap-1">
              <ConsoleUserDialog
                user={row.original}
                trigger={
                  <Button
                    variant="link"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-primary hover:bg-muted cursor-pointer"
                    title={t("common.edit")}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                }
              />
              <DeleteUserButton user={row.original} onDelete={deleteUser} />
            </div>
          );
        },
      },
    ],
    [t, deleteUser, currentUserEmail],
  );

  const { pagination, onPaginationChange } = useTablePagination(
    filtered.length,
    JSON.stringify([tierFilter, roleFilter, search, sorting]),
  );
  const table = useAppTable({
    data: filtered,
    columns,
    state: { sorting, pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.user_id,
    onSortingChange: setSorting,
  });

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <ConsoleTableHeader
          title={t("console.users_list_title")}
          count={`${users.length} ${t("console.users_total")}`}
          isLoading={isLoading}
          isRefreshing={isFetchingUsers}
          onRefresh={() => void refetchUsers()}
        />
        {/* Toolbar */}
        <div className="space-y-3">
          {/* Row 1: Filters */}
          <div className="flex items-center gap-2 min-w-0">
            <FilterGroup
              aria-label={t("console.users_role_all")}
              value={roleFilter}
              options={roleOptions}
              onChange={setRoleFilter}
              className="flex-1 md:flex-none shrink-0 min-w-0 sm:w-fit"
            />

            <Separator orientation="vertical" className="mx-1 h-8" />

            <FilterGroup
              aria-label={t("console.users_tier_all")}
              value={tierFilter}
              options={tierOptions}
              onChange={setTierFilter}
              variant="select"
              className="flex-1 sm:flex-none"
            />
          </div>

          {/* Row 2: Search + actions */}
          <div className="flex items-center gap-2">
            <ConsoleTableSearch
              placeholder={t("console.users_search_placeholder")}
              onSearch={setSearch}
            />

            <Separator orientation="vertical" className="mx-1 h-8" />

            <ConsoleUserDialog
              trigger={
                <Button
                  size="lg"
                  className="font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="sr-only sm:not-sr-only">
                    {t("console.users_add_btn")}
                  </span>
                </Button>
              }
            />
          </div>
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
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i} className="hover:bg-transparent">
                    <SkeletonConsoleUserRow />
                  </TableRow>
                ))
              ) : isErrorUsers && users.length === 0 ? (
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
                          onClick={() => void refetchUsers()}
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
                        <EmptyTitle>{t("console.users_empty_title")}</EmptyTitle>
                        <EmptyDescription>
                          {search || tierFilter !== "all" || roleFilter !== "all"
                            ? t("console.users_empty_filter_desc")
                            : t("console.users_empty_desc")}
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
        {!isLoading && (
          <DataTablePagination
            table={table}
            className="pt-3 border-t border-border/60"
          />
        )}
      </div>
    </div>
  );
}
