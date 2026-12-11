import { describe, expect, it } from "vitest";
import { DEMO_SHIPPING_ZONES, DEMO_TAX_RULES } from "@/lib/catalog/demo-settings";
import { cartQuoteInputSchema } from "@/lib/domain/cart-input";
import { evaluatePromotion, selectPromotion, type Promotion } from "@/lib/domain/promotions";
import { getPurchaseState } from "@/lib/domain/purchasability";
import { buildQuote, MAX_QUANTITY_PER_LINE, type QuoteContext } from "@/lib/domain/quote";
import type { Product } from "@/lib/domain/types";
import { authorizedBrand, closedStore, demoStore, makeProduct, makeVariant, openStore } from "./fixtures";

function context(products: Product[], overrides: Partial<QuoteContext> = {}): QuoteContext {
  const variants = new Map(products.flatMap((p) => p.variants.map((v) => [v.id, { product: p, variant: v }] as const)));
  return {
    market: "CA",
    lines: [],
    destination: { country: "CA", region: "ON" },
    promotionCode: null,
    selectedShippingRateId: null,
    lookup: (id) => {
      const entry = variants.get(id);
      return entry ? { ...entry, brand: authorizedBrand } : null;
    },
    store: openStore,
    taxRules: DEMO_TAX_RULES,
    shippingZones: DEMO_SHIPPING_ZONES,
    promotions: [],
    now: new Date("2026-11-18T12:00:00Z"),
    ...overrides,
  };
}

const promo = (overrides: Partial<Promotion>): Promotion => ({
  id: "promo-1",
  code: "BIENVENUE",
  label: { fr: "Bienvenue", en: "Welcome" },
  kind: "percentage",
  percentOffBps: 1000,
  amountOffCents: null,
  markets: ["CA", "US"],
  minSubtotalCents: 0,
  startsAt: "2026-11-01T00:00:00Z",
  endsAt: "2026-12-01T00:00:00Z",
  active: true,
  usageLimit: null,
  usageCount: 0,
  scope: "all",
  targetProductIds: [],
  targetCategoryIds: [],
  ...overrides,
});

describe("purchase gating", () => {
  const product = makeProduct();
  const variant = product.variants[0]!;

  it("allows buying an approved, priced, available product when the store is open", () => {
    expect(getPurchaseState(product, variant, authorizedBrand, "CA", openStore)).toMatchObject({ canAddToCart: true, canBuyNow: true });
  });

  it("blocks a product that is not approved for the market", () => {
    const blocked = makeProduct({ approvals: { CA: "approved", US: "in_review" } });
    const state = getPurchaseState(blocked, blocked.variants[0]!, authorizedBrand, "US", openStore);
    expect(state.canBuyNow).toBe(false);
    expect(state.productBlockers).toContain("not_approved_for_market");
    expect(getPurchaseState(blocked, blocked.variants[0]!, authorizedBrand, "CA", openStore).canBuyNow).toBe(true);
  });

  it("blocks unauthorized brands, missing prices, stock-outs and unserved markets", () => {
    const state = getPurchaseState(
      product,
      makeVariant({ prices: { CA: 3000 }, availability: "out_of_stock", sourcing: { shipsTo: { CA: true, US: false }, processingDays: null } }),
      { ...authorizedBrand, authorization: "unverified" },
      "US",
      openStore,
    );
    expect(state.productBlockers).toEqual(
      expect.arrayContaining(["brand_not_authorized", "no_price_for_market", "unavailable", "no_supplier_for_market"]),
    );
  });

  it("blocks everything while sales are closed (production)", () => {
    expect(getPurchaseState(product, variant, authorizedBrand, "CA", closedStore)).toMatchObject({ canAddToCart: false, canBuyNow: false });
  });

  it("announces « Ouverture prochaine » only for sellable products, and never during maintenance", () => {
    expect(getPurchaseState(product, variant, authorizedBrand, "CA", closedStore).comingSoon).toBe(true);
    expect(getPurchaseState(product, variant, authorizedBrand, "CA", openStore).comingSoon).toBe(false);
    expect(getPurchaseState(product, variant, authorizedBrand, "CA", { ...closedStore, maintenance: true }).comingSoon).toBe(false);
    const unapproved = makeProduct({ approvals: { CA: "in_review" } });
    expect(getPurchaseState(unapproved, unapproved.variants[0]!, authorizedBrand, "CA", closedStore).comingSoon).toBe(false);
  });

  it("lets demo products into the cart in demo mode, but never to payment", () => {
    const demo = makeProduct({ isDemo: true, approvals: {} });
    const state = getPurchaseState(demo, demo.variants[0]!, authorizedBrand, "CA", demoStore);
    expect(state).toMatchObject({ canAddToCart: true, canBuyNow: false });
    expect(state.productBlockers).toContain("demo_product");
  });
});

