import "server-only";
import type { SalesOrder } from "@/lib/domain/sales";
import type { Currency, Market } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { adminPageClient } from "./guard";

// Admin reads. Every query runs as the signed-in admin (RLS: role + MFA session).

const PUBLICATION = ["draft", "published", "archived"] as const;

function cleanSearch(q: string | undefined): string {
  return (q ?? "").replace(/[^\p{L}\p{N}\s@.-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

export interface AdminProductRow {
  id: string;
  slug: string;
  nameFr: string;
  status: (typeof PUBLICATION)[number];
  isDemo: boolean;
  updatedAt: string;
  brandName: string;
  variantCount: number;
  priceCa: number | null;
  priceUs: number | null;
  approvals: Partial<Record<Market, string>>;
  image: string | null;
}

export async function listAdminProducts(filters: { q?: string; status?: string }): Promise<AdminProductRow[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("products")
    .select(
      `id, slug, name_fr, status, is_demo, updated_at, brands ( name ),
       product_variants!product_variants_product_id_fkey ( id, position, product_prices ( market, amount_cents ) ),
       product_market_approvals!product_market_approvals_product_id_fkey ( market, status ),
       product_images!product_images_product_id_fkey ( url, position )`,
    )
    .order("updated_at", { ascending: false })
    .limit(300);
  const status = PUBLICATION.find((s) => s === filters.status);
  if (status) query = query.eq("status", status);
  const q = cleanSearch(filters.q);
  if (q) query = query.or(`name_fr.ilike.%${q}%,name_en.ilike.%${q}%,slug.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) fail("products", error);

  return (data ?? []).map((p) => {
    const variants = [...(p.product_variants ?? [])].sort((a, b) => a.position - b.position);
    const first = variants[0]?.product_prices ?? [];
    const images = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
    const brand = p.brands as unknown as { name: string } | null;
    return {
      id: p.id,
      slug: p.slug,
      nameFr: p.name_fr,
      status: p.status,
      isDemo: p.is_demo,
      updatedAt: p.updated_at,
      brandName: brand?.name ?? "—",
      variantCount: variants.length,
      priceCa: first.find((x) => x.market === "CA")?.amount_cents ?? null,
      priceUs: first.find((x) => x.market === "US")?.amount_cents ?? null,
      approvals: Object.fromEntries((p.product_market_approvals ?? []).map((a) => [a.market, a.status])),
      image: images[0]?.url ?? null,
    };
  });
}

export interface AdminVariant {
  id: string;
  sku: string;
  barcode: string | null;
  nameFr: string;
  nameEn: string;
  sizeValue: number | null;
  sizeUnit: string | null;
  weightGrams: number;
  availability: string;
  position: number;
  prices: Partial<Record<Market, number>>;
}

export interface AdminProduct {
  id: string;
  slug: string;
  status: (typeof PUBLICATION)[number];
  isDemo: boolean;
  brandId: string;
  primaryCategoryId: string | null;
  productTypeId: string;
  categoryIds: string[];
  fields: Record<string, string>;
  skinTypes: string[];
  concerns: string[];
  regulatoryClass: "cosmetic" | "requires_special_review";
  specialReviewCompletedAt: string | null;
  ingredients: string[];
  variants: AdminVariant[];
  images: { id: string; url: string; altFr: string; altEn: string; isDemo: boolean }[];
  approvals: Partial<Record<Market, { status: string; reviewedAt: string | null }>>;
  publishedAt: string | null;
}

const TEXT_FIELDS = [
  "name_fr",
  "name_en",
  "short_description_fr",
  "short_description_en",
  "description_fr",
  "description_en",
  "how_to_use_fr",
  "how_to_use_en",
  "warnings_fr",
  "warnings_en",
  "regulatory_info_fr",
  "regulatory_info_en",
  "return_policy_note_fr",
  "return_policy_note_en",
  "country_of_origin",
] as const;

export async function getAdminProduct(id: string): Promise<AdminProduct | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      `*, product_variants!product_variants_product_id_fkey ( *, product_prices ( market, amount_cents ) ),
       product_images!product_images_product_id_fkey ( id, url, alt_fr, alt_en, position, is_demo_placeholder ),
       product_ingredients!product_ingredients_product_id_fkey ( position, inci_name ),
       product_categories!product_categories_product_id_fkey ( category_id ),
       product_market_approvals!product_market_approvals_product_id_fkey ( market, status, reviewed_at )`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) fail("product", error);
  if (!data) return null;

  return {
    id: data.id,
    slug: data.slug,
    status: data.status,
    isDemo: data.is_demo,
    brandId: data.brand_id,
    primaryCategoryId: data.primary_category_id,
    productTypeId: data.product_type_id,
    categoryIds: (data.product_categories ?? []).map((c: { category_id: string }) => c.category_id),
    fields: Object.fromEntries(TEXT_FIELDS.map((f) => [f, (data[f] as string | null) ?? ""])),
    skinTypes: data.skin_types ?? [],
    concerns: data.concerns ?? [],
    regulatoryClass: data.regulatory_class,
    specialReviewCompletedAt: data.special_review_completed_at,
    ingredients: [...(data.product_ingredients ?? [])]
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
      .map((i: { inci_name: string }) => i.inci_name),
    variants: [...(data.product_variants ?? [])]
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
      .map(
        (v: Record<string, unknown> & { product_prices: { market: Market; amount_cents: number }[] }): AdminVariant => ({
          id: v.id as string,
          sku: v.sku as string,
          barcode: (v.barcode as string | null) ?? null,
          nameFr: v.name_fr as string,
          nameEn: v.name_en as string,
          sizeValue: v.size_value === null ? null : Number(v.size_value),
          sizeUnit: (v.size_unit as string | null) ?? null,
          weightGrams: v.weight_grams as number,
          availability: v.availability as string,
          position: v.position as number,
          prices: Object.fromEntries(v.product_prices.map((p) => [p.market, Number(p.amount_cents)])),
        }),
      ),
    images: [...(data.product_images ?? [])]
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
      .map((i: { id: string; url: string; alt_fr: string; alt_en: string; is_demo_placeholder: boolean }) => ({
        id: i.id,
        url: i.url,
        altFr: i.alt_fr,
        altEn: i.alt_en,
        isDemo: i.is_demo_placeholder,
      })),
    approvals: Object.fromEntries(
      (data.product_market_approvals ?? []).map((a: { market: Market; status: string; reviewed_at: string | null }) => [
        a.market,
        { status: a.status, reviewedAt: a.reviewed_at },
      ]),
    ),
    publishedAt: data.published_at,
  };
}

export interface AdminBrand {
  id: string;
  slug: string;
  name: string;
  descriptionFr: string;
  descriptionEn: string;
  authorization: string;
  isActive: boolean;
}

export async function listAdminBrands(): Promise<AdminBrand[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("brands")
    .select("id, slug, name, description_fr, description_en, authorization_status, is_active")
    .order("name");
  if (error) fail("brands", error);
  return (data ?? []).map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    descriptionFr: b.description_fr ?? "",
    descriptionEn: b.description_en ?? "",
    authorization: b.authorization_status,
    isActive: b.is_active,
  }));
}

export interface AdminCategory {
  id: string;
  parentId: string | null;
  nameFr: string;
  position: number;
  requiresSpecialReview: boolean;
}

export async function listAdminCategories(): Promise<AdminCategory[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, parent_id, name_fr, position, requires_special_review")
    .order("position");
  if (error) fail("categories", error);
  const rows = (data ?? []).map((c) => ({
    id: c.id,
    parentId: c.parent_id,
    nameFr: c.name_fr,
    position: c.position,
    requiresSpecialReview: c.requires_special_review,
  }));
  // Parents first, each followed by its children.
  return rows
    .filter((c) => c.parentId === null)
    .flatMap((parent) => [parent, ...rows.filter((c) => c.parentId === parent.id)]);
}

export interface AdminVariantPrice {
  variantId: string;
  sku: string;
  variantName: string;
  productId: string;
  productName: string;
  productStatus: string;
  isDemo: boolean;
  prices: Partial<Record<Market, number>>;
}

export async function listAdminVariantPrices(q?: string): Promise<AdminVariantPrice[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select(
      "id, sku, name_fr, products!product_variants_product_id_fkey ( id, name_fr, status, is_demo ), product_prices ( market, amount_cents )",
    )
    .order("sku")
    .limit(1000);
  if (error) fail("prices", error);
  const search = cleanSearch(q).toLowerCase();
  return (data ?? [])
    .map((v) => {
      const product = v.products as unknown as { id: string; name_fr: string; status: string; is_demo: boolean };
      return {
        variantId: v.id,
        sku: v.sku,
        variantName: v.name_fr,
        productId: product.id,
        productName: product.name_fr,
        productStatus: product.status,
        isDemo: product.is_demo,
        prices: Object.fromEntries((v.product_prices ?? []).map((p) => [p.market, Number(p.amount_cents)])),
      };
    })
    .filter((row) => !search || `${row.productName} ${row.sku} ${row.variantName}`.toLowerCase().includes(search))
    .sort((a, b) => a.productName.localeCompare(b.productName, "fr") || a.sku.localeCompare(b.sku));
}

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  placedAt: string;
  email: string;
  market: Market;
  currency: Currency;
  totalCents: number;
  paymentStatus: string;
  procurementStatus: string;
  fulfillmentStatus: string;
  livemode: boolean;
}

export const ORDER_FILTERS = {
  toutes: "Toutes",
  a_traiter: "À commander chez le fournisseur",
  a_expedier: "À expédier",
  en_attente: "Paiement en attente",
  probleme: "Problème fournisseur ou livraison",
} as const;
export type OrderFilter = keyof typeof ORDER_FILTERS;

export async function listAdminOrders(filters: { q?: string; filter?: string }): Promise<AdminOrderRow[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("orders")
    .select(
      "id, order_number, placed_at, email, market, currency, total_cents, payment_status, procurement_status, fulfillment_status, livemode",
    )
    .order("placed_at", { ascending: false })
    .limit(300);
  switch (filters.filter as OrderFilter) {
    case "a_traiter":
      query = query.in("payment_status", ["paid", "partially_refunded"]).in("procurement_status", ["not_started", "awaiting_supplier"]);
      break;
    case "a_expedier":
      query = query.in("payment_status", ["paid", "partially_refunded"]).in("fulfillment_status", ["not_shipped", "preparing"]);
      break;
    case "en_attente":
      query = query.in("payment_status", ["pending", "failed"]);
      break;
    case "probleme":
      query = query.or("procurement_status.eq.supplier_issue,fulfillment_status.eq.delivery_exception");
      break;
  }
  const q = cleanSearch(filters.q);
  if (q) query = query.or(`order_number.ilike.%${q}%,email.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) fail("orders", error);
  return (data ?? []).map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    placedAt: o.placed_at,
    email: o.email,
    market: o.market,
    currency: o.currency,
    totalCents: Number(o.total_cents),
    paymentStatus: o.payment_status,
    procurementStatus: o.procurement_status,
    fulfillmentStatus: o.fulfillment_status,
    livemode: o.livemode,
  }));
}

