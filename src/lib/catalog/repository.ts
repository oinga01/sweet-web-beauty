import type { AttributeDefinition, Brand, CatalogData, Category, Product, ProductType, ProductVariant } from "../domain/types";
import { DEMO_CATALOG } from "./demo-data";
import { attributeIndex, REFERENCE_PRODUCT_TYPES } from "./product-types";

/** Read access to the catalog. Implementations: demo (dev/test/preview), empty, Supabase (Phase 3). */
export interface CatalogRepository {
  readonly kind: "demo" | "empty" | "supabase";
  load(): Promise<CatalogData>;
  /** Product ids ranked by real, paid sales. Never invented. */
  popularProductIds(limit: number): Promise<string[]>;
}

export const demoCatalogRepository: CatalogRepository = {
  kind: "demo",
  load: async () => DEMO_CATALOG,
  // Demo products have never been sold: there is no popularity data to show.
  popularProductIds: async () => [],
};

export const emptyCatalogRepository: CatalogRepository = {
  kind: "empty",
  load: async () => ({ brands: [], categories: [], products: [], productTypes: REFERENCE_PRODUCT_TYPES }),
  popularProductIds: async () => [],
};

export interface CatalogIndex {
  data: CatalogData;
  productsBySlug: Map<string, Product>;
  productsById: Map<string, Product>;
  variantsById: Map<string, { product: Product; variant: ProductVariant }>;
  brandsById: Map<string, Brand>;
  brandsBySlug: Map<string, Brand>;
  categoriesById: Map<string, Category>;
  categoriesBySlug: Map<string, Category>;
  productTypesById: Map<string, ProductType>;
  attributesById: Map<string, AttributeDefinition>;
}

export function indexCatalog(data: CatalogData): CatalogIndex {
  const variantsById = new Map<string, { product: Product; variant: ProductVariant }>();
  for (const product of data.products) {
    for (const variant of product.variants) variantsById.set(variant.id, { product, variant });
  }
  return {
    data,
    productsBySlug: new Map(data.products.map((p) => [p.slug, p])),
    productsById: new Map(data.products.map((p) => [p.id, p])),
    variantsById,
    brandsById: new Map(data.brands.map((b) => [b.id, b])),
    brandsBySlug: new Map(data.brands.map((b) => [b.slug, b])),
    categoriesById: new Map(data.categories.map((c) => [c.id, c])),
    categoriesBySlug: new Map(data.categories.map((c) => [c.slug, c])),
    productTypesById: new Map(data.productTypes.map((t) => [t.id, t])),
    attributesById: attributeIndex(data.productTypes),
  };
}
