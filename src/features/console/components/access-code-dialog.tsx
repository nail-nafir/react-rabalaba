import { FormFieldError } from "@/components/shared/form-field-error";
import { useMemo, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  accessCodeSchema,
  type AccessCodeFormValues,
} from "../schemas/access-code-schema";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConsoleAccessCodes } from "@/features/console/hooks/use-console-users";
import { Field } from "@/components/ui/field";
import { ActionButtonContent } from "@/components/shared/action-button-content";
import { toast } from "sonner";

interface AccessCodeDialogProps {
  trigger: ReactElement;
}

export function AccessCodeDialog({ trigger }: AccessCodeDialogProps) {
  const [open, setOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSaving) setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      {open && (
        <AccessCodeDialogContent
          onClose={() => setOpen(false)}
          isSaving={isSaving}
          setIsSaving={setIsSaving}
        />
      )}
    </Dialog>
  );
}

function AccessCodeDialogContent({
  onClose,
  isSaving,
  setIsSaving,
}: {
  onClose: () => void;
  isSaving: boolean;
  setIsSaving: (pending: boolean) => void;
}) {
  const { t } = useTranslation();
  const { accessCodes, addAccessCode } = useConsoleAccessCodes();
  const trackedSet = useMemo(
    () =>
      new Set(accessCodes.map((accessCode) => accessCode.code.toLowerCase())),
    [accessCodes],
  );
  const kindItems = [
    { value: "full", label: t("console.codes_form_type_full") },
    { value: "trial", label: t("console.codes_form_type_trial") },
  ] as const;

  const schema = useMemo(
    () =>
      accessCodeSchema.refine(
        (data) => !trackedSet.has(data.code.toLowerCase()),
        {
          message: "console.codes_add_already_exists",
          path: ["code"],
        },
      ),
    [trackedSet],
  );

  const form = useForm<AccessCodeFormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      code: "",
      kind: "full",
      maxRedemptions: "",
      trialDays: "",
      note: "",
    },
  });

  const codeValue = form.watch("code");
  const kindValue = form.watch("kind");
  const normalizedCode = codeValue?.trim().toLowerCase() ?? "";
  const canSubmit = form.formState.isValid && normalizedCode.length >= 3;

  const onSubmit = async (data: AccessCodeFormValues) => {
    const code = data.code.trim();

    if (trackedSet.has(code.toLowerCase())) {
      form.setError("code", {
        type: "manual",
        message: "console.codes_add_already_exists",
      });
      toast.error(t("toasts.access_code.duplicate_error"));
      return;
    }

    const maxRedemptions = data.maxRedemptions.trim()
      ? Number(data.maxRedemptions)
      : null;
    const trialDays = data.trialDays.trim() ? Number(data.trialDays) : null;

    setIsSaving(true);
    try {
      const result = await addAccessCode(
        code,
        data.kind,
        maxRedemptions,
        data.kind === "trial" ? trialDays : null,
        data.note.trim() || null,
      );

      if (result === "added") {
        toast.success(t("toasts.access_code.add_success"));
        onClose();
      } else if (result === "duplicate") {
        form.setError("code", {
          type: "manual",
          message: "console.codes_add_already_exists",
        });
        toast.error(t("toasts.access_code.duplicate_error"));
      } else {
        toast.error(t("toasts.access_code.add_error"));
      }
    } catch {
      toast.error(t("toasts.access_code.add_error"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DialogContent
      className="sm:max-w-md border border-border text-foreground"
      showCloseButton={!isSaving}
    >
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-foreground">
            {t("console.codes_add_dialog_title")}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed mt-1">
            {t("console.codes_add_dialog_desc")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Controller
            name="code"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-data-[invalid=true]/field:text-destructive">
                  {t("console.codes_col_code")}
                </label>
                <Input
                  {...field}
                  placeholder={t("console.codes_add_code_placeholder")}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={fieldState.invalid}
                  className="placeholder:text-sm text-sm uppercase"
                />
                {fieldState.invalid && (
                  <FormFieldError
                    errors={[fieldState.error]}
                    className="text-[10px] sm:text-[11px] font-medium mt-1"
                  />
                )}
              </Field>
            )}
          />

          <div className="grid grid-cols-2 gap-3">
            <Controller
              name="kind"
              control={form.control}
              render={({ field }) => (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t("console.codes_col_type")}
                  </label>
                  <Select
                    value={field.value}
                    onValueChange={(nextValue) => {
                      if (nextValue !== null) field.onChange(nextValue);
                    }}
                  >
                    <SelectTrigger className="w-full h-8 uppercase tracking-wider text-[10px] cursor-pointer">
                      <SelectValue
                        placeholder={t("console.codes_form_type_placeholder")}
                      />
                    </SelectTrigger>
                    <SelectContent
                      position="popper"
                      align="start"
                      className="p-0.5"
                    >
                      <SelectGroup>
                        {kindItems.map((item) => (
                          <SelectItem
                            key={item.value}
                            value={item.value}
                            className="uppercase tracking-wider text-[10px] cursor-pointer"
                          >
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              )}
            />

            <Controller
              name="maxRedemptions"
              control={form.control}
              render={({ field, fieldState }) => (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t("console.codes_col_max_uses")}
                  </label>
                  <Input
                    {...field}
                    placeholder={t("console.codes_form_max_uses_placeholder")}
                    type="text"
                    className="h-8 placeholder:text-sm text-sm"
                  />
                  {fieldState.invalid && (
                    <FormFieldError
                      errors={[fieldState.error]}
                      className="text-[9px] font-medium mt-0.5"
                    />
                  )}
                </div>
              )}
            />
          </div>

          {kindValue === "trial" && (
            <Controller
              name="trialDays"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field
                  data-invalid={fieldState.invalid}
                  className="space-y-1.5"
                >
                  <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t("console.codes_col_trial_days")}
                  </label>
                  <Input
                    {...field}
                    placeholder={t("console.codes_form_trial_days_placeholder")}
                    type="text"
                    className="h-8 placeholder:text-sm text-sm"
                  />
                  {fieldState.invalid && (
                    <FormFieldError
                      errors={[fieldState.error]}
                      className="text-[9px] font-medium mt-0.5"
                    />
                  )}
                </Field>
              )}
            />
          )}

          <Controller
            name="note"
            control={form.control}
            render={({ field }) => (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {t("console.codes_col_note")}
                </label>
                <Input
                  {...field}
                  placeholder={t("console.codes_form_note_placeholder")}
                  className="h-8 placeholder:text-sm text-sm"
                />
              </div>
            )}
          />
        </div>

        <DialogFooter>
          <Button
            type="submit"
            size="lg"
            disabled={isSaving || !canSubmit}
            aria-busy={isSaving}
          >
            <ActionButtonContent
              label={t("common.actions.add")}
              pending={isSaving}
            />
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
