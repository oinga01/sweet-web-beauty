import { applyBasisPoints } from "./money";
import type { Localized, Market } from "./types";

export interface Promotion {
  id: string;
  /** Upper-case code, or null for an automatic promotion. */
  code: string | null;
  label: Localized;
  kind: "percentage" | "fixed_amount" | "free_shipping";
  percentOffBps: number | null;
  amountOffCents: number | null;
  markets: Market[];
  minSubtotalCents: number;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  usageLimit: number | null;
  usageCount: number;
  scope: "all" | "category" | "product";
  targetProductIds: string[];
  targetCategoryIds: string[];
}

export type PromotionRejection =
  | "not_found"
  | "inactive"
  | "not_started"
  | "expired"
  | "wrong_market"
  | "usage_limit_reached"
  | "minimum_not_met"
  | "no_eligible_items";

export interface PromotionLine {
  productId: string;
  categoryIds: string[];
  lineTotalCents: number;
}

export type PromotionResult =
  | { ok: true; promotion: Promotion; discountCents: number; freeShipping: boolean }
  | { ok: false; reason: PromotionRejection };

export function normalizePromotionCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function evaluatePromotion(
  promotion: Promotion,
  context: { market: Market; now: Date; lines: PromotionLine[] },
): PromotionResult {
  if (!promotion.active) return { ok: false, reason: "inactive" };
  if (new Date(promotion.startsAt) > context.now) return { ok: false, reason: "not_started" };
  if (promotion.endsAt && new Date(promotion.endsAt) <= context.now) return { ok: false, reason: "expired" };
  if (!promotion.markets.includes(context.market)) return { ok: false, reason: "wrong_market" };
  if (promotion.usageLimit !== null && promotion.usageCount >= promotion.usageLimit) {
    return { ok: false, reason: "usage_limit_reached" };
  }

  const subtotal = context.lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  if (subtotal < promotion.minSubtotalCents) return { ok: false, reason: "minimum_not_met" };

  const eligible = context.lines
    .filter((line) => {
      if (promotion.scope === "all") return true;
      if (promotion.scope === "product") return promotion.targetProductIds.includes(line.productId);
      return line.categoryIds.some((id) => promotion.targetCategoryIds.includes(id));
    })
    .reduce((sum, line) => sum + line.lineTotalCents, 0);
  if (eligible === 0) return { ok: false, reason: "no_eligible_items" };

  switch (promotion.kind) {
    case "free_shipping":
      return { ok: true, promotion, discountCents: 0, freeShipping: true };
    case "percentage":
      return {
        ok: true,
        promotion,
        discountCents: Math.min(eligible, applyBasisPoints(eligible, promotion.percentOffBps ?? 0)),
        freeShipping: false,
      };
    case "fixed_amount":
      return { ok: true, promotion, discountCents: Math.min(eligible, promotion.amountOffCents ?? 0), freeShipping: false };
  }
}

/** Applies the requested code if any, otherwise the best valid automatic promotion. */
export function selectPromotion(
  promotions: Promotion[],
  code: string | null,
  context: { market: Market; now: Date; lines: PromotionLine[] },
): PromotionResult | null {
  if (code) {
    const wanted = normalizePromotionCode(code);
    const promotion = promotions.find((p) => p.code === wanted);
    return promotion ? evaluatePromotion(promotion, context) : { ok: false, reason: "not_found" };
  }
  let best: PromotionResult | null = null;
  for (const promotion of promotions.filter((p) => p.code === null)) {
    const result = evaluatePromotion(promotion, context);
    if (result.ok && (!best || !best.ok || result.discountCents > best.discountCents)) best = result;
  }
  return best;
}
