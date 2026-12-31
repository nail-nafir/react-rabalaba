import { useMemo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { flexRender, type ColumnDef } from "@tanstack/react-table";
import {
  AlertCircle,
  Check,
  Loader2,
  MessageSquareQuote,
  Pin,
  PinOff,
  RefreshCw,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { DataTablePagination } from "@/components/shared/data-table-pagination";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { useAppTable, type DataTableFeatures } from "@/hooks/use-app-table";
import { cn } from "@/lib/utils";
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
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ConsoleTestimonials } from "@/features/console/hooks/use-console-testimonials";
import { formatDateNumeric, formatClock } from "@/lib/formatters";
import type {
  TestimonialStatus,
  TestimonialSubmissionRow,
} from "@/services/supabase/database.types";
import { RejectTestimonialDialog } from "./reject-testimonial-dialog";
import { FeatureTestimonialDialog } from "./feature-testimonial-dialog";



type WorkingAction =
  | "approve"
  | "reject"
  | "feature"
  | "unfeature"
  | "delete"
  | null;

function StatusBadge({ status }: { status: TestimonialStatus }) {
  const { t } = useTranslation();

  const config = {
    approved: {
      label: t("console.testimonials.status_approved"),
      cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    pending: {
      label: t("console.testimonials.status_pending"),
      cls: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    rejected: {
      label: t("console.testimonials.status_rejected"),
      cls: "border-destructive/40 bg-destructive/10 text-destructive dark:text-red-400",
    },
  }[status];

  return (
    <Badge
      variant="outline"
      className={cn(
        "w-fit rounded-md text-[10px] font-bold uppercase tracking-wider",
        config.cls,
      )}
    >
      {config.label}
    </Badge>
  );
}

function TierBadge({ verified }: { verified: boolean }) {
  const { t } = useTranslation();
  return (
    <Badge
      variant="outline"
      className={cn(
        "w-fit rounded-md text-[10px] font-bold uppercase tracking-wider",
        verified
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          : "border-border bg-muted/30 text-muted-foreground",
      )}
    >
      {verified
        ? t("console.users_tier_premium")
        : t("console.users_tier_free")}
    </Badge>
  );
}

function Rating({ value }: { value: number }) {
  const { t } = useTranslation();

  return (
    <span
      className="inline-flex items-center gap-1 font-medium"
      aria-label={t("console.testimonials.rating_accessible", { value })}
    >
      <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
      <span>{value}/5</span>
    </span>
  );
}

function DeleteTestimonialDialog({
  open,
  onOpenChange,
  submission,
  working,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  submission: TestimonialSubmissionRow;
  working: WorkingAction;
  onConfirm: () => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [isPending, setIsPending] = useState(false);
  const isWorking = working !== null || isPending;

  const handleAction = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isWorking) return;

    setIsPending(true);
    try {
      if (await onConfirm()) onOpenChange(false);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isWorking) onOpenChange(nextOpen);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <Trash2 />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("console.testimonials.delete_title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("console.testimonials.delete_desc", { name: submission.display_name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isWorking}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isWorking}
            aria-busy={isWorking}
            onClick={handleAction}
          >
            <ActionButtonContent
              label={t("common.actions.delete")}
              pending={isWorking}
            />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type TestimonialActionsProps = Pick<ConsoleTestimonials,
  "featured" | "maxSlots" | "approve" | "reject" | "feature" | "unfeature" | "deleteSubmission"
> & {
  submission: TestimonialSubmissionRow;
};

function TestimonialActions({
  submission,
  featured,
  approve,
  reject,
  feature,
  unfeature,
  maxSlots,
  deleteSubmission,
}: TestimonialActionsProps) {
  const { t } = useTranslation();
  const [working, setWorking] = useState<WorkingAction>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const currentFeatured = featured.find(
    (item) => item.submission_id === submission.id,
  );

  const showError = () => {
    toast.error(t("toasts.testimonial_admin.action_error"));
  };

  const handleApprove = async () => {
    setWorking("approve");
    try {
      await approve(submission.id);
      const availableSlots = Array.from({ length: maxSlots }, (_, i) => i + 1);
      const firstAvailable = availableSlots.find(
        (slot) => !featured.some((item) => item.slot === slot),
      );
      if (!currentFeatured && firstAvailable) {
        await feature(submission.id, firstAvailable);
        toast.success(
          t("toasts.testimonial_admin.approve_feature_success", { slot: firstAvailable }),
        );
      } else {
        toast.success(t("toasts.testimonial_admin.approve_success"));
      }
    } catch {
      showError();
    } finally {
      setWorking(null);
    }
  };

  const handleDelete = async (): Promise<boolean> => {
    setWorking("delete");
    try {
      await deleteSubmission(submission.id);
      toast.success(t("toasts.testimonial_admin.delete_success"));
      return true;
    } catch {
      showError();
      return false;
    } finally {
      setWorking(null);
    }
  };

  const isWorking = working !== null;

  return (
    <>
      <div className="flex items-center justify-end gap-1">
        {submission.status !== "approved" && (
          <Button
            variant="link"
            size="icon"
            disabled={isWorking}
            onClick={() => void handleApprove()}
            className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-emerald-500 hover:bg-muted cursor-pointer"
            title={t("console.testimonials.action_approve")}
          >
            {working === "approve" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
          </Button>
        )}
        {submission.status !== "rejected" && (
          <RejectTestimonialDialog
            reject={reject}
            submission={submission}
            trigger={
              <Button
                variant="link"
                size="icon"
                disabled={isWorking}
                className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-destructive hover:bg-muted cursor-pointer"
                title={t("console.testimonials.action_reject")}
              >
                <X className="h-4 w-4" />
              </Button>
            }
          />
        )}
        {submission.status === "approved" && (
          <FeatureTestimonialDialog
            featured={featured}
            maxSlots={maxSlots}
            feature={feature}
            unfeature={unfeature}
            submission={submission}
            trigger={
              <Button
                variant="link"
                size="icon"
                disabled={isWorking}
                className={cn(
                  "h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:bg-muted cursor-pointer",
                  currentFeatured ? "hover:text-amber-500" : "hover:text-primary",
                )}
                title={
                  currentFeatured
                    ? t("console.testimonials.action_move")
                    : t("console.testimonials.action_feature")
                }
              >
                {currentFeatured ? (
                  <PinOff className="h-4 w-4" />
                ) : (
                  <Pin className="h-4 w-4" />
                )}
              </Button>
            }
          />
        )}
        <Button
          variant="link"
          size="icon"
          disabled={isWorking}
          onClick={() => setDeleteOpen(true)}
          className="h-7 w-7 text-muted-foreground transition-colors flex items-center justify-center hover:text-destructive hover:bg-muted cursor-pointer"
          title={t("console.testimonials.action_delete")}
        >
          {working === "delete" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4" />
          )}
        </Button>
      </div>

      <DeleteTestimonialDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        submission={submission}
        working={working}
        onConfirm={handleDelete}
      />
    </>
  );
}

function SkeletonRows() {
  return Array.from({ length: 5 }, (_, row) => (
    <TableRow key={row} className="hover:bg-transparent" aria-hidden="true">
      <TableCell>
        <div className="space-y-1 py-0.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3 w-14" />
        </div>
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-36" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-16 rounded-md" />
      </TableCell>
      <TableCell>
        <div className="flex max-w-80 flex-col gap-1.5 py-0.5">
          <Skeleton className="h-3.5 w-full max-w-72" />
          <Skeleton className="h-3.5 w-11/12 max-w-64" />
          <Skeleton className="h-3.5 w-2/3 max-w-48" />
        </div>
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-14" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-20 rounded-md" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-12 rounded-md" />
      </TableCell>
      <TableCell>
        <div className="ml-auto flex items-center justify-end gap-1">
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className="size-7 rounded-md" />
          <Skeleton className="size-7 rounded-md" />
        </div>
      </TableCell>
    </TableRow>
  ));
}

export function TestimonialsTable({ testimonials }: { testimonials: ConsoleTestimonials }) {
  "use no memo";
  const { t } = useTranslation();
  const {
    submissions,
    featured,
    isLoading,
    isError,
    refetch,
    approve,
    reject,
    feature,
    unfeature,
    maxSlots,
    deleteSubmission,
  } = testimonials;

  const columns = useMemo<ColumnDef<DataTableFeatures, TestimonialSubmissionRow>[]>(
    () => [
      {
        accessorKey: "created_at",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_date")}
          </span>
        ),
        cell: ({ row }) => {
          const ts = Date.parse(row.original.created_at) / 1000;
          return (
            <div className="py-0.5">
              <div className="font-semibold text-xs tracking-tight text-foreground">
                {formatDateNumeric(ts)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {formatClock(ts)}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "display_name",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_user")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="font-medium text-foreground whitespace-nowrap">
            {row.original.display_name}
          </span>
        ),
      },
      {
        accessorKey: "verified_purchase",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_tier")}
          </span>
        ),
        cell: ({ row }) => (
          <TierBadge verified={row.original.verified_purchase} />
        ),
      },
      {
        accessorKey: "body",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_testimonial")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="flex max-w-80 flex-col gap-2 whitespace-normal">
            <p className="line-clamp-3 leading-relaxed text-foreground">
              {row.original.body}
            </p>
            {row.original.rejection_reason && (
              <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <Badge variant="secondary">
                  {t("console.testimonials.private_note")}
                </Badge>
                <span className="line-clamp-2">
                  {row.original.rejection_reason}
                </span>
              </div>
            )}
          </div>
        ),
      },
      {
        accessorKey: "rating",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_rating")}
          </span>
        ),
        cell: ({ row }) => <Rating value={row.original.rating} />,
      },
      {
        accessorKey: "status",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_status")}
          </span>
        ),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        id: "slot",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("console.testimonials.col_slot")}
          </span>
        ),
        cell: ({ row }) => {
          const item = featured.find(
            (candidate) => candidate.submission_id === row.original.id,
          );
          return item ? (
            <Badge
              variant="outline"
              className="w-fit rounded-md text-[10px] font-bold uppercase tracking-wider border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            >
              {t("console.testimonials.slot_value", { slot: item.slot })}
            </Badge>
          ) : (
            <span className="text-muted-foreground">—</span>
          );
        },
      },
      {
        id: "actions",
        header: () => (
          <span className="sr-only">
            {t("console.testimonials.col_actions")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="flex justify-end">
            <TestimonialActions
              submission={row.original}
              featured={featured}
              approve={approve}
              reject={reject}
              feature={feature}
              unfeature={unfeature}
              maxSlots={maxSlots}
              deleteSubmission={deleteSubmission}
            />
          </div>
        ),
      },
    ],
    [approve, deleteSubmission, featured, reject, feature, unfeature, maxSlots, t],
  );

  const { pagination, onPaginationChange } = useTablePagination(submissions.length);
  const table = useAppTable({
    data: submissions,
    columns,
    state: { pagination },
    onPaginationChange,
    autoResetPageIndex: false,
    getRowId: (row) => row.id,
  });

  return (
    <div className="space-y-4">
      {/* Table Container */}
      <div className="rounded-md border overflow-hidden shadow-sm" aria-busy={isLoading}>
        {isError && submissions.length === 0 ? (
          <Empty role="alert">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <AlertCircle aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("console.testimonials.error_title")}</EmptyTitle>
              <EmptyDescription>
                {t("console.testimonials.error_desc")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="lg" onClick={() => void refetch()}>
                <RefreshCw data-icon="inline-start" />
                {t("common.retry")}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <Table>
            <TableCaption className="sr-only">
              {t("console.testimonials.table_caption")}
            </TableCaption>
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
                <SkeletonRows />
              ) : table.getRowModel().rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={columns.length}
                    className="h-32 text-center"
                  >
                    <Empty>
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <MessageSquareQuote aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>{t("console.testimonials.empty_title")}</EmptyTitle>
                        <EmptyDescription>
                          {t("console.testimonials.empty_desc")}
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
        )}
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
