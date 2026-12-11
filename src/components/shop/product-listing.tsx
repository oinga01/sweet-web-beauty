import { PackageOpen, SearchX } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/common/page-parts";
import type { AppHref } from "@/components/layout/nav-items";
import { ProductCard, ProductGrid } from "@/components/product/product-card";
import { buttonVariants } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/primitives";
import { getPathname, Link } from "@/i18n/navigation";
import {
  ATTRIBUTE_PARAM_PREFIX,
  attributeFacets,
  hasSkinProfileProducts,
  parseAttributeFilters,
} from "@/lib/catalog/product-types";
import { filterProducts, queryProducts, SORT_KEYS, type SortKey } from "@/lib/catalog/query";
import { MARKET_CURRENCY, SKIN_CONCERNS, SKIN_TYPES, type Locale } from "@/lib/domain/types";
import { getCatalogIndex, getPopularProductIds } from "@/server/catalog";
import { getMarket } from "@/server/market";
import { AutoSubmitSelect, MobileFilters } from "./listing-controls";

export type ListingRoute =
  | { pathname: "/shop" }
  | { pathname: "/new" }
  | { pathname: "/best-sellers" }
  | { pathname: "/promotions" }
  | { pathname: "/gift-sets" }
  | { pathname: "/search" }
  | { pathname: "/categories/[slug]"; params: { slug: string } }
  | { pathname: "/brands/[slug]"; params: { slug: string } };

export type RawSearchParams = Record<string, string | string[] | undefined>;

