"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Input, Label } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import {
  requestPasswordReset,
  signIn,
  signUp,
  updatePassword,
  type AuthFormState,
} from "@/server/actions/auth";

const idle: AuthFormState = { status: "idle" };

function Feedback({ state }: { state: AuthFormState }) {
  const t = useTranslations("auth");
  const errors: Record<NonNullable<AuthFormState["message"]>, string> = {
    invalid_credentials: t("invalidCredentials"),
    too_many_attempts: t("tooManyAttempts"),
    invalid_form: t("invalidForm"),
    weak_password: t("weakPassword"),
    passwords_differ: t("passwordsDiffer"),
    not_configured: t("notConfigured"),
    reset_needs_link: t("resetNeedsLink"),
  };
  if (state.status === "error" && state.message) {
    return (
      <Alert tone="warning" role="alert">
        <AlertCircle aria-hidden="true" />
        <p>{errors[state.message]}</p>
      </Alert>
    );
  }
  if (state.status === "check_email" || state.status === "sent") {
    return (
      <Alert role="status">
        <CheckCircle2 aria-hidden="true" className="text-rose-deep" />
        <p>{state.status === "check_email" ? t("checkEmail") : t("forgotSent")}</p>
      </Alert>
    );
  }
  return null;
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState(signIn, idle);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Feedback state={state} />
      <Field id="login-email" label={t("email")}>
        <Input id="login-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field id="login-password" label={t("password")}>
        <Input id="login-password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("loginSubmit")}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/forgot-password" className="text-rose-deep underline-offset-4 hover:underline">
          {t("forgotLink")}
        </Link>
        <span className="text-muted-foreground">
          {t("noAccount")}{" "}
          <Link href="/signup" className="text-rose-deep underline-offset-4 hover:underline">
            {t("signupLink")}
          </Link>
        </span>
      </div>
    </form>
  );
}

export function SignupForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState(signUp, idle);
  if (state.status === "check_email") return <Feedback state={state} />;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="locale" value={locale} />
      <Feedback state={state} />
      <Field id="signup-name" label={t("fullName")}>
        <Input id="signup-name" name="fullName" autoComplete="name" maxLength={200} />
      </Field>
      <Field id="signup-email" label={t("email")}>
        <Input id="signup-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field id="signup-password" label={t("password")} hint={t("passwordHint")}>
        <Input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          aria-describedby="signup-password-hint"
        />
      </Field>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="terms" value="yes" required className="mt-0.5 size-4 accent-rose-deep" />
        <span>{t("termsConsent")}</span>
      </label>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("signupSubmit")}
      </Button>
      <p className="text-sm text-muted-foreground">
        {t("haveAccount")}{" "}
        <Link href="/login" className="text-rose-deep underline-offset-4 hover:underline">
          {t("loginLink")}
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState(requestPasswordReset, idle);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="locale" value={locale} />
      <Feedback state={state} />
      <Field id="forgot-email" label={t("email")}>
        <Input id="forgot-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("forgotSubmit")}
      </Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action, pending] = useActionState(updatePassword, idle);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="locale" value={locale} />
      <Feedback state={state} />
      <Field id="reset-password" label={t("newPassword")} hint={t("passwordHint")}>
        <Input
          id="reset-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
          aria-describedby="reset-password-hint"
        />
      </Field>
      <Field id="reset-confirm" label={t("confirmPassword")}>
        <Input id="reset-confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("resetSubmit")}
      </Button>
    </form>
  );
}
