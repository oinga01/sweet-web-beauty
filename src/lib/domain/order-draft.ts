import type { ShippingAddress } from "./address";
import type { Promotion } from "./promotions";
import type { Quote } from "./quote";
import type { Locale } from "./types";

// Turns a server-side quote into the order the database stores, and into the
// lines shown on the Stripe payment page. Pure functions: easy to test.

export interface DraftItem {
  product_id: string;
  variant_id: string;
  product_name: string;
  variant_name: string;
  sku: string;
  brand_name: string;
  image_url: string;
  unit_price_cents: number;
  quantity: number;
  line_discount_cents: number;
}

export interface DraftOrder {
  checkout_reference: string;
  user_id: string | null;
  email: string;
  locale: Locale;
  market: Quote["market"];
  currency: Quote["currency"];
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  shipping_address: ShippingAddress;
  tax_breakdown: { type: string; label: { fr: string; en: string }; ratePpm: number; amountCents: number }[];
  shipping_method: { rateId: string; name: { fr: string; en: string }; carrier: string | null; amountCents: number } | null;
  delivery_estimate: { min: number; max: number } | null;
  promotion_id: string | null;
  promotion_code: string | null;
  customer_note: string | null;
  livemode: boolean;
}

export interface PaymentPageLine {
  name: string;
  unitAmountCents: number;
  quantity: number;
}

/** Stripe refuses smaller charges (0,50 $ in CAD and USD). */
export const MIN_CHARGE_CENTS = 50;

/**
 * Splits a discount across lines in proportion to their amounts. Largest
 * remainder rounding: the parts always add up exactly to the discount.
 */
export function allocateDiscount(amounts: number[], eligible: boolean[], discountCents: number): number[] {
  const base = amounts.map((amount, i) => (eligible[i] ? Math.max(0, amount) : 0));
  const total = base.reduce((sum, amount) => sum + amount, 0);
  if (discountCents <= 0 || total <= 0) return amounts.map(() => 0);
  const target = Math.min(discountCents, total);
  const exact = base.map((amount) => (amount * target) / total);
  const parts = exact.map((value) => Math.floor(value));
  let rest = target - parts.reduce((sum, part) => sum + part, 0);
  const byRemainder = exact
    .map((value, i) => ({ i, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (const { i } of byRemainder) {
    if (rest <= 0) break;
    if (parts[i]! < base[i]!) {
      parts[i]! += 1;
      rest -= 1;
    }
  }
  return parts;
}

/** Which lines a promotion applies to (same rule as the promotion engine). */
export function promotionEligibility(promotion: Promotion | null, lines: { productId: string; categoryIds: string[] }[]): boolean[] {
  if (!promotion || promotion.scope === "all") return lines.map(() => true);
  if (promotion.scope === "product") return lines.map((line) => promotion.targetProductIds.includes(line.productId));
  return lines.map((line) => line.categoryIds.some((id) => promotion.targetCategoryIds.includes(id)));
}

export interface OrderDraftInput {
  quote: Quote;
  promotion: Promotion | null;
  categoryIdsOf: (productId: string) => string[];
  skuOf: (variantId: string) => string | null;
  email: string;
  locale: Locale;
  address: ShippingAddress;
  userId: string | null;
  checkoutReference: string;
  livemode: boolean;
  customerNote?: string | null;
}

export function buildOrderDraft(input: OrderDraftInput): { order: DraftOrder; items: DraftItem[] } {
  const { quote, locale } = input;
  if (!quote.checkout.allowed || !quote.totalIsFinal) throw new Error("This quote cannot be paid");
  const lines = quote.lines.filter((line) => line.included && line.unitPriceCents !== null);
  const eligibility = promotionEligibility(
    input.promotion,
    lines.map((line) => ({ productId: line.productId, categoryIds: input.categoryIdsOf(line.productId) })),
  );
  const discounts = allocateDiscount(
    lines.map((line) => line.lineTotalCents),
    eligibility,
    quote.discountCents,
  );

  const items: DraftItem[] = lines.map((line, i) => ({
    product_id: line.productId,
    variant_id: line.variantId,
    product_name: line.productName[locale],
    variant_name: line.variantName[locale],
    sku: input.skuOf(line.variantId) ?? "",
    brand_name: line.brandName,
    image_url: line.image?.url ?? "",
    unit_price_cents: line.unitPriceCents!,
    quantity: line.quantity,
    line_discount_cents: discounts[i]!,
  }));

  if (items.some((item) => !item.sku)) throw new Error("Unknown SKU in quote");

  const taxCents = quote.tax?.status === "calculated" ? quote.tax.totalCents : 0;
  const shipping = quote.selectedShipping;
  const order: DraftOrder = {
    checkout_reference: input.checkoutReference,
    user_id: input.userId,
    email: input.email.trim().toLowerCase(),
    locale,
    market: quote.market,
    currency: quote.currency,
    subtotal_cents: quote.merchandiseCents,
    discount_cents: quote.discountCents,
    shipping_cents: shipping?.amountCents ?? 0,
    tax_cents: taxCents,
    total_cents: quote.totalCents,
    shipping_address: input.address,
    tax_breakdown:
      quote.tax?.status === "calculated"
        ? quote.tax.lines.map((line) => ({ type: line.type, label: line.label, ratePpm: line.ratePpm, amountCents: line.amountCents }))
        : [],
    shipping_method: shipping
      ? { rateId: shipping.rateId, name: shipping.name, carrier: shipping.carrier, amountCents: shipping.amountCents }
      : null,
    delivery_estimate: quote.deliveryEstimate,
    promotion_id: quote.promotion?.id ?? null,
    promotion_code: quote.promotion?.code ?? null,
    customer_note: input.customerNote?.trim() || null,
    livemode: input.livemode,
  };

  const check = order.subtotal_cents - order.discount_cents + order.shipping_cents + order.tax_cents;
  if (check !== order.total_cents) throw new Error("Inconsistent quote totals");
  if (items.reduce((sum, item) => sum + item.line_discount_cents, 0) !== order.discount_cents) {
    throw new Error("Discount allocation does not add up");
  }
  return { order, items };
}

/**
 * Lines shown on the payment page: products, shipping and each tax. The
 * discount is applied separately (one-time coupon), so the page total equals
 * the order total to the cent.
 */
export function paymentPageLines(order: DraftOrder, items: DraftItem[], labels: { shipping: string }): PaymentPageLine[] {
  const lines: PaymentPageLine[] = items.map((item) => ({
    name: `${item.product_name} — ${item.variant_name}`.slice(0, 250),
    unitAmountCents: item.unit_price_cents,
    quantity: item.quantity,
  }));
  if (order.shipping_cents > 0) {
    const method = order.shipping_method?.name[order.locale];
    lines.push({ name: method ? `${labels.shipping} — ${method}` : labels.shipping, unitAmountCents: order.shipping_cents, quantity: 1 });
  }
  for (const tax of order.tax_breakdown) {
    if (tax.amountCents > 0) {
      const rate = (tax.ratePpm / 10_000).toLocaleString(order.locale === "fr" ? "fr-CA" : "en-CA", { maximumFractionDigits: 3 });
      lines.push({ name: `${tax.label[order.locale]} (${rate} %)`, unitAmountCents: tax.amountCents, quantity: 1 });
    }
  }
  return lines;
}

/** Sum the payment page will charge, given the lines and the discount. */
export function paymentPageTotal(lines: PaymentPageLine[], discountCents: number): number {
  return lines.reduce((sum, line) => sum + line.unitAmountCents * line.quantity, 0) - discountCents;
}
