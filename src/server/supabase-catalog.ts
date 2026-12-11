import "server-only";
import type { CatalogRepository } from "@/lib/catalog/repository";
import type { Promotion } from "@/lib/domain/promotions";
import type { ShippingZone } from "@/lib/domain/shipping";
import type { TaxRule, TaxType } from "@/lib/domain/tax";
import {
  MARKET_CURRENCY,
  type Availability,
  type Brand,
  type BrandAuthorization,
  type CatalogData,
  type Category,
  type ComplianceStatus,
  type Localized,
  type Market,
  type Product,
  type ProductType,
  type RegulatoryProfile,
  type SizeUnit,
  type SkinConcern,
  type SkinType,
} from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { getSupabasePublicClient } from "@/lib/supabase/server";

// Reads the catalog with the PUBLIC key: Row Level Security only returns published
// products, active variants, and approvals whose status is "approved".

const L = (fr: string | null, en: string | null): Localized => ({ fr: fr ?? "", en: en ?? "" });
const optionalL = (fr: string | null, en: string | null): Localized | null => (fr || en ? L(fr, en) : null);

interface VariantRow {
  id: string;
  sku: string;
  barcode: string | null;
  name_fr: string;
  name_en: string;
  size_value: number | string | null;
  size_unit: SizeUnit | null;
  weight_grams: number;
  availability: Availability;
  position: number;
  product_prices: { market: Market; amount_cents: number }[];
}

interface ProductRow {
  id: string;
  slug: string;
  kind: "single" | "bundle";
  brand_id: string;
  primary_category_id: string | null;
  name_fr: string;
  name_en: string;
  short_description_fr: string | null;
  short_description_en: string | null;
  description_fr: string | null;
  description_en: string | null;
  how_to_use_fr: string | null;
  how_to_use_en: string | null;
  warnings_fr: string | null;
  warnings_en: string | null;
  regulatory_info_fr: string | null;
  regulatory_info_en: string | null;
  return_policy_note_fr: string | null;
  return_policy_note_en: string | null;
  country_of_origin: string | null;
  skin_types: SkinType[];
  concerns: SkinConcern[];
  regulatory_class: "cosmetic" | "requires_special_review";
  status: "draft" | "published" | "archived";
  is_demo: boolean;
  published_at: string | null;
  seo_title_fr: string | null;
  seo_title_en: string | null;
  seo_description_fr: string | null;
  seo_description_en: string | null;
  product_variants: VariantRow[];
  product_images: { url: string; alt_fr: string; alt_en: string; position: number; is_demo_placeholder: boolean }[];
  product_ingredients: { position: number; inci_name: string }[];
  product_categories: { category_id: string }[];
  product_market_approvals: { market: Market; status: ComplianceStatus }[];
  bundle_items: { variant_id: string; quantity: number }[];
  product_relations: { related_product_id: string; position: number }[];
  product_type_id: string;
  product_attribute_values: AttributeValueRow[];
}

interface AttributeValueRow {
  attribute_id: string;
  value_text_fr: string | null;
  value_text_en: string | null;
  value_number: number | string | null;
  value_boolean: boolean | null;
  value_options: string[] | null;
}

interface ProductTypeRow {
  id: string;
  key: string;
  name_fr: string;
  name_en: string;
  description_fr: string | null;
  description_en: string | null;
  has_skin_profile: boolean;
  has_ingredients: boolean;
  has_usage: boolean;
  has_warnings: boolean;
  has_size: boolean;
  regulatory_profile: RegulatoryProfile;
  return_window_days: number | null;
  returns_opened_allowed: boolean;
  position: number;
  is_active: boolean;
  attribute_definitions: {
    id: string;
    key: string;
    label_fr: string;
    label_en: string;
    kind: ProductType["attributes"][number]["kind"];
    options: { value: string; label_fr: string; label_en: string }[] | null;
    unit: string | null;
    filterable: boolean;
    required: boolean;
    position: number;
  }[];
}

interface SourcingRow {
  variant_id: string;
  ships_to_ca: boolean;
  ships_to_us: boolean;
  processing_days_min: number | null;
  processing_days_max: number | null;
}

