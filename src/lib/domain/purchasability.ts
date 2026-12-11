import type { Brand, Market, Product, ProductVariant } from "./types";

/** Why a specific product variant cannot be sold in a market. */
export type ProductBlocker =
  | "not_published"
  | "demo_product"
  | "brand_not_authorized"
  | "not_approved_for_market"
  | "no_price_for_market"
  | "unavailable"
  | "no_supplier_for_market";

/** Why the store as a whole cannot take payments right now. */
export type StoreBlocker = "sales_closed" | "payments_disabled" | "maintenance";

export interface StoreStatus {
  /** Owner-controlled switch (store_settings.sales_enabled). Closed by default. */
  salesEnabled: boolean;
  paymentsMode: "disabled" | "test" | "live";
  maintenance: boolean;
  /** Development / test / preview with demo data. Never true in production. */
  demoMode: boolean;
}

export function getProductBlockers(
  product: Product,
  variant: ProductVariant,
  brand: Brand | undefined,
  market: Market,
): ProductBlocker[] {
  const blockers: ProductBlocker[] = [];
  if (product.status !== "published") blockers.push("not_published");
  if (product.isDemo) blockers.push("demo_product");
  if (!brand || (brand.authorization !== "authorized" && brand.authorization !== "private_label")) {
    blockers.push("brand_not_authorized");
  }
  if (product.approvals[market] !== "approved") blockers.push("not_approved_for_market");
  if (variant.prices[market] === undefined) blockers.push("no_price_for_market");
  if (variant.availability !== "available") blockers.push("unavailable");
  if (!variant.sourcing.shipsTo[market]) blockers.push("no_supplier_for_market");
  return blockers;
}

export function getStoreBlockers(store: StoreStatus): StoreBlocker[] {
  const blockers: StoreBlocker[] = [];
  if (store.maintenance) blockers.push("maintenance");
  if (!store.salesEnabled) blockers.push("sales_closed");
  if (store.paymentsMode === "disabled") blockers.push("payments_disabled");
  return blockers;
}

export interface PurchaseState {
  canAddToCart: boolean;
  canBuyNow: boolean;
  /** Sellable product waiting only for the store to open: shown as « Ouverture prochaine ». */
  comingSoon: boolean;
  productBlockers: ProductBlocker[];
  storeBlockers: StoreBlocker[];
}

// Blockers that are inherent to demo products. In demo mode they do not prevent
// trying the cart, but they always prevent paying.
const DEMO_INHERENT: ProductBlocker[] = ["demo_product", "not_approved_for_market", "no_supplier_for_market"];

export function getPurchaseState(
  product: Product,
  variant: ProductVariant,
  brand: Brand | undefined,
  market: Market,
  store: StoreStatus,
): PurchaseState {
  const productBlockers = getProductBlockers(product, variant, brand, market);
  const storeBlockers = getStoreBlockers(store);

  const cartRelevant =
    store.demoMode && product.isDemo
      ? productBlockers.filter((blocker) => !DEMO_INHERENT.includes(blocker))
      : productBlockers;
  const storeAllowsCart = !store.maintenance && (storeBlockers.length === 0 || store.demoMode);

  return {
    canAddToCart: cartRelevant.length === 0 && storeAllowsCart,
    canBuyNow: productBlockers.length === 0 && storeBlockers.length === 0,
    comingSoon: productBlockers.length === 0 && !store.maintenance && !store.salesEnabled,
    productBlockers,
    storeBlockers,
  };
}
