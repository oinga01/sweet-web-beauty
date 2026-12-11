"use client";

import { AlertCircle, Info, Loader2, Lock, ShieldCheck, ShoppingBag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { cartActions, useCart, useHydrated, type CartLine } from "@/components/cart/cart-store";
import { EmptyState } from "@/components/common/page-parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert, Input, Label, Select, Skeleton } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { currencyCodeSuffix, formatMoney } from "@/lib/domain/money";
import { REGIONS } from "@/lib/domain/regions";
import type { Locale, Market } from "@/lib/domain/types";
import { quoteCart, type QuoteResponse } from "@/server/actions/cart";
import { startCheckout, type CheckoutError } from "@/server/actions/checkout";

const ATTEMPT_KEY = "swb_checkout_attempt";

/** One id per checkout attempt, kept across reloads: the server never creates two orders for it. */
function attemptId(): string {
  try {
    const saved = window.sessionStorage.getItem(ATTEMPT_KEY);
    if (saved && /^[0-9a-f-]{36}$/.test(saved)) return saved;
    const id = crypto.randomUUID();
    window.sessionStorage.setItem(ATTEMPT_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function forgetCheckoutAttempt() {
  try {
    window.sessionStorage.removeItem(ATTEMPT_KEY);
  } catch {
    // Storage unavailable: nothing to forget.
  }
}

interface Props {
  market: Market;
  testMode: boolean;
  cancelled: boolean;
  initialRegion: string;
  initialCode: string;
  initialRate: string;
}

export function CheckoutForm({ market, testMode, cancelled, initialRegion, initialCode, initialRate }: Props) {
  const t = useTranslations("checkout");
  const locale = useLocale() as Locale;
  const cart = useCart();
  const hydrated = useHydrated();
  const regions = REGIONS[market];
  const [region, setRegion] = useState(regions.some((r) => r.code === initialRegion) ? initialRegion : "");
  const [promoInput, setPromoInput] = useState(initialCode);
  const [promoCode, setPromoCode] = useState<string | null>(initialCode || null);
  const [shippingRateId, setShippingRateId] = useState<string | null>(initialRate || null);
  const [response, setResponse] = useState<QuoteResponse | null>(null);
  const [quoteFailed, setQuoteFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [quoting, startQuote] = useTransition();
  const [submitting, startSubmit] = useTransition();
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<CheckoutError | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);

  const linesKey = JSON.stringify(cart.lines);
  useEffect(() => {
    let stale = false;
    const lines = JSON.parse(linesKey) as CartLine[];
    if (lines.length === 0) return;
    startQuote(async () => {
      try {
        const result = await quoteCart({ lines, region: region || null, promotionCode: promoCode, shippingRateId });
        if (!stale) {
          setResponse(result);
          setQuoteFailed(false);
        }
      } catch {
        if (!stale) setQuoteFailed(true);
      }
    });
    return () => {
      stale = true;
    };
  }, [linesKey, region, promoCode, shippingRateId, attempt]);

  if (!hydrated) return <Skeleton className="h-96" />;
  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag aria-hidden="true" />}
        title={t("emptyCart")}
        action={
          <Link href="/shop" className={buttonVariants()}>
            {t("successContinue")}
          </Link>
        }
      />
    );
  }

  const quote = response?.ok ? response.quote : null;
  const money = (cents: number) => (quote ? formatMoney(cents, quote.currency, locale) : "");
  const promoRejected = quote?.issues.some((issue) => issue.code === "PROMOTION_REJECTED") ?? false;
  const invalid = (field: string) => fieldErrors.includes(field);
  const fieldError = (field: string) =>
    invalid(field) ? (
      <p id={`${field}-error`} className="text-xs text-rose-deep">
        {t(`fieldErrors.${field.replace(".", "_")}` as "fieldErrors.email")}
      </p>
    ) : null;
  const describedBy = (field: string) => (invalid(field) ? `${field}-error` : undefined);
  const busy = submitting || redirecting;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors([]);
    startSubmit(async () => {
      const result = await startCheckout({
        attemptId: attemptId(),
        locale,
        email: String(form.get("email") ?? "").trim(),
        address: {
          fullName: form.get("fullName"),
          line1: form.get("line1"),
          line2: form.get("line2") ?? "",
          city: form.get("city"),
          country: market,
          region,
          postalCode: form.get("postalCode"),
          phone: form.get("phone") ?? "",
        },
        lines: cart.lines,
        promotionCode: promoCode,
        shippingRateId: quote?.selectedShipping?.rateId ?? shippingRateId,
        acceptTerms: form.get("terms") === "on",
      }).catch(() => ({ ok: false as const, error: "server_error" as const, fields: undefined }));
      if (result.ok) {
        setRedirecting(true);
        window.location.assign(result.url);
        return;
      }
      setError(result.error);
      setFieldErrors(result.fields ?? []);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-10 lg:grid-cols-[1fr_24rem]">
      <div className="space-y-8">
        {testMode ? (
          <Alert tone="info">
            <Info aria-hidden="true" />
            <p>{t("testMode")}</p>
          </Alert>
        ) : null}
        {cancelled ? (
          <Alert tone="warning">
            <AlertCircle aria-hidden="true" />
            <p>{t("cancelled")}</p>
          </Alert>
        ) : null}

        <fieldset className="space-y-4">
          <legend className="font-display text-2xl text-cocoa">{t("contactTitle")}</legend>
          <div className="space-y-2">
            <Label htmlFor="checkout-email">{t("email")}</Label>
            <Input
              id="checkout-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={320}
              aria-invalid={invalid("email") || undefined}
              aria-describedby={describedBy("email") ?? "checkout-email-hint"}
            />
            <p id="checkout-email-hint" className="text-xs text-muted-foreground">
              {t("emailHint")}
            </p>
            {fieldError("email")}
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-2xl text-cocoa">{t("shippingTitle")}</legend>
          <div className="space-y-2">
            <Label htmlFor="checkout-name">{t("fullName")}</Label>
            <Input id="checkout-name" name="fullName" autoComplete="name" required maxLength={200} aria-invalid={invalid("address.fullName") || undefined} aria-describedby={describedBy("address.fullName")} />
            {fieldError("address.fullName")}
          </div>
          <div className="space-y-2">
            <Label htmlFor="checkout-line1">{t("line1")}</Label>
            <Input id="checkout-line1" name="line1" autoComplete="address-line1" required maxLength={200} aria-invalid={invalid("address.line1") || undefined} aria-describedby={describedBy("address.line1")} />
            {fieldError("address.line1")}
          </div>
          <div className="space-y-2">
            <Label htmlFor="checkout-line2">{t("line2")}</Label>
            <Input id="checkout-line2" name="line2" autoComplete="address-line2" maxLength={200} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="checkout-city">{t("city")}</Label>
              <Input id="checkout-city" name="city" autoComplete="address-level2" required maxLength={100} aria-invalid={invalid("address.city") || undefined} aria-describedby={describedBy("address.city")} />
              {fieldError("address.city")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="checkout-region">{market === "CA" ? t("regionCA") : t("regionUS")}</Label>
              <Select
                id="checkout-region"
                name="region"
                autoComplete="address-level1"
                required
                value={region}
                onChange={(event) => setRegion(event.target.value)}
                aria-invalid={invalid("address.region") || undefined}
                aria-describedby={describedBy("address.region")}
              >
                <option value="">{t("chooseRegion")}</option>
                {regions.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name[locale]}
                  </option>
                ))}
              </Select>
              {fieldError("address.region")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="checkout-postal">{market === "CA" ? t("postalCodeCA") : t("postalCodeUS")}</Label>
              <Input id="checkout-postal" name="postalCode" autoComplete="postal-code" required maxLength={12} aria-invalid={invalid("address.postalCode") || undefined} aria-describedby={describedBy("address.postalCode")} />
              {fieldError("address.postalCode")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="checkout-country">{t("country")}</Label>
              <Input id="checkout-country" value={market === "CA" ? t("countryCA") : t("countryUS")} readOnly aria-describedby="checkout-country-hint" />
              <p id="checkout-country-hint" className="text-xs text-muted-foreground">
                {t("countryHint")}
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="checkout-phone">{t("phone")}</Label>
            <Input id="checkout-phone" name="phone" type="tel" autoComplete="tel" maxLength={40} aria-describedby="checkout-phone-hint" />
            <p id="checkout-phone-hint" className="text-xs text-muted-foreground">
              {t("phoneHint")}
            </p>
          </div>
        </fieldset>

        {quote && quote.shippingOptions.length > 1 ? (
          <fieldset className="space-y-2">
            <legend className="font-display text-2xl text-cocoa">{t("shippingMethod")}</legend>
            {quote.shippingOptions.map((option) => (
              <label key={option.rateId} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm has-[:checked]:border-cocoa">
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="shipping"
                    className="accent-rose-deep"
                    checked={quote.selectedShipping?.rateId === option.rateId}
                    onChange={() => setShippingRateId(option.rateId)}
                  />
                  {option.name[locale]}
                </span>
                <span>{option.isFree ? t("shippingFree") : money(option.amountCents)}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
      </div>

      <aside aria-labelledby="checkout-summary" className="h-fit space-y-5 rounded-3xl border border-border bg-white p-6 lg:sticky lg:top-28" aria-busy={quoting}>
        <h2 id="checkout-summary" className="font-display text-2xl text-cocoa">
          {t("summaryTitle")}
        </h2>
        {!quote ? (
          quoteFailed ? (
            <div className="space-y-2 text-sm">
              <p>{t("quoteError")}</p>
              <Button type="button" variant="link" onClick={() => setAttempt((a) => a + 1)}>
                {t("retry")}
              </Button>
            </div>
          ) : (
            <Skeleton className="h-48" />
          )
        ) : (
          <>
            <ul className="space-y-2 text-sm">
              {quote.lines
                .filter((line) => line.included)
                .map((line) => (
                  <li key={line.variantId} className="flex justify-between gap-3">
                    <span>
                      {line.productName[locale]} — {line.variantName[locale]} × {line.quantity}
                    </span>
                    <span className="shrink-0 tabular-nums">{money(line.lineTotalCents)}</span>
                  </li>
                ))}
            </ul>
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="checkout-promo">{t("promoCode")}</Label>
                <Input
                  id="checkout-promo"
                  value={promoInput}
                  maxLength={40}
                  autoComplete="off"
                  onChange={(event) => setPromoInput(event.target.value)}
                  aria-invalid={promoRejected || undefined}
                  aria-describedby={promoRejected ? "checkout-promo-error" : undefined}
                />
              </div>
              <Button type="button" variant="outline" onClick={() => setPromoCode(promoInput.trim() || null)}>
                {t("applyCode")}
              </Button>
            </div>
            {promoRejected ? (
              <p id="checkout-promo-error" className="text-xs text-rose-deep">
                {t("promotionRejected")}
              </p>
            ) : null}
            <dl className="space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt>{t("subtotal")}</dt>
                <dd className="tabular-nums">{money(quote.merchandiseCents)}</dd>
              </div>
              {quote.discountCents > 0 && quote.promotion ? (
                <div className="flex justify-between text-rose-deep">
                  <dt>
                    {t("discount")} · {quote.promotion.label[locale]}
                  </dt>
                  <dd className="tabular-nums">−{money(quote.discountCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between">
                <dt>{t("shipping")}</dt>
                <dd className="tabular-nums">
                  {quote.selectedShipping ? (quote.selectedShipping.isFree ? t("shippingFree") : money(quote.selectedShipping.amountCents)) : "—"}
                </dd>
              </div>
              {quote.tax?.status === "calculated" ? (
                quote.tax.lines.map((line) => (
                  <div key={line.type} className="flex justify-between">
                    <dt>{line.label[locale]}</dt>
                    <dd className="tabular-nums">{money(line.amountCents)}</dd>
                  </div>
                ))
              ) : (
                <div className="flex justify-between">
                  <dt>{t("taxes")}</dt>
                  <dd className="text-muted-foreground">{quote.tax?.status === "not_collected" ? t("taxesNotCollected") : "—"}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-3 text-base font-medium">
                <dt>{t("total")}</dt>
                <dd className="tabular-nums">
                  {money(quote.totalCents)}
                  {currencyCodeSuffix(money(quote.totalCents), quote.currency) ? (
                    <span className="text-xs font-normal text-muted-foreground"> {quote.currency}</span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </>
        )}

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="terms"
            required
            className="mt-0.5 size-4 accent-rose-deep"
            aria-invalid={invalid("acceptTerms") || undefined}
            aria-describedby={describedBy("acceptTerms")}
          />
          <span>
            {t.rich("terms", {
              terms: (chunks) => (
                <Link href="/terms" target="_blank" className="underline underline-offset-4">
                  {chunks}
                </Link>
              ),
              returns: (chunks) => (
                <Link href="/returns" target="_blank" className="underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>
        {fieldError("acceptTerms")}

        {error ? (
          <p role="alert" className="flex items-start gap-2 text-sm text-rose-deep">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t(`errors.${error}`)}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="w-full" disabled={!quote || !region || busy || quoting}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Lock aria-hidden="true" />}
          {redirecting ? t("redirecting") : quote ? t("pay", { amount: money(quote.totalCents) }) : t("updating")}
        </Button>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {t("secureNote")}
        </p>
      </aside>
    </form>
  );
}

/** Called on the confirmation page once the payment is confirmed. */
export function clearCartAfterPayment() {
  cartActions.clear();
  forgetCheckoutAttempt();
}
