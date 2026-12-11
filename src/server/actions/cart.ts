"use server";

import { cartQuoteInputSchema } from "@/lib/domain/cart-input";
import { buildQuote, type Quote } from "@/lib/domain/quote";
import { isValidRegion } from "@/lib/domain/regions";
import { getCatalogIndex, getCommerceSettings, getPromotionsForCode, getStoreStatus } from "@/server/catalog";
import { getMarket } from "@/server/market";

export type QuoteResponse = { ok: true; quote: Quote } | { ok: false; error: "invalid_input" };

/**
 * Recomputes the whole cart on the server. The browser only sends identifiers,
 * quantities, a province/state and an optional promo code.
 */
export async function quoteCart(raw: unknown): Promise<QuoteResponse> {
  const parsed = cartQuoteInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid_input" };

  const [index, store, settings, promotions, market] = await Promise.all([
    getCatalogIndex(),
    getStoreStatus(),
    getCommerceSettings(),
    getPromotionsForCode(parsed.data.promotionCode ?? null),
    getMarket(),
  ]);
  const region = parsed.data.region && isValidRegion(market, parsed.data.region) ? parsed.data.region : null;

  const quote = buildQuote({
    market,
    lines: parsed.data.lines,
    destination: region ? { country: market, region } : null,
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
  return { ok: true, quote };
}
