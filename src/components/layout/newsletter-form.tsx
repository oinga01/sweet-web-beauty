"use client";

import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { subscribeToNewsletter, type NewsletterState } from "@/server/actions/newsletter";

const initial: NewsletterState = { status: "idle" };

export function NewsletterForm() {
  const t = useTranslations("newsletter");
  const locale = useLocale();
  const [state, action, pending] = useActionState(subscribeToNewsletter, initial);

  const message =
    state.status === "success"
      ? t("success")
      : state.status === "unavailable"
        ? t("unavailable")
        : state.status === "invalid"
          ? t("invalid")
          : state.status === "rate_limited"
            ? t("rateLimited")
            : null;

  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <div aria-hidden="true" className="hidden">
        <label htmlFor="newsletter-website">Website</label>
        <input id="newsletter-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <label htmlFor="newsletter-email" className="sr-only">
        {t("email")}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder={t("email")}
          aria-invalid={state.status === "invalid" || undefined}
          aria-describedby="newsletter-message"
        />
        <Button type="submit" disabled={pending} className="shrink-0">
          {t("submit")}
        </Button>
      </div>
      <label className="flex items-start gap-2.5 text-xs leading-relaxed text-cocoa/80">
        <input type="checkbox" name="consent" value="yes" required className="mt-0.5 size-4 accent-rose-deep" />
        <span>{t("consent")}</span>
      </label>
      <p id="newsletter-message" role="status" className="min-h-5 text-sm text-cocoa">
        {message}
      </p>
    </form>
  );
}
