/**
 * Admin editor for the risk-disclaimer clauses (bilingual, versioned). "Save"
 * edits in place; "Publish" bumps the version so every user is re-prompted.
 * Shares the unified Option 1 Card + Terminal FilterGroup shell with
 * JournalSettingsPanel.
 */
import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, RefreshCw, Users } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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
} from "@/components/ui/alert-dialog";
import { supabase } from "@/services/supabase/client";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { useDisclaimer } from "@/features/auth/hooks/use-disclaimer";
import type { DisclaimerRow } from "@/services/supabase/database.types";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import {
  FilterGroup,
  type FilterOption,
} from "@/components/shared/filter-group";
import {
  resolveDisclaimerLang,
  type DisclaimerLang,
} from "../model/console-settings-model";
import { getTimeBadgeClassName, toList } from "../model/console-utils";
import { ManualActionCard } from "./manual-action-card";

type ClausePatch = Partial<
  Pick<
    DisclaimerRow,
    "title" | "description" | "points" | "confirm_label" | "agree_label"
  >
>;

interface EditorFormProps {
  clauses: DisclaimerRow;
  currentVersion: number;
  activeLang: DisclaimerLang;
  onLangChange: (lang: DisclaimerLang) => void;
  update: (patch: ClausePatch, bump?: boolean) => Promise<boolean>;
}

