"use server";

import { createHash } from "node:crypto";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { clientIpFrom } from "@/lib/client-ip";
import { z } from "zod";
import { getPathname } from "@/i18n/navigation";
import { shippingAddressSchema } from "@/lib/domain/address";
import { buildOrderDraft, MIN_CHARGE_CENTS, paymentPageLines, paymentPageTotal } from "@/lib/domain/order-draft";
import { buildQuote } from "@/lib/domain/quote";
import { getEnv } from "@/lib/env";
import { getCurrentUser } from "@/server/auth";
import { getCatalogIndex, getCommerceSettings, getPromotionsForCode, getStoreStatus } from "@/server/catalog";
import { getMarket } from "@/server/market";
import { startCheckoutFlow } from "@/server/payments/flows";
import { getPaymentDeps } from "@/server/payments/supabase-store";
import { createRateLimiter } from "@/server/rate-limit";

export type CheckoutError =
  | "invalid_input"
  | "rate_limited"
  | "payments_unavailable"
  | "not_payable"
  | "market_mismatch"
  | "order_cancelled"
  | "server_error";

export type StartCheckoutResult = { ok: true; url: string } | { ok: false; error: CheckoutError; fields?: string[]; blockers?: string[] };

const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

const inputSchema = z.object({
  attemptId: z.uuid(),
  locale: z.enum(["fr", "en"]),
  email: z.email().max(320),
  address: z.record(z.string(), z.unknown()),
  lines: z
    .array(z.object({ variantId: z.string().trim().min(1).max(100), quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .max(100),
  promotionCode: z.string().trim().max(40).nullable().optional(),
  shippingRateId: z.string().max(100).nullable().optional(),
  acceptTerms: z.literal(true),
});

/**
 * Creates the order from a quote recomputed here, then the Stripe payment page.
 * The browser only sends identifiers, quantities, the address and the email:
 * every amount comes from the catalog and the store settings.
 */
export async function startCheckout(raw: unknown): Promise<StartCheckoutResult> {
  const ip = clientIpFrom(await headers());
  if (!limiter.check(`checkout:${ip}`).allowed) return { ok: false, error: "rate_limited" };

  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input", fields: [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))] };
  }
  const address = shippingAddressSchema.safeParse(parsed.data.address);
  if (!address.success) {
    return { ok: false, error: "invalid_input", fields: [...new Set(address.error.issues.map((issue) => `address.${String(issue.path[0])}`))] };
  }

  const payment = getPaymentDeps();
  if (!payment.ok) return { ok: false, error: "payments_unavailable" };

  const { locale, email, attemptId } = parsed.data;
  const [index, store, settings, promotions, market, user] = await Promise.all([
    getCatalogIndex(),
    getStoreStatus(),
    getCommerceSettings(),
    getPromotionsForCode(parsed.data.promotionCode ?? null),
    getMarket(),
    getCurrentUser(),
  ]);
  if (address.data.country !== market) return { ok: false, error: "market_mismatch" };

  const quote = buildQuote({
    market,
    lines: parsed.data.lines,
    destination: { country: market, region: address.data.region },
    promotionCode: parsed.data.promotionCode ?? null,
    selectedShippingRateId: parsed.data.shippingRateId ?? null,
    lookup: (variantId) => {
      const entry = index.variantsById.get(variantId);
      return entry ? { ...entry, brand: index.brandsById.get(entry.product.brandId) } : null;
    },
    store,
    taxRules: settings.taxRules,
    shippingZones: settings.shippingZones,
    promotions,
    now: new Date(),
  });
  if (!quote.checkout.allowed || !quote.totalIsFinal || quote.totalCents < MIN_CHARGE_CENTS) {
    return { ok: false, error: "not_payable", blockers: quote.checkout.blockers };
  }

  // Same attempt + same content = same order (a double click or a reload never creates two).
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        lines: quote.lines.filter((line) => line.included).map((line) => [line.variantId, line.quantity, line.unitPriceCents]),
        email: email.toLowerCase(),
        address: address.data,
        shipping: quote.selectedShipping?.rateId ?? null,
        promotion: quote.promotion?.id ?? null,
        total: quote.totalCents,
      }),
    )
    .digest("hex")
    .slice(0, 32);

  const promotion = quote.promotion ? (promotions.find((p) => p.id === quote.promotion!.id) ?? null) : null;
  const draft = buildOrderDraft({
    quote,
    promotion,
    categoryIdsOf: (productId) => index.productsById.get(productId)?.categoryIds ?? [],
    skuOf: (variantId) => index.variantsById.get(variantId)?.variant.sku ?? null,
    email,
    locale,
    address: address.data,
    userId: user?.id ?? null,
    checkoutReference: `${attemptId}:${fingerprint}`,
    livemode: payment.deps.mode === "live",
  });

  const t = await getTranslations({ locale, namespace: "checkout" });
  const pageLines = paymentPageLines(draft.order, draft.items, { shipping: t("stripeShippingLine") });
  if (paymentPageTotal(pageLines, draft.order.discount_cents) !== draft.order.total_cents) {
    return { ok: false, error: "server_error" };
  }

  const siteUrl = getEnv().siteUrl;
  const successUrl = `${siteUrl}${getPathname({ locale, href: "/checkout/success" })}?session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${siteUrl}${getPathname({ locale, href: "/checkout" })}?annule=1`;

  try {
    const outcome = await startCheckoutFlow(payment.deps, {
      draft,
      attemptId,
      pageLines,
      discountLabel: quote.promotion?.label[locale] ?? t("stripeDiscountLine"),
      successUrl,
      cancelUrl,
      now: new Date(),
    });
    if (outcome.kind === "redirect") return { ok: true, url: outcome.url };
    if (outcome.kind === "already_paid") {
      return {
        ok: true,
        url: outcome.sessionId ? successUrl.replace("{CHECKOUT_SESSION_ID}", outcome.sessionId) : `${siteUrl}${getPathname({ locale, href: "/account" })}`,
      };
    }
    return { ok: false, error: outcome.error === "order_cancelled" ? "order_cancelled" : "server_error" };
  } catch (error) {
    console.error("[checkout] failed", error instanceof Error ? error.message : error);
    return { ok: false, error: "server_error" };
  }
}
