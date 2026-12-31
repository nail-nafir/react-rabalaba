import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Pause, Play, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function StatusBadge({ active }: { active: boolean }) {
  const { t } = useTranslation();
  return (
    <Badge
      variant="outline"
      className={cn(
        "w-fit rounded-md text-[10px] font-bold uppercase tracking-wider",
        active
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          : "border-border bg-muted/30 text-muted-foreground",
      )}
    >
      {active ? t("console.status_active") : t("console.status_inactive")}
    </Badge>
  );
}

interface ConsoleRowActionProps {
  successKey: string;
  errorKey: string;
  action: "activate" | "deactivate" | "delete";
  title: string;
  description: string;
  onConfirm: () => Promise<boolean>;
}

export function ConsoleRowAction({
  successKey,
  errorKey,
  action,
  title,
  description,
  onConfirm,
}: ConsoleRowActionProps) {
  const deleting = action === "delete";
  const Icon = deleting ? Trash2 : action === "activate" ? Play : Pause;
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const handleAction = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isPending) return;
    setIsPending(true);
    try {
      const success = await onConfirm().catch(() => false);
      if (!success) {
        toast.error(t(errorKey));
        return;
      }
      toast.success(t(successKey));
      setOpen(false);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isPending) setOpen(nextOpen);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          variant="link"
          size="icon"
          aria-label={title}
          title={t(`common.actions.${action}`)}
          className={cn(
            "h-7 w-7 text-muted-foreground transition-colors hover:bg-muted",
            deleting ? "hover:text-destructive" : "hover:text-primary",
          )}
        >
          <Icon className="h-4 w-4" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia
            className={
              deleting
                ? "bg-destructive/10 text-destructive dark:bg-destructive/20"
                : action === "activate"
                  ? "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400"
                  : "bg-amber-500/10 text-amber-500 dark:bg-amber-500/20 dark:text-amber-400"
            }
          >
            {deleting ? <Trash2 /> : <Power />}
          </AlertDialogMedia>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={deleting ? "destructive" : "default"}
            disabled={isPending}
            aria-busy={isPending}
            onClick={handleAction}
          >
            <ActionButtonContent
              label={t(`common.actions.${action}`)}
              pending={isPending}
            />
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