const PRODUCT_SELECT = `
  id, slug, kind, brand_id, primary_category_id, product_type_id, name_fr, name_en,
  short_description_fr, short_description_en, description_fr, description_en,
  how_to_use_fr, how_to_use_en, warnings_fr, warnings_en,
  regulatory_info_fr, regulatory_info_en, return_policy_note_fr, return_policy_note_en,
  country_of_origin, skin_types, concerns, regulatory_class, status, is_demo, published_at,
  seo_title_fr, seo_title_en, seo_description_fr, seo_description_en,
  product_variants!product_variants_product_id_fkey ( id, sku, barcode, name_fr, name_en, size_value, size_unit,
    weight_grams, availability, position, product_prices ( market, amount_cents ) ),
  product_images!product_images_product_id_fkey ( url, alt_fr, alt_en, position, is_demo_placeholder ),
  product_ingredients!product_ingredients_product_id_fkey ( position, inci_name ),
  product_categories!product_categories_product_id_fkey ( category_id ),
  product_market_approvals!product_market_approvals_product_id_fkey ( market, status ),
  bundle_items!bundle_items_bundle_product_id_fkey ( variant_id, quantity ),
  product_relations!product_relations_product_id_fkey ( related_product_id, position ),
  product_attribute_values!product_attribute_values_product_id_fkey ( attribute_id, value_text_fr, value_text_en,
    value_number, value_boolean, value_options )
`;

const PRODUCT_TYPE_SELECT = `
  id, key, name_fr, name_en, description_fr, description_en,
  has_skin_profile, has_ingredients, has_usage, has_warnings, has_size,
  regulatory_profile, return_window_days, returns_opened_allowed, position, is_active,
  attribute_definitions ( id, key, label_fr, label_en, kind, options, unit, filterable, required, position )
`;

function toProductType(row: ProductTypeRow): ProductType {
  return {
    id: row.id,
    key: row.key,
    name: L(row.name_fr, row.name_en),
    description: L(row.description_fr, row.description_en),
    sections: {
      skinProfile: row.has_skin_profile,
      ingredients: row.has_ingredients,
      usage: row.has_usage,
      warnings: row.has_warnings,
      size: row.has_size,
    },
    regulatoryProfile: row.regulatory_profile,
    returnWindowDays: row.return_window_days,
    returnsOpenedAllowed: row.returns_opened_allowed,
    position: row.position,
    isActive: row.is_active,
    attributes: [...(row.attribute_definitions ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((a) => ({
        id: a.id,
        key: a.key,
        label: L(a.label_fr, a.label_en),
        kind: a.kind,
        options: (a.options ?? []).map((o) => ({ value: o.value, label: L(o.label_fr, o.label_en) })),
        unit: a.unit,
        filterable: a.filterable,
        required: a.required,
        position: a.position,
      })),
  };
}
// Explicit foreign-key hints: products and variants are linked several ways
// (direct, through bundles and through images), which PostgREST cannot guess.

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`Supabase: unable to load ${what}${error ? ` (${error.message})` : ""}`);
}

function toProduct(row: ProductRow, sourcing: Map<string, SourcingRow>): Product {
  const byPosition = <T extends { position: number }>(items: T[]) => [...items].sort((a, b) => a.position - b.position);
  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    typeId: row.product_type_id,
    brandId: row.brand_id,
    categoryIds: row.product_categories.map((c) => c.category_id),
    primaryCategoryId: row.primary_category_id,
    name: L(row.name_fr, row.name_en),
    shortDescription: L(row.short_description_fr, row.short_description_en),
    description: L(row.description_fr, row.description_en),
    howToUse: L(row.how_to_use_fr, row.how_to_use_en),
    warnings: L(row.warnings_fr, row.warnings_en),
    regulatoryInfo: L(row.regulatory_info_fr, row.regulatory_info_en),
    returnPolicyNote: optionalL(row.return_policy_note_fr, row.return_policy_note_en),
    countryOfOrigin: row.country_of_origin,
    skinTypes: row.skin_types,
    concerns: row.concerns,
    ingredients: byPosition(row.product_ingredients).map((i) => i.inci_name),
    regulatoryClass: row.regulatory_class,
    approvals: Object.fromEntries(row.product_market_approvals.map((a) => [a.market, a.status])),
    status: row.status,
    isDemo: row.is_demo,
    publishedAt: row.published_at ?? new Date(0).toISOString(),
    images: byPosition(row.product_images).map((i) => ({
      url: i.url,
      alt: L(i.alt_fr, i.alt_en),
      isDemo: i.is_demo_placeholder,
    })),
    variants: byPosition(row.product_variants).map((v) => {
      const s = sourcing.get(v.id);
      return {
        id: v.id,
        sku: v.sku,
        barcode: v.barcode,
        name: L(v.name_fr, v.name_en),
        size: v.size_value !== null && v.size_unit ? { value: Number(v.size_value), unit: v.size_unit } : null,
        weightGrams: v.weight_grams,
        availability: v.availability,
        prices: Object.fromEntries(v.product_prices.map((p) => [p.market, Number(p.amount_cents)])),
        sourcing: {
          shipsTo: { CA: Boolean(s?.ships_to_ca), US: Boolean(s?.ships_to_us) },
          processingDays:
            s && s.processing_days_min !== null && s.processing_days_max !== null
              ? { min: s.processing_days_min, max: s.processing_days_max }
              : null,
        },
      };
    }),
    relatedProductIds: byPosition(row.product_relations).map((r) => r.related_product_id),
    bundleItems: row.bundle_items.map((b) => ({ variantId: b.variant_id, quantity: b.quantity })),
    attributes: (row.product_attribute_values ?? []).map((a) => ({
      attributeId: a.attribute_id,
      text: optionalL(a.value_text_fr, a.value_text_en),
      number: a.value_number === null ? null : Number(a.value_number),
      boolean: a.value_boolean,
      options: a.value_options ?? [],
    })),
    seo: {
      title: optionalL(row.seo_title_fr, row.seo_title_en),
      description: optionalL(row.seo_description_fr, row.seo_description_en),
    },
  };
}

