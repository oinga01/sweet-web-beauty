"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/primitives";
import { createPrivacyRequest, verifyPrivacyRequest, type PrivacyState, type VerifyState } from "@/server/actions/privacy";

const KINDS = ["access", "portability", "correction", "deletion", "withdraw_consent"] as const;

export function PrivacyRequestForm({ defaultEmail }: { defaultEmail: string }) {
  const t = useTranslations("privacyRequest");
  const locale = useLocale();
  const [state, action, pending] = useActionState(createPrivacyRequest, { status: "idle" } as PrivacyState);

  if (state.status === "sent") {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {state.verified ? t("sentVerified", { reference: state.reference }) : t("sentVerify", { reference: state.reference })}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <div aria-hidden="true" className="hidden">
        <label htmlFor="privacy-website">Website</label>
        <input id="privacy-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("kind")}</legend>
        {KINDS.map((kind, i) => (
          <label key={kind} className="flex items-start gap-2 rounded-xl border border-border px-3 py-2 text-sm has-[:checked]:border-cocoa">
            <input type="radio" name="kind" value={kind} defaultChecked={i === 0} className="mt-0.5 accent-rose-deep" />
            <span>
              <span className="font-medium">{t(`kinds.${kind}.title`)}</span>
              <span className="block text-muted-foreground">{t(`kinds.${kind}.text`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="space-y-2">
        <Label htmlFor="privacy-email">{t("email")}</Label>
        <Input id="privacy-email" name="email" type="email" autoComplete="email" required maxLength={320} defaultValue={defaultEmail} aria-describedby="privacy-email-hint" />
        <p id="privacy-email-hint" className="text-xs text-muted-foreground">
          {t("emailHint")}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="privacy-details">{t("details")}</Label>
        <textarea
          id="privacy-details"
          name="details"
          maxLength={2000}
          rows={4}
          className="w-full rounded-xl border border-input bg-white px-3 py-2 text-sm shadow-xs focus-visible:border-rose-deep focus-visible:outline-2 focus-visible:outline-rose-deep/30"
        />
      </div>
      {state.status === "invalid" ? <Alert>{t("invalid")}</Alert> : null}
      {state.status === "rate_limited" ? <Alert>{t("rateLimited")}</Alert> : null}
      {state.status === "unavailable" ? <Alert>{t("unavailable")}</Alert> : null}
      <Button type="submit" disabled={pending}>
        {t("submit")}
      </Button>
    </form>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-rose-deep">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

export function PrivacyVerifyForm({ params }: { params: { id: string; exp?: string; sig: string } }) {
  const t = useTranslations("privacyRequest");
  const [state, action, pending] = useActionState(verifyPrivacyRequest, { status: "idle" } as VerifyState);
  if (state.status !== "idle") {
    const ok = state.status === "done" || state.status === "already";
    return ok ? (
      <p role="status" className="flex items-start gap-2 text-sm text-emerald-800">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t(state.status === "done" ? "verified" : "alreadyVerified")}
      </p>
    ) : (
      <Alert>{t(state.status === "unavailable" ? "unavailable" : "invalidLink")}</Alert>
    );
  }
  return (
    <form action={action}>
      <input type="hidden" name="id" value={params.id} />
      {params.exp ? <input type="hidden" name="exp" value={params.exp} /> : null}
      <input type="hidden" name="sig" value={params.sig} />
      <Button type="submit" disabled={pending}>
        {t("verifyButton")}
      </Button>
    </form>
  );
}
