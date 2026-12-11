"use client";

import { AlertCircle, Info, Lock, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { EmptyState } from "@/components/common/page-parts";
import { ProductMedia } from "@/components/product/product-media";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert, Badge, Input, Label, Select, Skeleton } from "@/components/ui/primitives";
import { Link, useRouter } from "@/i18n/navigation";
import { currencyCodeSuffix, formatMoney } from "@/lib/domain/money";
import { REGIONS } from "@/lib/domain/regions";
import type { Locale, Market } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { quoteCart, type QuoteResponse } from "@/server/actions/cart";
import { useCart, useHydrated, type CartLine } from "./cart-store";

export function CartView({
  market,
  demoMode,
  testCheckout = false,
}: {
  market: Market;
  demoMode: boolean;
  /** Development only: test-card payments are allowed for non-demo products. */
  testCheckout?: boolean;
}) {
  const t = useTranslations("cart");
  const tc = useTranslations("common");
  const tp = useTranslations("product");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const cart = useCart();
  const hydrated = useHydrated();
  const [region, setRegion] = useState<string>("");
  // Provinces and states differ per market: forget the region when the market changes.
  const [regionMarket, setRegionMarket] = useState(market);
  if (regionMarket !== market) {
    setRegionMarket(market);
    setRegion("");
  }
  const [promoInput, setPromoInput] = useState("");
  const [promoCode, setPromoCode] = useState<string | null>(null);
  const [shippingRateId, setShippingRateId] = useState<string | null>(null);
  const [response, setResponse] = useState<QuoteResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, startTransition] = useTransition();

  const linesKey = JSON.stringify(cart.lines);

  useEffect(() => {
    let cancelled = false;
    const lines = JSON.parse(linesKey) as CartLine[];
    if (lines.length === 0) return;
    startTransition(async () => {
      try {
        const result = await quoteCart({ lines, region: region || null, promotionCode: promoCode, shippingRateId });
        if (!cancelled) {
          setResponse(result);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [linesKey, region, promoCode, shippingRateId, market, attempt]);

  if (!hydrated) {
    return (
      <div className="grid gap-10 lg:grid-cols-[1fr_24rem]" aria-busy="true">
        <Skeleton className="h-28" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag aria-hidden="true" />}
        title={t("empty")}
        text={t("emptyHint")}
        action={
          <Link href="/shop" className={buttonVariants()}>
            {t("continue")}
          </Link>
        }
      />
    );
  }

  const quote = response?.ok ? response.quote : null;
  const money = (cents: number) => (quote ? formatMoney(cents, quote.currency, locale) : "");

  if (!quote) {
    return failed ? (
      <Alert tone="warning">
        <AlertCircle aria-hidden="true" />
        <div>
          <p>{t("error")}</p>
          <Button variant="link" onClick={() => setAttempt((a) => a + 1)}>
            {t("retry")}
          </Button>
        </div>
      </Alert>
    ) : (
      <div className="grid gap-10 lg:grid-cols-[1fr_24rem]" aria-busy="true">
        <span className="sr-only">{t("updating")}</span>
        <div className="space-y-4">
          {cart.lines.map((line) => (
            <Skeleton key={line.variantId} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  const quantityAdjusted = quote.issues.some((issue) => issue.code === "QUANTITY_ADJUSTED");
  const unknownItems = quote.issues.some((issue) => issue.code === "UNKNOWN_ITEM");
  const promoRejected = quote.issues.some((issue) => issue.code === "PROMOTION_REJECTED");

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_24rem]">
      <section aria-labelledby="cart-items" aria-busy={pending}>
        <h2 id="cart-items" className="sr-only">
          {t("title")}
        </h2>
        {demoMode || testCheckout ? (
          <Alert tone="demo" className="mb-6">
            <Info aria-hidden="true" />
            <p>{t(testCheckout ? "testCheckoutNotice" : "demoNotice")}</p>
          </Alert>
        ) : null}
        {unknownItems || quantityAdjusted ? (
          <Alert tone="warning" className="mb-6">
            <AlertCircle aria-hidden="true" />
            <div>
              {unknownItems ? <p>{t("unknownItems")}</p> : null}
              {quantityAdjusted ? <p>{t("quantityAdjusted", { max: cart.maxQuantity })}</p> : null}
            </div>
          </Alert>
        ) : null}
        <ul className="divide-y divide-border border-y border-border">
          {quote.lines.map((line) => (
            <li key={line.variantId} className={cn("flex gap-4 py-6", !line.included && "opacity-70")}>
              <Link
                href={{ pathname: "/products/[slug]", params: { slug: line.productSlug } }}
                className="w-24 shrink-0 overflow-hidden rounded-xl sm:w-28"
              >
                <ProductMedia image={line.image} locale={locale} uid={`cart-${line.variantId}`} demoLabel="" className="aspect-[4/5]" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{line.brandName}</p>
                    <Link
                      href={{ pathname: "/products/[slug]", params: { slug: line.productSlug } }}
                      className="font-display text-lg leading-snug hover:text-rose-deep"
                    >
                      {line.productName[locale]}
                    </Link>
                    <p className="text-sm text-muted-foreground">{line.variantName[locale]}</p>
                    {line.isDemo ? (
                      <Badge variant="demo" className="mt-2">
                        {tc("demoBadge")}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm whitespace-nowrap">{line.included ? money(line.lineTotalCents) : "—"}</p>
                </div>
                {!line.included ? (
                  <p className="mt-2 text-sm text-rose-deep">{t("unavailableLine")}</p>
                ) : null}
                <div className="mt-auto flex items-center justify-between pt-3">
                  <div className="flex items-center rounded-full border border-cocoa/20 bg-white" role="group" aria-label={line.productName[locale]}>
                    <button
                      type="button"
                      onClick={() => cart.setQuantity(line.variantId, line.quantity - 1)}
                      aria-label={`${tp("decrease")} — ${line.productName[locale]}`}
                      className="flex size-9 items-center justify-center rounded-full"
                    >
                      <Minus className="size-3.5" aria-hidden="true" />
                    </button>
                    <output className="w-7 text-center text-sm">{line.quantity}</output>
                    <button
                      type="button"
                      onClick={() => cart.setQuantity(line.variantId, line.quantity + 1)}
                      disabled={line.quantity >= cart.maxQuantity}
                      aria-label={`${tp("increase")} — ${line.productName[locale]}`}
                      className="flex size-9 items-center justify-center rounded-full disabled:opacity-40"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => cart.remove(line.variantId)}
                    aria-label={t("removeItem", { name: line.productName[locale] })}
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-rose-deep"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    {t("remove")}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <Link href="/shop" className="mt-6 inline-block text-sm text-rose-deep underline-offset-4 hover:underline">
          {t("continue")}
        </Link>
      </section>

      <aside aria-labelledby="cart-summary" className="h-fit rounded-3xl border border-border bg-white p-6 shadow-sm lg:sticky lg:top-32">
        <h2 id="cart-summary" className="text-2xl">
          {t("summary")}
        </h2>
        {failed ? (
          <Alert tone="warning" className="mt-4">
            <AlertCircle aria-hidden="true" />
            <div role="alert">
              <p>{t("error")}</p>
              <Button variant="link" onClick={() => setAttempt((a) => a + 1)}>
                {t("retry")}
              </Button>
            </div>
          </Alert>
        ) : null}

        <div className="mt-5 space-y-2">
          <Label htmlFor="cart-region">
            {t("destination")} — {t(market === "CA" ? "region_CA" : "region_US")}
          </Label>
          <Select id="cart-region" value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">{t("chooseRegion")}</option>
            {REGIONS[market].map((r) => (
              <option key={r.code} value={r.code}>
                {r.name[locale]}
              </option>
            ))}
          </Select>
        </div>

        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setPromoCode(promoInput.trim() || null);
          }}
        >
          <div className="flex-1 space-y-2">
            <Label htmlFor="promo-code">{t("promoCode")}</Label>
            <Input
              id="promo-code"
              value={promoInput}
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setPromoInput(event.target.value)}
              aria-invalid={promoRejected || undefined}
              aria-describedby={promoRejected ? "promo-error" : undefined}
            />
          </div>
          <Button type="submit" variant="outline">
            {t("applyCode")}
          </Button>
        </form>
        {promoRejected ? (
          <p id="promo-error" className="mt-2 text-xs text-rose-deep">
            {t("promotionRejected")}
          </p>
        ) : null}

        {quote.shippingOptions.length > 1 ? (
          <fieldset className="mt-5">
            <legend className="text-sm font-medium">{t("shippingMethod")}</legend>
            <div className="mt-2 space-y-2">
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
            </div>
          </fieldset>
        ) : null}

        <dl className="mt-6 space-y-3 border-t border-border pt-5 text-sm">
          <div className="flex justify-between">
            <dt>{t("subtotal")}</dt>
            <dd>{money(quote.merchandiseCents)}</dd>
          </div>
          {quote.discountCents > 0 && quote.promotion ? (
            <div className="flex justify-between text-rose-deep">
              <dt>
                {t("discount")} · {quote.promotion.label[locale]}
              </dt>
              <dd>−{money(quote.discountCents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt>{t("shipping")}</dt>
            <dd>
              {quote.selectedShipping
                ? quote.selectedShipping.isFree
                  ? t("shippingFree")
                  : money(quote.selectedShipping.amountCents)
                : t("shippingUnknown")}
            </dd>
          </div>
          {quote.tax?.status === "calculated" ? (
            quote.tax.lines.map((line) => (
              <div key={line.type} className="flex justify-between">
                <dt>{line.label[locale]}</dt>
                <dd>{money(line.amountCents)}</dd>
              </div>
            ))
          ) : (
            <div className="flex justify-between">
              <dt>{t("taxes")}</dt>
              <dd className="text-muted-foreground">
                {quote.tax?.status === "not_collected" ? t("taxesNotCollected") : t("taxesPending")}
              </dd>
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-4 text-base font-medium">
            <dt>{quote.totalIsFinal ? t("total") : t("estimatedTotal")}</dt>
            <dd>
              {money(quote.totalCents)}
              {currencyCodeSuffix(money(quote.totalCents), quote.currency) ? (
                <span className="text-xs font-normal text-muted-foreground"> {quote.currency}</span>
              ) : null}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">{t("currencyNote", { currency: quote.currency })}</p>
        {quote.deliveryEstimate ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("deliveryEstimate", { min: quote.deliveryEstimate.min, max: quote.deliveryEstimate.max })}
          </p>
        ) : null}

        <Button
          className="mt-6 w-full"
          size="lg"
          disabled={!quote.checkout.allowed || pending}
          onClick={() =>
            router.push({
              pathname: "/checkout",
              query: {
                region,
                ...(promoCode ? { code: promoCode } : {}),
                ...(quote.selectedShipping ? { rate: quote.selectedShipping.rateId } : {}),
              },
            })
          }
        >
          <Lock aria-hidden="true" />
          {t("checkout")}
        </Button>
        {quote.checkout.blockers.length > 0 ? (
          <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground" aria-live="polite">
            {quote.checkout.blockers.map((blocker) => (
              <li key={blocker} className="flex gap-2">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {t(`blockers.${blocker}`)}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {pending ? t("updating") : ""}
        </p>
      </aside>
    </div>
  );
}