async function loadCatalog(): Promise<CatalogData> {
  const db = getSupabasePublicClient();
  const [brands, categories, products, productTypes] = await Promise.all([
    db.from("brands").select("id, slug, name, description_fr, description_en, authorization_status"),
    db
      .from("categories")
      .select(
        "id, parent_id, slug, name_fr, name_en, description_fr, description_en, position, requires_special_review, default_product_type_id",
      ),
    db.from("products").select(PRODUCT_SELECT).order("published_at", { ascending: false }),
    db.from("product_types").select(PRODUCT_TYPE_SELECT).order("position"),
  ]);
  if (brands.error) fail("brands", brands.error);
  if (categories.error) fail("categories", categories.error);
  if (products.error) fail("products", products.error);
  if (productTypes.error) fail("product types", productTypes.error);

  let rows = (products.data ?? []) as unknown as ProductRow[];
  // Demo products appear only in demo mode (DEMO_CATALOG=on, never in production): a preview
  // with DEMO_CATALOG=off shows only real products, or the empty « Ouverture prochaine » shop.
  if (!getEnv().demoMode) rows = rows.filter((p) => !p.is_demo);

  const variantIds = rows.flatMap((p) => p.product_variants.map((v) => v.id));
  const sourcing = new Map<string, SourcingRow>();
  if (variantIds.length) {
    const { data, error } = await db.rpc("get_variant_sourcing", { p_variant_ids: variantIds });
    if (error) fail("sourcing", error);
    for (const s of (data ?? []) as SourcingRow[]) sourcing.set(s.variant_id, s);
  }

  return {
    brands: (brands.data ?? []).map(
      (b): Brand => ({
        id: b.id,
        slug: b.slug,
        name: b.name,
        description: L(b.description_fr, b.description_en),
        authorization: b.authorization_status as BrandAuthorization,
      }),
    ),
    categories: (categories.data ?? []).map(
      (c): Category => ({
        id: c.id,
        slug: c.slug,
        parentId: c.parent_id,
        name: L(c.name_fr, c.name_en),
        description: L(c.description_fr, c.description_en),
        position: c.position,
        requiresSpecialReview: c.requires_special_review,
        defaultTypeId: c.default_product_type_id,
      }),
    ),
    products: rows.map((row) => toProduct(row, sourcing)),
    productTypes: ((productTypes.data ?? []) as unknown as ProductTypeRow[]).map(toProductType),
  };
}

export const supabaseCatalogRepository: CatalogRepository = {
  kind: "supabase",
  load: loadCatalog,
  async popularProductIds(limit) {
    const { data, error } = await getSupabasePublicClient().rpc("get_popular_product_ids", { p_limit: limit });
    if (error) fail("best sellers", error);
    return ((data ?? []) as { product_id: string }[]).map((r) => r.product_id);
  },
};

export interface StoreSettingsRow {
  salesEnabled: boolean;
  maintenance: boolean;
  storeName: string;
  logoUrl: string | null;
  announcement: Record<"fr" | "en", string | null>;
}

