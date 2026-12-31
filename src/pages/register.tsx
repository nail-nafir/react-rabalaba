import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/features/auth/hooks/use-auth";
import {
  registerSchema,
  type RegisterFormValues,
} from "@/features/auth/schemas/auth-schema";
import { AuthCard } from "@/features/auth/components/auth-card";
import { GoogleAuthButton } from "@/features/auth/components/google-auth-button";
import { cn } from "@/lib/utils";
import { sanitizeInternalRedirect } from "@/lib/auth-redirect";

export default function RegisterPage() {
  const { t } = useTranslation();
  const { signUp, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = sanitizeInternalRedirect(params.get("redirect"));
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: "", password: "", confirmPassword: "" },
  });

  // Already logged in -> no reason to be here.
  useEffect(() => {
    if (isAuthenticated) navigate(redirect, { replace: true });
  }, [isAuthenticated, navigate, redirect]);

  const onSubmit = async (data: RegisterFormValues) => {
    const { data: res, error } = await signUp(data.email, data.password);
    if (error) {
      form.setError("email", {
        type: "manual",
        message: "auth.register_failed",
      });
      return;
    }
    // No session back = email confirmation required before first login.
    if (!res.session) {
      setEmailSent(true);
      return;
    }
    toast.success(t("toasts.auth.signup_success"));
    navigate(redirect, { replace: true });
  };

  if (emailSent) {
    return (
      <AuthCard
        title={t("auth.confirm_email_title")}
        description={t("auth.confirm_email_desc")}
      >
        <div className="flex flex-col items-center gap-5 pt-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-500">
            <MailCheck className="size-7" aria-hidden="true" />
          </div>
          <Link
            to={`/login?redirect=${encodeURIComponent(redirect)}`}
            className={cn(
              buttonVariants({ size: "lg" }),
              "w-full cursor-pointer font-semibold",
            )}
          >
            {t("auth.login_btn")}
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("auth.register_title")}
      description={t("auth.register_subtitle")}
    >
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FieldGroup>
          <Field>
            <GoogleAuthButton redirect={redirect} />
          </Field>

          <FieldSeparator className="text-xs *:data-[slot=field-separator-content]:bg-card">
            {t("auth.or_continue_with")}
          </FieldSeparator>

          <Controller
            name="email"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="register-email">
                  {t("auth.email_label")}
                </FieldLabel>
                <Input
                  {...field}
                  id="register-email"
                  type="email"
                  placeholder={t("auth.email_placeholder")}
                  aria-invalid={fieldState.invalid}
                  autoComplete="email"
                  autoFocus
                  className="h-9"
                />
                {fieldState.invalid && (
                  <FormFieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <Controller
            name="password"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="register-password">
                  {t("auth.password_label")}
                </FieldLabel>
                <div className="relative">
                  <Input
                    {...field}
                    id="register-password"
                    type={showPassword ? "text" : "password"}
                    placeholder={t("auth.password_placeholder")}
                    aria-invalid={fieldState.invalid}
                    autoComplete="new-password"
                    className="h-9 pr-9"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${t(showPassword ? "common.actions.hide" : "common.actions.show")} ${t("auth.password_label")}`}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
                {fieldState.invalid && (
                  <FormFieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <Controller
            name="confirmPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="register-confirm-password">
                  {t("auth.confirm_password_label")}
                </FieldLabel>
                <div className="relative">
                  <Input
                    {...field}
                    id="register-confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder={t("auth.confirm_password_placeholder")}
                    aria-invalid={fieldState.invalid}
                    autoComplete="new-password"
                    className="h-9 pr-9"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${t(showConfirmPassword ? "common.actions.hide" : "common.actions.show")} ${t("auth.confirm_password_label")}`}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
                {fieldState.invalid && (
                  <FormFieldError errors={[fieldState.error]} />
                )}
              </Field>
            )}
          />

          <Field>
            <Button
              type="submit"
              size="lg"
              disabled={form.formState.isSubmitting}
              className="w-full cursor-pointer font-semibold"
            >
              {form.formState.isSubmitting && <Spinner className="size-4" />}
              <span>{t("auth.signup_btn")}</span>
            </Button>
            <FieldDescription className="text-center">
              {t("auth.to_login_q")}{" "}
              <Link to={`/login?redirect=${encodeURIComponent(redirect)}`}>
                {t("auth.login_btn")}
              </Link>
            </FieldDescription>
          </Field>
        </FieldGroup>
      </form>
    </AuthCard>
  );
}
