import type { AttributeDefinition, Category, CatalogData, Locale, Market, Product, SkinConcern, SkinType } from "../domain/types";
import { attributeIndex, attributeSearchText, matchesAttributeFilters, type AttributeFilters } from "./product-types";

export const SORT_KEYS = ["featured", "newest", "price_asc", "price_desc", "popular"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export interface ProductQuery {
  market: Market;
  locale: Locale;
  q?: string;
  category?: string;
  brand?: string;
  skin?: SkinType;
  concern?: SkinConcern;
  /** Characteristics of the product type, by attribute key (e.g. hair_type: curly). */
  attributes?: AttributeFilters;
  minPriceCents?: number;
  maxPriceCents?: number;
  availableOnly?: boolean;
  kind?: "single" | "bundle";
  /** Restrict to these product ids (e.g. real best sellers). */
  onlyIds?: string[];
  /** Product ids ranked by real sales, best first. */
  popularIds?: string[];
  sort?: SortKey;
  page?: number;
  pageSize?: number;
}

export interface ProductQueryResult {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export const NEW_PRODUCT_WINDOW_DAYS = 45;

export function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

/** Lowest variant price for a market, or null if the product has no price there. */
export function minPriceCents(product: Product, market: Market): number | null {
  const prices = product.variants
    .map((variant) => variant.prices[market])
    .filter((price): price is number => price !== undefined);
  return prices.length ? Math.min(...prices) : null;
}

export function hasMultiplePrices(product: Product, market: Market): boolean {
  return new Set(product.variants.map((variant) => variant.prices[market])).size > 1;
}

export function isInStock(product: Product, market: Market): boolean {
  return product.variants.some((variant) => variant.availability === "available" && variant.prices[market] !== undefined);
}

export function isNewProduct(product: Product, now: Date): boolean {
  const ageMs = now.getTime() - new Date(product.publishedAt).getTime();
  return ageMs >= 0 && ageMs <= NEW_PRODUCT_WINDOW_DAYS * 86_400_000;
}

/** A category and all of its descendants. */
export function categoryTree(categories: Category[], slug: string): Set<string> {
  const root = categories.find((category) => category.slug === slug);
  if (!root) return new Set();
  const ids = new Set([root.id]);
  let added = true;
  while (added) {
    added = false;
    for (const category of categories) {
      if (category.parentId && ids.has(category.parentId) && !ids.has(category.id)) {
        ids.add(category.id);
        added = true;
      }
    }
  }
  return ids;
}

function searchScore(
  product: Product,
  brandName: string,
  tokens: string[],
  locale: Locale,
  definitions: Map<string, AttributeDefinition>,
): number {
  const name = normalizeText(product.name[locale]);
  const otherName = normalizeText(product.name[locale === "fr" ? "en" : "fr"]);
  const haystack = normalizeText(
    [
      brandName,
      product.shortDescription.fr,
      product.shortDescription.en,
      product.ingredients.join(" "),
      attributeSearchText(product, definitions),
    ].join(" "),
  );
  let score = 0;
  for (const token of tokens) {
    if (name.startsWith(token)) score += 6;
    else if (name.includes(token)) score += 4;
    else if (otherName.includes(token)) score += 3;
    else if (haystack.includes(token)) score += 1;
    else return 0; // every token must match somewhere
  }
  return score;
}

/** Products matching every filter of the query, unsorted. `scores` receives the search relevance. */
export function filterProducts(data: CatalogData, query: ProductQuery, scores = new Map<string, number>()): Product[] {
  const brandsById = new Map(data.brands.map((brand) => [brand.id, brand]));
  const definitions = attributeIndex(data.productTypes);
  const attributeFilters = query.attributes ?? {};
  const brandId = query.brand ? data.brands.find((brand) => brand.slug === query.brand)?.id ?? "__none__" : null;
  const categoryIds = query.category ? categoryTree(data.categories, query.category) : null;
  const tokens = query.q ? normalizeText(query.q).split(/\s+/).filter(Boolean) : [];
  const only = query.onlyIds ? new Set(query.onlyIds) : null;

  return data.products.filter((product) => {
    if (product.status !== "published") return false;
    if (only && !only.has(product.id)) return false;
    if (brandId && product.brandId !== brandId) return false;
    if (categoryIds && !product.categoryIds.some((id) => categoryIds.has(id))) return false;
    if (query.kind && product.kind !== query.kind) return false;
    if (query.skin && !product.skinTypes.includes(query.skin) && !product.skinTypes.includes("all")) return false;
    if (query.concern && !product.concerns.includes(query.concern)) return false;
    if (!matchesAttributeFilters(product, attributeFilters, definitions)) return false;
    const price = minPriceCents(product, query.market);
    if (price === null) return false; // not offered in this market
    if (query.minPriceCents !== undefined && price < query.minPriceCents) return false;
    if (query.maxPriceCents !== undefined && price > query.maxPriceCents) return false;
    if (query.availableOnly && !isInStock(product, query.market)) return false;
    if (tokens.length) {
      const score = searchScore(product, brandsById.get(product.brandId)?.name ?? "", tokens, query.locale, definitions);
      if (score === 0) return false;
      scores.set(product.id, score);
    }
    return true;
  });
}

export function queryProducts(data: CatalogData, query: ProductQuery): ProductQueryResult {
  const scores = new Map<string, number>();
  let items = filterProducts(data, query, scores);

  const newest = (a: Product, b: Product) => b.publishedAt.localeCompare(a.publishedAt);
  const price = (p: Product) => minPriceCents(p, query.market) ?? 0;
  const popularRank = new Map((query.popularIds ?? []).map((id, index) => [id, index]));

  switch (query.sort ?? "featured") {
    case "newest":
      items = items.sort(newest);
      break;
    case "price_asc":
      items = items.sort((a, b) => price(a) - price(b) || newest(a, b));
      break;
    case "price_desc":
      items = items.sort((a, b) => price(b) - price(a) || newest(a, b));
      break;
    case "popular":
      // Real sales only; unsold products keep their newest-first order after the ranked ones.
      items = items.sort(
        (a, b) =>
          (popularRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (popularRank.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
          newest(a, b),
      );
      break;
    case "featured":
      items = items.sort(
        (a, b) =>
          (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) ||
          Number(isInStock(b, query.market)) - Number(isInStock(a, query.market)) ||
          newest(a, b),
      );
      break;
  }

  const pageSize = Math.min(Math.max(query.pageSize ?? 12, 1), 48);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(query.page ?? 1, 1), pageCount);
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize, pageCount };
}

export function searchSuggestions(data: CatalogData, q: string, market: Market, locale: Locale, limit = 6): Product[] {
  if (normalizeText(q).length < 2) return [];
  return queryProducts(data, { market, locale, q, sort: "featured", pageSize: limit }).items;
}