export async function loadStoreSettings(): Promise<StoreSettingsRow> {
  const { data, error } = await getSupabasePublicClient()
    .from("store_settings")
    .select("sales_enabled, maintenance_mode, store_name, logo_url, announcement_fr, announcement_en")
    .eq("id", 1)
    .maybeSingle();
  if (error) fail("store settings", error);
  return {
    salesEnabled: Boolean(data?.sales_enabled),
    maintenance: Boolean(data?.maintenance_mode),
    storeName: data?.store_name || "Sweet Web Beauty",
    logoUrl: data?.logo_url ?? null,
    announcement: { fr: data?.announcement_fr ?? null, en: data?.announcement_en ?? null },
  };
}

/**
 * Active promotions visible to the store: automatic ones, plus the code
 * promotion matching what the customer typed. Codes are never listed publicly.
 */
export async function loadPromotions(code: string | null): Promise<Promotion[]> {
  const { data, error } = await getSupabasePublicClient().rpc("get_storefront_promotions", { p_code: code });
  if (error) fail("promotions", error);
  return ((data ?? []) as Record<string, unknown>[]).map((p) => ({
    id: p.id as string,
    code: (p.code as string | null) ?? null,
    label: {
      fr: (p.description_fr as string | null) || (p.name as string),
      en: (p.description_en as string | null) || (p.name as string),
    },
    kind: p.kind as Promotion["kind"],
    percentOffBps: (p.percent_off_bps as number | null) ?? null,
    amountOffCents: p.amount_off_cents === null ? null : Number(p.amount_off_cents),
    markets: (p.markets as Market[] | null) ?? [],
    minSubtotalCents: Number(p.min_subtotal_cents ?? 0),
    startsAt: p.starts_at as string,
    endsAt: (p.ends_at as string | null) ?? null,
    active: true,
    usageLimit: (p.usage_limit as number | null) ?? null,
    usageCount: Number(p.usage_count ?? 0),
    scope: p.scope as Promotion["scope"],
    targetProductIds: (p.target_product_ids as string[] | null) ?? [],
    targetCategoryIds: (p.target_category_ids as string[] | null) ?? [],
  }));
}

export async function loadShippingZones(): Promise<ShippingZone[]> {
  const { data, error } = await getSupabasePublicClient()
    .from("shipping_zones")
    .select(
      "id, country, region_codes, position, shipping_rates ( id, name_fr, name_en, carrier, currency, min_weight_grams, max_weight_grams, amount_cents, free_over_cents, estimated_days_min, estimated_days_max, is_active )",
    )
    .order("position");
  if (error) fail("shipping zones", error);
  return (data ?? []).map((zone) => {
    const country = zone.country as Market;
    return {
      id: zone.id,
      country,
      regions: zone.region_codes,
      rates: (zone.shipping_rates ?? [])
        .filter((r) => r.is_active && r.currency === MARKET_CURRENCY[country])
        .map((r) => ({
          id: r.id,
          name: L(r.name_fr, r.name_en),
          carrier: r.carrier,
          minWeightGrams: r.min_weight_grams,
          maxWeightGrams: r.max_weight_grams,
          amountCents: Number(r.amount_cents),
          freeOverCents: r.free_over_cents === null ? null : Number(r.free_over_cents),
          transitDays:
            r.estimated_days_min !== null && r.estimated_days_max !== null
              ? { min: r.estimated_days_min, max: r.estimated_days_max }
              : null,
        })),
    };
  });
}

export async function loadTaxRules(today = new Date()): Promise<TaxRule[]> {
  const { data, error } = await getSupabasePublicClient()
    .from("tax_settings")
    .select("country, region_code, tax_type, label_fr, label_en, rate, is_collected, applies_to_shipping, effective_from, effective_to");
  if (error) fail("tax rules", error);
  const day = today.toISOString().slice(0, 10);
  return (data ?? [])
    .filter((r) => r.effective_from <= day && (!r.effective_to || r.effective_to > day))
    .map((r) => ({
      country: r.country as Market,
      region: r.region_code,
      type: r.tax_type as TaxType,
      label: L(r.label_fr, r.label_en),
      ratePpm: Math.round(Number(r.rate) * 1_000_000),
      collected: r.is_collected,
      appliesToShipping: r.applies_to_shipping,
    }));
}
