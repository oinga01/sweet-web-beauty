"use client";

import { CheckCircle2, CircleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/primitives";
import {
  replyToSupportRequest,
  requestReturn,
  submitSupportRequest,
  type AccountActionState,
  type ContactState,
} from "@/server/actions/support";

const textarea =
  "w-full rounded-xl border border-input bg-white px-3 py-2 text-sm shadow-xs focus-visible:border-rose-deep focus-visible:outline-2 focus-visible:outline-rose-deep/30";

function Feedback({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p role={ok ? "status" : "alert"} className={`flex items-start gap-2 text-sm ${ok ? "text-emerald-800" : "text-rose-deep"}`}>
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      {children}
    </p>
  );
}

const CATEGORIES = ["order", "delivery", "product", "return", "payment", "complaint", "privacy", "account", "other"] as const;

export function ContactForm({ defaultEmail = "", defaultName = "" }: { defaultEmail?: string; defaultName?: string }) {
  const t = useTranslations("contactForm");
  const locale = useLocale();
  const [state, action, pending] = useActionState(submitSupportRequest, { status: "idle" } as ContactState);
  if (state.status === "sent") return <Feedback ok>{t("sent", { reference: state.reference })}</Feedback>;
  const invalid = (field: string) => state.status === "invalid" && state.fields.includes(field);

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <div aria-hidden="true" className="hidden">
        <label htmlFor="contact-website">Website</label>
        <input id="contact-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-name">{t("name")}</Label>
          <Input id="contact-name" name="name" autoComplete="name" required maxLength={200} defaultValue={defaultName} aria-invalid={invalid("name") || undefined} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-email">{t("email")}</Label>
          <Input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={320} defaultValue={defaultEmail} aria-invalid={invalid("email") || undefined} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-category">{t("category")}</Label>
          <Select id="contact-category" name="category" defaultValue="order">
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {t(`categories.${category}`)}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-order">{t("orderNumber")}</Label>
          <Input id="contact-order" name="orderNumber" maxLength={20} placeholder="SWB-0001234" aria-describedby="contact-order-hint" aria-invalid={invalid("orderNumber") || undefined} />
          <p id="contact-order-hint" className="text-xs text-muted-foreground">
            {t("orderNumberHint")}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-subject">{t("subject")}</Label>
        <Input id="contact-subject" name="subject" required minLength={3} maxLength={200} aria-invalid={invalid("subject") || undefined} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-message">{t("message")}</Label>
        <textarea
          id="contact-message"
          name="message"
          required
          minLength={10}
          maxLength={5000}
          rows={6}
          className={textarea}
          aria-describedby="contact-message-hint"
          aria-invalid={invalid("message") || undefined}
        />
        <p id="contact-message-hint" className="text-xs text-muted-foreground">
          {t("messageHint")}
        </p>
      </div>
      {state.status === "invalid" ? <Feedback ok={false}>{t("invalid")}</Feedback> : null}
      {state.status === "rate_limited" ? <Feedback ok={false}>{t("rateLimited")}</Feedback> : null}
      {state.status === "unavailable" ? <Feedback ok={false}>{t("unavailable")}</Feedback> : null}
      <Button type="submit" disabled={pending}>
        {t("send")}
      </Button>
    </form>
  );
}

export function SupportReplyForm({ requestId }: { requestId: string }) {
  const t = useTranslations("account");
  const [state, action, pending] = useActionState(replyToSupportRequest, { status: "idle" } as AccountActionState);
  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="requestId" value={requestId} />
      <Label htmlFor={`reply-${requestId}`}>{t("replyLabel")}</Label>
      <textarea id={`reply-${requestId}`} name="body" required maxLength={5000} rows={3} className={textarea} />
      {state.status === "ok" ? <Feedback ok>{t("replySent")}</Feedback> : null}
      {state.status === "error" ? <Feedback ok={false}>{t(`returnErrors.${state.message ?? "unavailable"}` as "returnErrors.unavailable")}</Feedback> : null}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {t("reply")}
      </Button>
    </form>
  );
}

const REASONS = ["damaged", "wrong_item", "not_as_described", "skin_reaction", "changed_mind", "other"] as const;

export function ReturnRequestForm({ orderId, items }: { orderId: string; items: { id: string; name: string; variant: string; quantity: number }[] }) {
  const t = useTranslations("account");
  const [state, action, pending] = useActionState(requestReturn, { status: "idle" } as AccountActionState);
  if (state.status === "ok") return <Feedback ok>{t("returnSent")}</Feedback>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="orderId" value={orderId} />
      <p className="text-sm text-muted-foreground">{t("returnIntro")}</p>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-3 text-sm">
            <input type="hidden" name="itemId" value={item.id} />
            <span className="min-w-40 flex-1">
              {item.name} — {item.variant}
            </span>
            <span className="space-y-1">
              <Label htmlFor={`q-${item.id}`} className="text-xs">
                {t("returnQuantity")}
              </Label>
              <Select id={`q-${item.id}`} name={`quantity:${item.id}`} defaultValue="0" className="w-24">
                {Array.from({ length: item.quantity + 1 }, (_, n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </span>
            <label className="flex items-center gap-2 pb-2 text-xs">
              <input type="checkbox" name={`opened:${item.id}`} className="size-4 accent-rose-deep" />
              {t("returnOpened")}
            </label>
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <Label htmlFor={`reason-${orderId}`}>{t("returnReason")}</Label>
        <Select id={`reason-${orderId}`} name="reason" defaultValue="damaged">
          {REASONS.map((reason) => (
            <option key={reason} value={reason}>
              {t(`reasons.${reason}`)}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`details-${orderId}`}>{t("returnDetails")}</Label>
        <textarea id={`details-${orderId}`} name="details" maxLength={2000} rows={3} className={textarea} />
      </div>
      {state.status === "error" ? <Feedback ok={false}>{t(`returnErrors.${state.message ?? "unavailable"}` as "returnErrors.unavailable")}</Feedback> : null}
      <Button type="submit" variant="outline" disabled={pending}>
        {t("returnSubmit")}
      </Button>
    </form>
  );
}
