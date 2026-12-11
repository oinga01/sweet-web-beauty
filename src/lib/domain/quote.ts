import {
  getPurchaseState,
  getStoreBlockers,
  type ProductBlocker,
  type StoreBlocker,
  type StoreStatus,
} from "./purchasability";
import { selectPromotion, type Promotion, type PromotionRejection } from "./promotions";
import { estimateDelivery, quoteShipping, type ShippingOption, type ShippingZone } from "./shipping";
import { calculateTaxes, type TaxResult, type TaxRule } from "./tax";
import {
  MARKET_CURRENCY,
  type Brand,
  type Currency,
  type DayRange,
  type Localized,
  type Market,
  type Product,
  type ProductImage,
  type ProductVariant,
} from "./types";

export const MAX_QUANTITY_PER_LINE = 10;
export const MAX_CART_LINES = 50;

export interface CartLineInput {
  variantId: string;
  quantity: number;
}

export interface QuoteDestination {
  country: Market;
  region: string | null;
}

export interface CatalogEntry {
  product: Product;
  variant: ProductVariant;
  brand: Brand | undefined;
}

export interface QuoteContext {
  market: Market;
  /** What the browser sent: identifiers and quantities only. Never prices. */
  lines: CartLineInput[];
  destination: QuoteDestination | null;
  promotionCode: string | null;
  selectedShippingRateId: string | null;
  lookup: (variantId: string) => CatalogEntry | null;
  store: StoreStatus;
  taxRules: TaxRule[];
  shippingZones: ShippingZone[];
  promotions: Promotion[];
  now: Date;
}

export interface QuoteLine {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: Localized;
  variantName: Localized;
  brandName: string;
  image: ProductImage | null;
  quantity: number;
  unitPriceCents: number | null;
  lineTotalCents: number;
  /** Counted in the totals (can be added to the cart in this market). */
  included: boolean;
  /** Can actually be paid for (no demo, approved, store open…). */
  purchasable: boolean;
  isDemo: boolean;
  blockers: ProductBlocker[];
}

export type QuoteIssue =
  | { code: "UNKNOWN_ITEM"; variantId: string }
  | { code: "LINE_UNAVAILABLE"; variantId: string }
  | { code: "QUANTITY_ADJUSTED"; variantId: string; quantity: number }
  | { code: "TOO_MANY_LINES" }
  | { code: "MARKET_MISMATCH" }
  | { code: "PROMOTION_REJECTED"; reason: PromotionRejection }
  | { code: "NO_SHIPPING_OPTION" };

export type CheckoutBlocker =
  | StoreBlocker
  | "empty_cart"
  | "items_not_purchasable"
  | "destination_required"
  | "market_mismatch"
  | "no_shipping_option"
  | "taxes_pending";

export interface Quote {
  market: Market;
  currency: Currency;
  lines: QuoteLine[];
  itemCount: number;
  merchandiseCents: number;
  discountCents: number;
  promotion: { id: string; code: string | null; label: Localized } | null;
  shippingOptions: ShippingOption[];
  selectedShipping: ShippingOption | null;
  tax: TaxResult | null;
  totalCents: number;
  /** True only when shipping and taxes are known for a full destination. */
  totalIsFinal: boolean;
  deliveryEstimate: DayRange | null;
  issues: QuoteIssue[];
  checkout: { allowed: boolean; blockers: CheckoutBlocker[] };
}

function sanitizeLines(lines: CartLineInput[], issues: QuoteIssue[]): CartLineInput[] {
  const merged = new Map<string, number>();
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) continue;
    merged.set(line.variantId, (merged.get(line.variantId) ?? 0) + line.quantity);
  }
  let result = [...merged.entries()].map(([variantId, quantity]) => {
    if (quantity > MAX_QUANTITY_PER_LINE) {
      issues.push({ code: "QUANTITY_ADJUSTED", variantId, quantity: MAX_QUANTITY_PER_LINE });
      return { variantId, quantity: MAX_QUANTITY_PER_LINE };
    }
    return { variantId, quantity };
  });
  if (result.length > MAX_CART_LINES) {
    issues.push({ code: "TOO_MANY_LINES" });
    result = result.slice(0, MAX_CART_LINES);
  }
  return result;
}

/**
 * Builds a full, server-side quote. Every amount is recomputed from the catalog;
 * nothing the browser sends besides identifiers and quantities is trusted.
 */