function EditorForm({
  clauses,
  currentVersion,
  activeLang,
  onLangChange,
  update,
}: EditorFormProps) {
  const { t } = useTranslation();
  const initialTitleEn = clauses.title?.en ?? "";
  const initialTitleId = clauses.title?.id ?? "";
  const initialDescEn = clauses.description?.en ?? "";
  const initialDescId = clauses.description?.id ?? "";
  const initialPointsEn = (clauses.points?.en ?? []).join("\n");
  const initialPointsId = (clauses.points?.id ?? []).join("\n");
  const initialConfirmEn = clauses.confirm_label?.en ?? "";
  const initialConfirmId = clauses.confirm_label?.id ?? "";
  const initialAgreeEn = clauses.agree_label?.en ?? "";
  const initialAgreeId = clauses.agree_label?.id ?? "";

  const [titleEn, setTitleEn] = useState(initialTitleEn);
  const [titleId, setTitleId] = useState(initialTitleId);
  const [descEn, setDescEn] = useState(initialDescEn);
  const [descId, setDescId] = useState(initialDescId);
  const [pointsEn, setPointsEn] = useState(initialPointsEn);
  const [pointsId, setPointsId] = useState(initialPointsId);
  const [confirmEn, setConfirmEn] = useState(initialConfirmEn);
  const [confirmId, setConfirmId] = useState(initialConfirmId);
  const [agreeEn, setAgreeEn] = useState(initialAgreeEn);
  const [agreeId, setAgreeId] = useState(initialAgreeId);
  const [saving, setSaving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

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
      title: { en: initialTitleEn.trim(), id: initialTitleId.trim() },
      description: { en: initialDescEn.trim(), id: initialDescId.trim() },
      points: { en: toList(initialPointsEn), id: toList(initialPointsId) },
      confirm_label: { en: initialConfirmEn.trim(), id: initialConfirmId.trim() },
      agree_label: { en: initialAgreeEn.trim(), id: initialAgreeId.trim() },
    });

  const handleDiscard = () => {
    setTitleEn(initialTitleEn);
    setTitleId(initialTitleId);
    setDescEn(initialDescEn);
    setDescId(initialDescId);
    setPointsEn(initialPointsEn);
    setPointsId(initialPointsId);
    setConfirmEn(initialConfirmEn);
    setConfirmId(initialConfirmId);
    setAgreeEn(initialAgreeEn);
    setAgreeId(initialAgreeId);
  };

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

  const langOptions: FilterOption<DisclaimerLang>[] = [
    { value: "id", label: t("console.disclaimer.lang_id") },
    { value: "en", label: t("console.disclaimer.lang_en") },
  ];

  const isId = activeLang === "id";
  const activeTitle = isId ? titleId : titleEn;
  const setActiveTitle = isId ? setTitleId : setTitleEn;
  const activeDesc = isId ? descId : descEn;
  const setActiveDesc = isId ? setDescId : setDescEn;
  const activePoints = isId ? pointsId : pointsEn;
  const setActivePoints = isId ? setPointsId : setPointsEn;
  const activeConfirm = isId ? confirmId : confirmEn;
  const setActiveConfirm = isId ? setConfirmId : setConfirmEn;
  const activeAgree = isId ? agreeId : agreeEn;
  const setActiveAgree = isId ? setAgreeId : setAgreeEn;

  return (
    <Card className="border border-border bg-card shadow-xs">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
        <FilterGroup
          value={activeLang}
          aria-label={t("console.disclaimer.lang_tabs_label")}
          options={langOptions}
          onChange={onLangChange}
        />

        <Badge
          variant="outline"
          className="h-7 w-fit gap-2 rounded-md border-border bg-background px-2.5 text-xs font-medium text-foreground tabular-nums"
        >
          <span>
            {t("console.disclaimer.version")} {currentVersion}
          </span>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">
            {agreedCount ?? "-"} {t("console.disclaimer.accepted")}
          </span>
        </Badge>
      </CardHeader>

      <CardContent className="space-y-6">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={`disclaimer-title-${activeLang}`}>
              {t("console.disclaimer.title_label")}
            </FieldLabel>
            <Input
              id={`disclaimer-title-${activeLang}`}
              value={activeTitle}
              onChange={(e) => setActiveTitle(e.target.value)}
              className="text-sm"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={`disclaimer-desc-${activeLang}`}>
              {t("console.disclaimer.desc_label")}
            </FieldLabel>
            <Textarea
              id={`disclaimer-desc-${activeLang}`}
              value={activeDesc}
              onChange={(e) => setActiveDesc(e.target.value)}
              className="text-sm min-h-24"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={`disclaimer-points-${activeLang}`}>
              {t("console.disclaimer.points_label")}
            </FieldLabel>
            <Textarea
              id={`disclaimer-points-${activeLang}`}
              value={activePoints}
              onChange={(e) => setActivePoints(e.target.value)}
              className="text-sm min-h-32"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field>
              <FieldLabel htmlFor={`disclaimer-confirm-${activeLang}`}>
                {t("console.disclaimer.confirm_label")}
              </FieldLabel>
              <Input
                id={`disclaimer-confirm-${activeLang}`}
                value={activeConfirm}
                onChange={(e) => setActiveConfirm(e.target.value)}
                className="text-sm"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor={`disclaimer-agree-${activeLang}`}>
                {t("console.disclaimer.agree_label")}
              </FieldLabel>
              <Input
                id={`disclaimer-agree-${activeLang}`}
                value={activeAgree}
                onChange={(e) => setActiveAgree(e.target.value)}
                className="text-sm"
              />
            </Field>
          </div>
        </FieldGroup>

        <AlertDialog
          open={publishOpen}
          onOpenChange={(nextOpen) => {
            if (!isPublishing) setPublishOpen(nextOpen);
          }}
        >
          <ManualActionCard
            title={t("console.disclaimer.publish_card_title")}
            desc={t("console.disclaimer.publish_card_desc")}
            icon={<Users className="size-3.5" />}
            buttonLabel={t("console.disclaimer.publish_btn")}
            loadingLabel={t("console.disclaimer.publish_loading")}
            onRun={() => setPublishOpen(true)}
            running={isPublishing}
            disabled={saving || isPublishing || !hasChanges}
            disabledHint={
              !hasChanges
                ? t("console.disclaimer.publish_disabled_hint")
                : undefined
            }
            lastRunTitle={t("console.disclaimer.current_version_label")}
            lastRunValue={`${t("console.disclaimer.version")} ${currentVersion}`}
            badgeClassName={getTimeBadgeClassName(currentVersion > 0)}
            requiresConfirmation
          />

          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia className="bg-amber-500/10 text-amber-500">
                <Users />
              </AlertDialogMedia>
              <AlertDialogTitle>
                {t("console.disclaimer.publish_confirm_title")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("console.disclaimer.publish_confirm_desc")}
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
      </CardContent>

      <CardFooter className="border-border/60 flex-wrap justify-between gap-3">
        <span
          className={cn(
            "text-xs",
            hasChanges
              ? "font-medium text-foreground"
              : "text-muted-foreground",
          )}
        >
          {hasChanges
            ? t("console.settings_unsaved_changes")
            : t("console.settings_all_saved")}
        </span>
        <div className="flex items-center gap-2">
          {hasChanges && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving || isPublishing}
              onClick={handleDiscard}
              className="cursor-pointer"
            >
              {t("console.settings_discard_btn")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => void save(false)}
            disabled={saving || isPublishing || !hasChanges}
            aria-busy={saving}
            className="cursor-pointer"
          >
            <ActionButtonContent
              label={t("console.disclaimer.save_btn")}
              pending={saving}
            />
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

export function DisclaimerEditor() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { clauses, isLoading, retry, currentVersion, update } = useDisclaimer();

  const activeLang = resolveDisclaimerLang(searchParams.get("lang"));
  const handleLangChange = (next: DisclaimerLang) => {
    setSearchParams({ lang: next }, { replace: true });
  };

  if (isLoading && !clauses) {
    return (
      <Card
        className="border border-border bg-card shadow-xs"
        aria-hidden="true"
      >
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
          <Skeleton className="h-8 w-44 rounded-lg" />
          <Skeleton className="h-7 w-36 rounded-md" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-24 w-full rounded-md" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-32 w-full rounded-md" />
          </div>
          <Skeleton className="h-28 w-full rounded-lg" />
        </CardContent>
        <CardFooter className="border-border/60 justify-between">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </CardFooter>
      </Card>
    );
  }

  if (!clauses) {
    return (
      <Card className="border border-border bg-card shadow-xs">
        <CardContent className="p-6">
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
        </CardContent>
      </Card>
    );
  }

  return (
    <EditorForm
      key={`${currentVersion}-${clauses.updated_at ?? "initial"}`}
      clauses={clauses}
      currentVersion={currentVersion}
      activeLang={activeLang}
      onLangChange={handleLangChange}
      update={update}
    />
  );
}
