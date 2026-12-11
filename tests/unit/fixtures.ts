import type { StoreStatus } from "@/lib/domain/purchasability";
import type { Brand, Product, ProductVariant } from "@/lib/domain/types";

export const openStore: StoreStatus = { salesEnabled: true, paymentsMode: "test", maintenance: false, demoMode: false };
export const closedStore: StoreStatus = { salesEnabled: false, paymentsMode: "disabled", maintenance: false, demoMode: false };
export const demoStore: StoreStatus = { salesEnabled: false, paymentsMode: "disabled", maintenance: false, demoMode: true };

export const authorizedBrand: Brand = {
  id: "brand-1",
  slug: "brand-1",
  name: "Brand One",
  description: { fr: "", en: "" },
  authorization: "authorized",
};

export function makeVariant(overrides: Partial<ProductVariant> = {}): ProductVariant {
  return {
    id: "variant-1",
    sku: "SKU-1",
    barcode: null,
    name: { fr: "30 ml", en: "30 ml" },
    size: { value: 30, unit: "ml" },
    weightGrams: 100,
    availability: "available",
    prices: { CA: 3000, US: 2500 },
    sourcing: { shipsTo: { CA: true, US: true }, processingDays: { min: 1, max: 2 } },
    ...overrides,
  };
}

export function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: "product-1",
    slug: "product-1",
    kind: "single",
    typeId: "skincare",
    brandId: authorizedBrand.id,
    categoryIds: ["serums"],
    primaryCategoryId: "serums",
    name: { fr: "Sérum", en: "Serum" },
    shortDescription: { fr: "", en: "" },
    description: { fr: "", en: "" },
    howToUse: { fr: "", en: "" },
    warnings: { fr: "", en: "" },
    regulatoryInfo: { fr: "", en: "" },
    returnPolicyNote: null,
    countryOfOrigin: "CA",
    skinTypes: ["all"],
    concerns: ["hydration"],
    ingredients: ["Aqua"],
    regulatoryClass: "cosmetic",
    approvals: { CA: "approved", US: "approved" },
    status: "published",
    isDemo: false,
    publishedAt: "2026-11-01T00:00:00Z",
    images: [],
    variants: [makeVariant()],
    relatedProductIds: [],
    bundleItems: [],
    attributes: [],
    seo: { title: null, description: null },
    ...overrides,
  };
}