const FILTER_KEYS = ["q", "category", "brand", "skin", "concern", "min", "max", "available", "sort"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function first(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.length <= 100 ? v : undefined;
}

function dollarsToCents(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n < 100_000 ? Math.round(n * 100) : undefined;
}

export async function ProductListing({
  route,
  searchParams,
  fixed = {},
  hide = [],
  emptyCatalog,
}: {
  route: ListingRoute;
  searchParams: RawSearchParams;
  fixed?: { category?: string; brand?: string; kind?: "bundle"; onlyIds?: string[]; sort?: SortKey };
  hide?: ("category" | "brand")[];
  emptyCatalog?: ReactNode;
}) {
  const [t, locale, index, market, popularIds] = await Promise.all([
    getTranslations(),
    getLocale() as Promise<Locale>,
    getCatalogIndex(),
    getMarket(),
    getPopularProductIds(),
  ]);

  const raw = Object.fromEntries(FILTER_KEYS.map((key) => [key, first(searchParams[key])])) as Record<FilterKey, string | undefined>;
  const skin = SKIN_TYPES.find((s) => s === raw.skin);
  const concern = SKIN_CONCERNS.find((c) => c === raw.concern);
  const sort = SORT_KEYS.find((s) => s === raw.sort) ?? fixed.sort ?? "featured";
  const page = Math.max(1, Number.parseInt(first(searchParams.page) ?? "1", 10) || 1);

  // Filters adapt to the products of the listing: characteristics of their types
  // (hair type, finish…) and skin filters only where products have a skin profile.
  const scope = filterProducts(index.data, {
    market,
    locale,
    q: raw.q,
    category: fixed.category ?? raw.category,
    brand: fixed.brand ?? raw.brand,
    kind: fixed.kind,
    onlyIds: fixed.onlyIds,
  });
  const facets = attributeFacets(index.data.productTypes, scope);
  const attributeFilters = parseAttributeFilters(searchParams, facets);
  const showSkinFilters = Boolean(skin || concern) || hasSkinProfileProducts(index.productTypesById, scope);

  const result = queryProducts(index.data, {
    market,
    locale,
    q: raw.q,
    category: fixed.category ?? raw.category,
    brand: fixed.brand ?? raw.brand,
    skin,
    concern,
    attributes: attributeFilters,
    kind: fixed.kind,
    minPriceCents: dollarsToCents(raw.min),
    maxPriceCents: dollarsToCents(raw.max),
    availableOnly: raw.available === "1",
    onlyIds: fixed.onlyIds,
    popularIds,
    sort,
    page,
    pageSize: 12,
  });

  const activeQuery: Record<string, string> = {
    ...Object.fromEntries(FILTER_KEYS.filter((key) => raw[key] !== undefined).map((key) => [key, raw[key] as string])),
    ...Object.fromEntries(Object.entries(attributeFilters).map(([key, value]) => [`${ATTRIBUTE_PARAM_PREFIX}${key}`, value])),
  };
  const hrefFor = (query: Record<string, string>) => ({ ...route, query }) as AppHref;
  const action = getPathname({ locale, href: route as AppHref });
  const now = new Date();

  if (index.data.products.length === 0) {
    return (
      emptyCatalog ?? (
        <EmptyState icon={<PackageOpen aria-hidden="true" />} title={t("shop.emptyCatalog")} text={t("shop.emptyCatalogHint")} />
      )
    );
  }

  const categoryOptions = index.data.categories
    .filter((c) => c.parentId === null)
    .sort((a, b) => a.position - b.position)
    .flatMap((parent) => [
      parent,
      ...index.data.categories.filter((c) => c.parentId === parent.id).sort((a, b) => a.position - b.position),
    ]);

  const filtersForm = (idPrefix: string) => (
    <form method="get" action={action} className="mt-6 space-y-5">
      {raw.q ? <input type="hidden" name="q" value={raw.q} /> : null}
      {raw.sort ? <input type="hidden" name="sort" value={raw.sort} /> : null}
      {!hide.includes("category") ? (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-category`}>{t("shop.category")}</Label>
          <Select id={`${idPrefix}-category`} name="category" defaultValue={raw.category ?? ""}>
            <option value="">{t("shop.any")}</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.parentId ? `— ${c.name[locale]}` : c.name[locale]}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {!hide.includes("brand") ? (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-brand`}>{t("shop.brand")}</Label>
          <Select id={`${idPrefix}-brand`} name="brand" defaultValue={raw.brand ?? ""}>
            <option value="">{t("shop.any")}</option>
            {index.data.brands.map((b) => (
              <option key={b.id} value={b.slug}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {showSkinFilters ? (
        <>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-skin`}>{t("shop.skinType")}</Label>
            <Select id={`${idPrefix}-skin`} name="skin" defaultValue={skin ?? ""}>
              <option value="">{t("shop.any")}</option>
              {SKIN_TYPES.filter((s) => s !== "all").map((s) => (
                <option key={s} value={s}>
                  {t(`skin.${s}`)}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-concern`}>{t("shop.concern")}</Label>
            <Select id={`${idPrefix}-concern`} name="concern" defaultValue={concern ?? ""}>
              <option value="">{t("shop.any")}</option>
              {SKIN_CONCERNS.map((c) => (
                <option key={c} value={c}>
                  {t(`concern.${c}`)}
                </option>
              ))}
            </Select>
          </div>
        </>
      ) : null}
      {facets.map((facet) =>
        facet.kind === "boolean" ? (
          <label key={facet.key} className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              name={`${ATTRIBUTE_PARAM_PREFIX}${facet.key}`}
              value="true"
              defaultChecked={attributeFilters[facet.key] === "true"}
              className="size-4 accent-rose-deep"
            />
            {facet.label[locale]}
          </label>
        ) : (
          <div key={facet.key} className="space-y-2">
            <Label htmlFor={`${idPrefix}-attr-${facet.key}`}>{facet.label[locale]}</Label>
            <Select
              id={`${idPrefix}-attr-${facet.key}`}
              name={`${ATTRIBUTE_PARAM_PREFIX}${facet.key}`}
              defaultValue={attributeFilters[facet.key] ?? ""}
            >
              <option value="">{t("shop.any")}</option>
              {facet.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label[locale]}
                </option>
              ))}
            </Select>
          </div>
        ),
      )}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("shop.price", { currency: MARKET_CURRENCY[market] })}</legend>
        <div className="flex gap-2">
          <Input
            name="min"
            inputMode="decimal"
            aria-label={t("shop.minPrice")}
            placeholder="0"
            defaultValue={raw.min ?? ""}
            maxLength={7}
          />
          <Input
            name="max"
            inputMode="decimal"
            aria-label={t("shop.maxPrice")}
            placeholder="200"
            defaultValue={raw.max ?? ""}
            maxLength={7}
          />
        </div>
      </fieldset>
      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" name="available" value="1" defaultChecked={raw.available === "1"} className="size-4 accent-rose-deep" />
        {t("shop.availableOnly")}
      </label>
      <div className="flex gap-3 pt-2">
        <button type="submit" className={buttonVariants({ size: "sm" })}>
          {t("common.apply")}
        </button>
        <Link href={hrefFor(raw.q ? { q: raw.q } : {})} className={buttonVariants({ size: "sm", variant: "ghost" })}>
          {t("common.reset")}
        </Link>
      </div>
    </form>
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <aside className="hidden lg:block" aria-label={t("shop.filters")}>
        <h2 className="font-sans text-xs font-semibold tracking-[0.16em] uppercase">{t("shop.filters")}</h2>
        {filtersForm("desktop")}
      </aside>

      <section aria-labelledby="results-count">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <p id="results-count" className="text-sm text-muted-foreground" aria-live="polite">
            {t("shop.count", { count: result.total })}
          </p>
          <div className="flex items-center gap-3">
            <MobileFilters>{filtersForm("mobile")}</MobileFilters>
            <form method="get" action={action} className="flex items-center gap-2">
              {Object.entries(activeQuery)
                .filter(([key]) => key !== "sort")
                .map(([key, value]) => (
                  <input key={key} type="hidden" name={key} value={value} />
                ))}
              <label htmlFor="sort" className="hidden text-sm text-muted-foreground sm:block">
                {t("shop.sort")}
              </label>
              <AutoSubmitSelect
                id="sort"
                name="sort"
                defaultValue={sort}
                className="h-9 rounded-full border border-cocoa/20 bg-white px-3 text-sm"
              >
                <option value="featured">{t("shop.sortFeatured")}</option>
                <option value="newest">{t("shop.sortNewest")}</option>
                <option value="price_asc">{t("shop.sortPriceAsc")}</option>
                <option value="price_desc">{t("shop.sortPriceDesc")}</option>
                <option value="popular">{t("shop.sortPopular")}</option>
              </AutoSubmitSelect>
              <noscript>
                <button type="submit" className={buttonVariants({ size: "sm", variant: "outline" })}>
                  {t("common.apply")}
                </button>
              </noscript>
            </form>
          </div>
        </div>

        {result.items.length === 0 ? (
          <EmptyState icon={<SearchX aria-hidden="true" />} title={t("shop.noMatch")} text={t("shop.noMatchHint")} />
        ) : (
          <ProductGrid>
            {result.items.map((product, i) => (
              <ProductCard
                key={product.id}
                product={product}
                brand={index.brandsById.get(product.brandId)}
                locale={locale}
                market={market}
                now={now}
                priority={i < 4}
              />
            ))}
          </ProductGrid>
        )}

        {result.pageCount > 1 ? (
          <nav aria-label={t("shop.pagination")} className="mt-12 flex items-center justify-center gap-4 text-sm">
            {result.page > 1 ? (
              <Link
                href={hrefFor({ ...activeQuery, page: String(result.page - 1) })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
                rel="prev"
              >
                {t("shop.previous")}
              </Link>
            ) : null}
            <span className="text-muted-foreground">{t("shop.pageOf", { page: result.page, count: result.pageCount })}</span>
            {result.page < result.pageCount ? (
              <Link
                href={hrefFor({ ...activeQuery, page: String(result.page + 1) })}
                className={buttonVariants({ variant: "outline", size: "sm" })}
                rel="next"
              >
                {t("shop.next")}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </div>
  );
}