describe("server-side quote", () => {
  const product = makeProduct();
  const variantId = product.variants[0]!.id;

  it("strips any price sent by the browser", () => {
    const parsed = cartQuoteInputSchema.parse({ lines: [{ variantId, quantity: 2, unitPriceCents: 1 }], region: "ON" });
    expect(parsed.lines[0]).toEqual({ variantId, quantity: 2 });
  });

  it("computes totals from the catalog (Ontario, HST on goods and shipping)", () => {
    const quote = buildQuote(context([product], { lines: [{ variantId, quantity: 2 }] }));
    expect(quote.merchandiseCents).toBe(6000);
    expect(quote.selectedShipping?.amountCents).toBe(995);
    expect(quote.tax?.totalCents).toBe(Math.floor(((6000 + 995) * 130_000 + 500_000) / 1_000_000));
    expect(quote.totalCents).toBe(6000 + 995 + (quote.tax?.totalCents ?? 0));
    expect(quote.totalIsFinal).toBe(true);
    expect(quote.checkout).toEqual({ allowed: true, blockers: [] });
    expect(quote.currency).toBe("CAD");
  });

  it("uses the market price list when the currency changes", () => {
    const quote = buildQuote(context([product], { market: "US", destination: { country: "US", region: "NY" }, lines: [{ variantId, quantity: 1 }] }));
    expect(quote.currency).toBe("USD");
    expect(quote.merchandiseCents).toBe(2500);
    expect(quote.tax?.status).toBe("not_collected");
  });

  it("never switches currency silently when the address is in another country", () => {
    const quote = buildQuote(context([product], { destination: { country: "US", region: "NY" }, lines: [{ variantId, quantity: 1 }] }));
    expect(quote.issues).toContainEqual({ code: "MARKET_MISMATCH" });
    expect(quote.currency).toBe("CAD");
    expect(quote.checkout.blockers).toContain("market_mismatch");
  });

  it("merges duplicate lines and caps quantities", () => {
    const quote = buildQuote(context([product], { lines: [{ variantId, quantity: 8 }, { variantId, quantity: 8 }] }));
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]!.quantity).toBe(MAX_QUANTITY_PER_LINE);
    expect(quote.issues).toContainEqual({ code: "QUANTITY_ADJUSTED", variantId, quantity: MAX_QUANTITY_PER_LINE });
  });

  it("excludes unknown and blocked items from totals", () => {
    const blocked = makeProduct({ id: "p2", slug: "p2", approvals: { CA: "blocked" }, variants: [makeVariant({ id: "v2" })] });
    const quote = buildQuote(
      context([product, blocked], { lines: [{ variantId, quantity: 1 }, { variantId: "v2", quantity: 1 }, { variantId: "ghost", quantity: 1 }] }),
    );
    expect(quote.merchandiseCents).toBe(3000);
    expect(quote.issues).toEqual(
      expect.arrayContaining([{ code: "UNKNOWN_ITEM", variantId: "ghost" }, { code: "LINE_UNAVAILABLE", variantId: "v2" }]),
    );
    expect(quote.checkout.allowed).toBe(false);
  });

  it("waits for the province before calling the total final", () => {
    const quote = buildQuote(context([product], { destination: null, lines: [{ variantId, quantity: 1 }] }));
    expect(quote.totalIsFinal).toBe(false);
    expect(quote.checkout.blockers).toContain("destination_required");
  });

  it("keeps checkout closed while the store is closed, whatever the cart", () => {
    const quote = buildQuote(context([product], { store: closedStore, lines: [{ variantId, quantity: 1 }] }));
    expect(quote.checkout.allowed).toBe(false);
    expect(quote.checkout.blockers).toEqual(expect.arrayContaining(["sales_closed", "payments_disabled"]));
  });

  it("applies a valid promotion code before taxes", () => {
    const quote = buildQuote(
      context([product], { lines: [{ variantId, quantity: 2 }], promotionCode: "bienvenue", promotions: [promo({})] }),
    );
    expect(quote.discountCents).toBe(600);
    expect(quote.tax?.lines[0]?.amountCents).toBe(Math.floor(((5400 + 995) * 130_000 + 500_000) / 1_000_000));
  });

  it("reports rejected promotion codes", () => {
    const quote = buildQuote(context([product], { lines: [{ variantId, quantity: 1 }], promotionCode: "NOPE", promotions: [promo({})] }));
    expect(quote.issues).toContainEqual({ code: "PROMOTION_REJECTED", reason: "not_found" });
    expect(quote.discountCents).toBe(0);
  });
});

describe("promotions", () => {
  const lines = [{ productId: "product-1", categoryIds: ["serums"], lineTotalCents: 5000 }];
  const now = new Date("2026-11-18T12:00:00Z");

  it("enforces dates, market, minimum and usage limits", () => {
    expect(evaluatePromotion(promo({ startsAt: "2026-12-01T00:00:00Z", endsAt: null }), { market: "CA", now, lines })).toEqual({ ok: false, reason: "not_started" });
    expect(evaluatePromotion(promo({ endsAt: "2026-11-10T00:00:00Z", startsAt: "2026-11-01T00:00:00Z" }), { market: "CA", now, lines })).toEqual({ ok: false, reason: "expired" });
    expect(evaluatePromotion(promo({ markets: ["US"] }), { market: "CA", now, lines })).toEqual({ ok: false, reason: "wrong_market" });
    expect(evaluatePromotion(promo({ minSubtotalCents: 6000 }), { market: "CA", now, lines })).toEqual({ ok: false, reason: "minimum_not_met" });
    expect(evaluatePromotion(promo({ usageLimit: 5, usageCount: 5 }), { market: "CA", now, lines })).toEqual({ ok: false, reason: "usage_limit_reached" });
  });

  it("limits a fixed discount to the eligible amount and scopes by category", () => {
    const fixed = evaluatePromotion(promo({ kind: "fixed_amount", percentOffBps: null, amountOffCents: 9000, markets: ["CA"] }), { market: "CA", now, lines });
    expect(fixed).toMatchObject({ ok: true, discountCents: 5000 });
    const scoped = evaluatePromotion(promo({ scope: "category", targetCategoryIds: ["masques"] }), { market: "CA", now, lines });
    expect(scoped).toEqual({ ok: false, reason: "no_eligible_items" });
  });

  it("picks the best automatic promotion when no code is entered", () => {
    const result = selectPromotion(
      [promo({ id: "a", code: null, percentOffBps: 500 }), promo({ id: "b", code: null, percentOffBps: 1500 })],
      null,
      { market: "CA", now, lines },
    );
    expect(result).toMatchObject({ ok: true, discountCents: 750 });
  });
});
