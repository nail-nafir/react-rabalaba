import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { Button } from "@/components/ui/button";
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
  authSchema,
  type AuthFormValues,
} from "@/features/auth/schemas/auth-schema";
import { AuthCard } from "@/features/auth/components/auth-card";
import { GoogleAuthButton } from "@/features/auth/components/google-auth-button";
import { sanitizeInternalRedirect } from "@/lib/auth-redirect";

export default function LoginPage() {
  const { t } = useTranslation();
  const { signIn, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = sanitizeInternalRedirect(params.get("redirect"));
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { email: "", password: "" },
  });

  // Already logged in -> no reason to be here.
  useEffect(() => {
    if (isAuthenticated) navigate(redirect, { replace: true });
  }, [isAuthenticated, navigate, redirect]);

  const onSubmit = async (data: AuthFormValues) => {
    const { error } = await signIn(data.email, data.password);
    if (error) {
      form.setError("password", {
        type: "manual",
        message: "auth.login_failed",
      });
      return;
    }
    toast.success(t("toasts.auth.login_success"));
    navigate(redirect, { replace: true });
  };

  return (
    <AuthCard
      title={t("auth.login_title")}
      description={t("auth.login_subtitle")}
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
                <FieldLabel htmlFor="login-email">
                  {t("auth.email_label")}
                </FieldLabel>
                <Input
                  {...field}
                  id="login-email"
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
                <FieldLabel htmlFor="login-password">
                  {t("auth.password_label")}
                </FieldLabel>
                <div className="relative">
                  <Input
                    {...field}
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    placeholder={t("auth.password_placeholder")}
                    aria-invalid={fieldState.invalid}
                    autoComplete="current-password"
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

          <Field>
            <Button
              type="submit"
              size="lg"
              disabled={form.formState.isSubmitting}
              className="w-full cursor-pointer font-semibold"
            >
              {form.formState.isSubmitting && <Spinner className="size-4" />}
              <span>{t("auth.login_btn")}</span>
            </Button>
            <FieldDescription className="text-center">
              {t("auth.to_signup_q")}{" "}
              <Link to={`/register?redirect=${encodeURIComponent(redirect)}`}>
                {t("auth.signup_btn")}
              </Link>
            </FieldDescription>
          </Field>
        </FieldGroup>
      </form>
    </AuthCard>
  );
}