export interface AdminOrderDetail extends AdminOrderRow {
  locale: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  refundedCents: number;
  shippingAddress: Record<string, string>;
  taxBreakdown: { label?: string; type?: string; amountCents?: number }[];
  customerNote: string | null;
  promotionCode: string | null;
  items: {
    id: string;
    productName: string;
    variantName: string;
    sku: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    unitCostCents: number | null;
    costCurrency: string | null;
    shippedQuantity: number;
  }[];
  history: { id: number; kind: string; fromStatus: string | null; toStatus: string | null; note: string | null; actorKind: string; createdAt: string }[];
  shipments: { id: string; carrier: string | null; trackingNumber: string | null; trackingUrl: string | null; status: string; shippedAt: string | null }[];
}

export async function getAdminOrder(id: string): Promise<AdminOrderDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("orders")
    .select(
      `*, order_items ( id, product_name, variant_name, sku, quantity, unit_price_cents, line_total_cents, unit_cost_cents, cost_currency ),
       order_status_history ( id, kind, from_status, to_status, note, actor_kind, created_at ),
       shipments ( id, leg, carrier, tracking_number, tracking_url, status, shipped_at, shipment_items ( order_item_id, quantity ) )`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) fail("order", error);
  if (!data) return null;

  type ShipmentRow = {
    id: string;
    leg: string;
    carrier: string | null;
    tracking_number: string | null;
    tracking_url: string | null;
    status: string;
    shipped_at: string | null;
    shipment_items: { order_item_id: string; quantity: number }[];
  };
  const shipments = (data.shipments ?? []) as ShipmentRow[];
  const shipped = new Map<string, number>();
  for (const s of shipments.filter((x) => x.leg !== "supplier_to_merchant")) {
    for (const item of s.shipment_items) shipped.set(item.order_item_id, (shipped.get(item.order_item_id) ?? 0) + item.quantity);
  }

  return {
    id: data.id,
    orderNumber: data.order_number,
    placedAt: data.placed_at,
    email: data.email,
    market: data.market,
    currency: data.currency,
    locale: data.locale,
    totalCents: Number(data.total_cents),
    subtotalCents: Number(data.subtotal_cents),
    discountCents: Number(data.discount_cents),
    shippingCents: Number(data.shipping_cents),
    taxCents: Number(data.tax_cents),
    refundedCents: Number(data.refunded_cents),
    paymentStatus: data.payment_status,
    procurementStatus: data.procurement_status,
    fulfillmentStatus: data.fulfillment_status,
    livemode: data.livemode,
    shippingAddress: (data.shipping_address ?? {}) as Record<string, string>,
    taxBreakdown: (data.tax_breakdown ?? []) as AdminOrderDetail["taxBreakdown"],
    customerNote: data.customer_note,
    promotionCode: data.promotion_code,
    items: (data.order_items ?? []).map(
      (i: {
        id: string;
        product_name: string;
        variant_name: string;
        sku: string;
        quantity: number;
        unit_price_cents: number;
        line_total_cents: number;
        unit_cost_cents: number | null;
        cost_currency: string | null;
      }) => ({
        id: i.id,
        productName: i.product_name,
        variantName: i.variant_name,
        sku: i.sku,
        quantity: i.quantity,
        unitPriceCents: Number(i.unit_price_cents),
        lineTotalCents: Number(i.line_total_cents),
        unitCostCents: i.unit_cost_cents === null ? null : Number(i.unit_cost_cents),
        costCurrency: i.cost_currency,
        shippedQuantity: shipped.get(i.id) ?? 0,
      }),
    ),
    history: [...(data.order_status_history ?? [])]
      .sort((a: { created_at: string }, b: { created_at: string }) => a.created_at.localeCompare(b.created_at))
      .map(
        (h: {
          id: number;
          kind: string;
          from_status: string | null;
          to_status: string | null;
          note: string | null;
          actor_kind: string;
          created_at: string;
        }) => ({
          id: h.id,
          kind: h.kind,
          fromStatus: h.from_status,
          toStatus: h.to_status,
          note: h.note,
          actorKind: h.actor_kind,
          createdAt: h.created_at,
        }),
      ),
    shipments: shipments.map((s) => ({
      id: s.id,
      carrier: s.carrier,
      trackingNumber: s.tracking_number,
      trackingUrl: s.tracking_url,
      status: s.status,
      shippedAt: s.shipped_at,
    })),
  };
}