export function buildQuote(ctx: QuoteContext): Quote {
  const issues: QuoteIssue[] = [];
  const currency = MARKET_CURRENCY[ctx.market];
  const lines: QuoteLine[] = [];
  const processing: (DayRange | null)[] = [];
  let weightGrams = 0;

  for (const input of sanitizeLines(ctx.lines, issues)) {
    const entry = ctx.lookup(input.variantId);
    if (!entry) {
      issues.push({ code: "UNKNOWN_ITEM", variantId: input.variantId });
      continue;
    }
    const { product, variant, brand } = entry;
    const state = getPurchaseState(product, variant, brand, ctx.market, ctx.store);
    const unitPriceCents = variant.prices[ctx.market] ?? null;
    const included = state.canAddToCart && unitPriceCents !== null;
    if (!included) issues.push({ code: "LINE_UNAVAILABLE", variantId: variant.id });

    lines.push({
      variantId: variant.id,
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      variantName: variant.name,
      brandName: brand?.name ?? "",
      image: product.images[0] ?? null,
      quantity: input.quantity,
      unitPriceCents,
      lineTotalCents: included && unitPriceCents !== null ? unitPriceCents * input.quantity : 0,
      included,
      purchasable: included && state.productBlockers.length === 0,
      isDemo: product.isDemo,
      blockers: state.productBlockers,
    });

    if (included) {
      weightGrams += variant.weightGrams * input.quantity;
      processing.push(variant.sourcing.processingDays);
    }
  }

  const includedLines = lines.filter((line) => line.included);
  const merchandiseCents = includedLines.reduce((sum, line) => sum + line.lineTotalCents, 0);

  // Promotions
  let discountCents = 0;
  let freeShipping = false;
  let promotion: Quote["promotion"] = null;
  const promoResult = selectPromotion(ctx.promotions, ctx.promotionCode, {
    market: ctx.market,
    now: ctx.now,
    lines: includedLines.map((line) => {
      const entry = ctx.lookup(line.variantId);
      return { productId: line.productId, categoryIds: entry?.product.categoryIds ?? [], lineTotalCents: line.lineTotalCents };
    }),
  });
  if (promoResult?.ok) {
    discountCents = promoResult.discountCents;
    freeShipping = promoResult.freeShipping;
    promotion = { id: promoResult.promotion.id, code: promoResult.promotion.code, label: promoResult.promotion.label };
  } else if (promoResult && !promoResult.ok) {
    issues.push({ code: "PROMOTION_REJECTED", reason: promoResult.reason });
  }
  const goodsCents = merchandiseCents - discountCents;

  // Destination: the currency never changes silently.
  const destination = ctx.destination;
  const marketMismatch = destination !== null && destination.country !== ctx.market;
  if (marketMismatch) issues.push({ code: "MARKET_MISMATCH" });

  let shippingOptions: ShippingOption[] = [];
  let selectedShipping: ShippingOption | null = null;
  let tax: TaxResult | null = null;

  if (!marketMismatch && includedLines.length > 0) {
    shippingOptions = quoteShipping({
      zones: ctx.shippingZones,
      country: ctx.market,
      region: destination?.region ?? null,
      weightGrams,
      merchandiseCents: goodsCents,
      freeShipping,
    });
    selectedShipping =
      shippingOptions.find((option) => option.rateId === ctx.selectedShippingRateId) ?? shippingOptions[0] ?? null;
    if (!selectedShipping) issues.push({ code: "NO_SHIPPING_OPTION" });

    tax = calculateTaxes({
      country: ctx.market,
      region: destination?.region ?? null,
      goodsCents,
      shippingCents: selectedShipping?.amountCents ?? 0,
      rules: ctx.taxRules,
    });
  }

  const shippingCents = selectedShipping?.amountCents ?? 0;
  const taxCents = tax?.status === "calculated" ? tax.totalCents : 0;
  const totalCents = goodsCents + shippingCents + taxCents;
  const totalIsFinal =
    !marketMismatch &&
    Boolean(destination?.region) &&
    selectedShipping !== null &&
    tax !== null &&
    tax.status !== "region_required";

  // Checkout gate
  const blockers = new Set<CheckoutBlocker>();
  for (const blocker of getStoreBlockers(ctx.store)) blockers.add(blocker);
  if (includedLines.length === 0) blockers.add("empty_cart");
  if (lines.some((line) => !line.purchasable)) blockers.add("items_not_purchasable");
  if (marketMismatch) blockers.add("market_mismatch");
  else if (!destination?.region) blockers.add("destination_required");
  if (includedLines.length > 0 && !marketMismatch && !selectedShipping) blockers.add("no_shipping_option");
  if (tax?.status === "region_required") blockers.add("taxes_pending");

  return {
    market: ctx.market,
    currency,
    lines,
    itemCount: includedLines.reduce((sum, line) => sum + line.quantity, 0),
    merchandiseCents,
    discountCents,
    promotion,
    shippingOptions,
    selectedShipping,
    tax,
    totalCents,
    totalIsFinal,
    deliveryEstimate: selectedShipping ? estimateDelivery(processing, selectedShipping.transitDays) : null,
    issues,
    checkout: { allowed: blockers.size === 0 && totalIsFinal, blockers: [...blockers] },
  };
}
