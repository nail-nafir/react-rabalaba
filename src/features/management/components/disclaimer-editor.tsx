/**
 * Admin editor for the risk-disclaimer clauses (bilingual, versioned). "Save"
 * edits in place; "Publish new version" bumps the version so every user is
 * re-prompted. Shows how many users accepted the current version. Keyed-form
 * pattern (drafts initialized straight from props).
 */
import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2, RefreshCw, Save, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
import { supabase } from "@/services/supabase/client";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useDisclaimer } from "@/features/auth/hooks/use-disclaimer";
import type { DisclaimerRow } from "@/services/supabase/database.types";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import { toast } from "sonner";
import { toList } from "../model/admin-utils";

type ClausePatch = Partial<
  Pick<
    DisclaimerRow,
    "title" | "description" | "points" | "confirm_label" | "agree_label"
  >
>;

interface EditorFormProps {
  clauses: DisclaimerRow;
  currentVersion: number;
  update: (patch: ClausePatch, bump?: boolean) => Promise<boolean>;
}

function EditorForm({ clauses, currentVersion, update }: EditorFormProps) {
  const { t } = useTranslation();
  const [titleEn, setTitleEn] = useState(clauses.title?.en ?? "");
  const [titleId, setTitleId] = useState(clauses.title?.id ?? "");
  const [descEn, setDescEn] = useState(clauses.description?.en ?? "");
  const [descId, setDescId] = useState(clauses.description?.id ?? "");
  const [pointsEn, setPointsEn] = useState(
    (clauses.points?.en ?? []).join("\n"),
  );
  const [pointsId, setPointsId] = useState(
    (clauses.points?.id ?? []).join("\n"),
  );
  const [confirmEn, setConfirmEn] = useState(clauses.confirm_label?.en ?? "");
  const [confirmId, setConfirmId] = useState(clauses.confirm_label?.id ?? "");
  const [agreeEn, setAgreeEn] = useState(clauses.agree_label?.en ?? "");
  const [agreeId, setAgreeId] = useState(clauses.agree_label?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  // How many users accepted the live version (compliance readout).
  const { user } = useAuth();
  const { data: agreedCount } = useQuery({
    queryKey: ["disclaimer-agree-count", user?.id, currentVersion],
    enabled: currentVersion > 0,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("disclaimer_agreements")
        .select("*", { count: "exact", head: true })
        .eq("version", currentVersion);
      if (error) throw error;
      return count;
    },
  });

  const buildPatch = (): ClausePatch => ({
    title: { en: titleEn.trim(), id: titleId.trim() },
    description: { en: descEn.trim(), id: descId.trim() },
    points: { en: toList(pointsEn), id: toList(pointsId) },
    confirm_label: { en: confirmEn.trim(), id: confirmId.trim() },
    agree_label: { en: agreeEn.trim(), id: agreeId.trim() },
  });
  const hasChanges =
    JSON.stringify(buildPatch()) !==
    JSON.stringify({
      title: {
        en: clauses.title?.en?.trim() ?? "",
        id: clauses.title?.id?.trim() ?? "",
      },
      description: {
        en: clauses.description?.en?.trim() ?? "",
        id: clauses.description?.id?.trim() ?? "",
      },
      points: {
        en: toList((clauses.points?.en ?? []).join("\n")),
        id: toList((clauses.points?.id ?? []).join("\n")),
      },
      confirm_label: {
        en: clauses.confirm_label?.en?.trim() ?? "",
        id: clauses.confirm_label?.id?.trim() ?? "",
      },
      agree_label: {
        en: clauses.agree_label?.en?.trim() ?? "",
        id: clauses.agree_label?.id?.trim() ?? "",
      },
    });

  const save = async (bump: boolean): Promise<boolean> => {
    setSaving(true);
    try {
      const ok = await update(buildPatch(), bump);
      if (ok) {
        toast.success(
          t(
            bump
              ? "toasts.disclaimer.publish_success"
              : "toasts.disclaimer.save_success",
          ),
        );
        return true;
      }
      toast.error(t("toasts.disclaimer.save_error"));
      return false;
    } catch {
      toast.error(t("toasts.disclaimer.save_error"));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const handlePublishAction = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isPublishing) return;
    setIsPublishing(true);
    try {
      if (await save(true)) setPublishOpen(false);
    } finally {
      setIsPublishing(false);
    }
  };

  const bilingual = (
    label: string,
    en: string,
    setEn: (v: string) => void,
    id: string,
    setId: (v: string) => void,
    textarea?: boolean,
  ) => (
    <div className="space-y-1.5">
      <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </Label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {textarea ? (
          <>
            <Textarea
              value={en}
              onChange={(e) => setEn(e.target.value)}
              placeholder="EN"
              className="text-sm min-h-28"
            />
            <Textarea
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="ID"
              className="text-sm min-h-28"
            />
          </>
        ) : (
          <>
            <Input
              value={en}
              onChange={(e) => setEn(e.target.value)}
              placeholder="EN"
              className="text-sm"
            />
            <Input
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="ID"
              className="text-sm"
            />
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className="font-bold tracking-wider uppercase text-[10px] rounded-md bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground"
        >
          {t("admin.disclaimer.version")} {currentVersion}
        </Badge>
        <Badge
          variant="outline"
          className="font-bold tracking-wider uppercase text-[10px] rounded-md bg-muted-foreground/15 border-muted-foreground/30 text-muted-foreground"
        >
          {agreedCount ?? "—"} {t("admin.disclaimer.accepted")}
        </Badge>
      </div>

      {bilingual(
        t("admin.disclaimer.title_label"),
        titleEn,
        setTitleEn,
        titleId,
        setTitleId,
      )}
      {bilingual(
        t("admin.disclaimer.desc_label"),
        descEn,
        setDescEn,
        descId,
        setDescId,
        true,
      )}
      {bilingual(
        t("admin.disclaimer.points_label"),
        pointsEn,
        setPointsEn,
        pointsId,
        setPointsId,
        true,
      )}
      {bilingual(
        t("admin.disclaimer.confirm_label"),
        confirmEn,
        setConfirmEn,
        confirmId,
        setConfirmId,
      )}
      {bilingual(
        t("admin.disclaimer.agree_label"),
        agreeEn,
        setAgreeEn,
        agreeId,
        setAgreeId,
      )}

      <div className="flex items-center gap-2 border-t border-border/40 pt-4">
        <Button
          type="button"
          size="lg"
          variant="secondary"
          onClick={() => save(false)}
          disabled={saving || !hasChanges}
          className="font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {t("admin.disclaimer.save_btn")}
        </Button>

        <AlertDialog
          open={publishOpen}
          onOpenChange={(nextOpen) => {
            if (!isPublishing) setPublishOpen(nextOpen);
          }}
        >
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              size="lg"
              disabled={saving || isPublishing || !hasChanges}
              className="font-bold transition-all text-xs cursor-pointer items-center gap-1.5 tracking-tight"
            >
              <Users className="h-3.5 w-3.5" />
              {t("admin.disclaimer.publish_btn")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia className="bg-amber-500/10 text-amber-500">
                <Users />
              </AlertDialogMedia>
              <AlertDialogTitle>
                {t("admin.disclaimer.publish_confirm_title")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("admin.disclaimer.publish_confirm_desc")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPublishing}>
                {t("common.cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isPublishing || !hasChanges}
                aria-busy={isPublishing}
                onClick={handlePublishAction}
              >
                <ActionButtonContent
                  label={t("common.actions.publish")}
                  pending={isPublishing}
                />
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

export function DisclaimerEditor() {
  const { t } = useTranslation();
  const {
    clauses,
    isLoading,
    retry,
    currentVersion,
    update,
  } = useDisclaimer();

  if (isLoading && !clauses) {
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner className="h-5 w-5 text-muted-foreground" />
      </div>
    );
  }
  if (!clauses) {
    return (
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
          <Button size="lg" onClick={() => void retry()}>
            <RefreshCw data-icon="inline-start" />
            {t("common.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <EditorForm
      key={currentVersion}
      clauses={clauses}
      currentVersion={currentVersion}
      update={update}
    />
  );
}