/** Orders of the last 12 months, for the sales dashboard. Production counts live payments only. */
export async function getAdminSalesOrders(): Promise<SalesOrder[]> {
  const { supabase } = await adminPageClient();
  const since = new Date(Date.now() - 366 * 86_400_000).toISOString();
  let query = supabase
    .from("orders")
    .select(
      `id, currency, placed_at, payment_status, procurement_status, fulfillment_status, subtotal_cents, discount_cents,
       shipping_cents, tax_cents, total_cents, refunded_cents, livemode,
       order_items ( product_id, product_name, quantity, line_total_cents, unit_cost_cents, cost_currency )`,
    )
    .gte("placed_at", since)
    .limit(5000);
  if (getEnv().appEnv === "production") query = query.eq("livemode", true);
  const { data, error } = await query;
  if (error) fail("sales", error);
  return (data ?? []).map((o) => ({
    id: o.id,
    currency: o.currency,
    placedAt: o.placed_at,
    paymentStatus: o.payment_status,
    procurementStatus: o.procurement_status,
    fulfillmentStatus: o.fulfillment_status,
    subtotalCents: Number(o.subtotal_cents),
    discountCents: Number(o.discount_cents),
    shippingCents: Number(o.shipping_cents),
    taxCents: Number(o.tax_cents),
    totalCents: Number(o.total_cents),
    refundedCents: Number(o.refunded_cents),
    items: (o.order_items ?? []).map(
      (i: {
        product_id: string | null;
        product_name: string;
        quantity: number;
        line_total_cents: number;
        unit_cost_cents: number | null;
        cost_currency: string | null;
      }) => ({
        productId: i.product_id,
        productName: i.product_name,
        quantity: i.quantity,
        lineTotalCents: Number(i.line_total_cents),
        unitCostCents: i.unit_cost_cents === null ? null : Number(i.unit_cost_cents),
        costCurrency: i.cost_currency,
      }),
    ),
  }));
}
