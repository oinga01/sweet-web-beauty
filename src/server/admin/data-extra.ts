import "server-only";
import { aggregateCustomers, customerKey, type CustomerSummary } from "@/lib/admin/customers";
import type { Currency, Market } from "@/lib/domain/types";
import { adminPageClient } from "./guard";

// Admin reads for suppliers, customers, marketing, settings and categories.
// Every query runs as the signed-in admin (RLS: role permission + MFA).

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

const search = (q: string | undefined) =>
  (q ?? "").replace(/[^\p{L}\p{N}\s@.-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60).toLowerCase();

// ---------------------------------------------------------------- Suppliers

export interface AdminSupplier {
  id: string;
  name: string;
  country: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  region: string;
  postalCode: string;
  email: string;
  phone: string;
  website: string;
  catalogUrl: string;
  billingCurrency: string;
  processingMin: number | null;
  processingMax: number | null;
  shippingMin: number | null;
  shippingMax: number | null;
  servedCountries: string[];
  returnTerms: string;
  refundTerms: string;
  complianceNotes: string;
  orderingMethod: string;
  status: "active" | "inactive";
  notes: string;
  productCount: number;
}

const SUPPLIER_COLUMNS =
  "id, name, country, address_line1, address_line2, city, region, postal_code, email, phone, website, catalog_url, billing_currency, processing_days_min, processing_days_max, shipping_days_min, shipping_days_max, served_countries, return_terms, refund_terms, compliance_notes, ordering_method, status, notes, supplier_products ( id )";

function toSupplier(s: Record<string, unknown>): AdminSupplier {
  const text = (k: string) => (s[k] as string | null) ?? "";
  const num = (k: string) => (s[k] as number | null) ?? null;
  return {
    id: s.id as string,
    name: text("name"),
    country: text("country"),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    city: text("city"),
    region: text("region"),
    postalCode: text("postal_code"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    catalogUrl: text("catalog_url"),
    billingCurrency: text("billing_currency"),
    processingMin: num("processing_days_min"),
    processingMax: num("processing_days_max"),
    shippingMin: num("shipping_days_min"),
    shippingMax: num("shipping_days_max"),
    servedCountries: ((s.served_countries as string[] | null) ?? []).map((c) => c.trim()),
    returnTerms: text("return_terms"),
    refundTerms: text("refund_terms"),
    complianceNotes: text("compliance_notes"),
    orderingMethod: text("ordering_method"),
    status: s.status as "active" | "inactive",
    notes: text("notes"),
    productCount: ((s.supplier_products as unknown[] | null) ?? []).length,
  };
}

export async function listAdminSuppliers(): Promise<AdminSupplier[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase.from("suppliers").select(SUPPLIER_COLUMNS).order("name");
  if (error) fail("suppliers", error);
  return (data ?? []).map((s) => toSupplier(s as Record<string, unknown>));
}

export async function getAdminSupplier(id: string): Promise<AdminSupplier | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase.from("suppliers").select(SUPPLIER_COLUMNS).eq("id", id).maybeSingle();
  if (error) fail("supplier", error);
  return data ? toSupplier(data as Record<string, unknown>) : null;
}

export interface SupplierLink {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierStatus: string;
  variantId: string;
  variantName: string;
  sku: string;
  productId: string;
  productName: string;
  supplierSku: string;
  unitCostCents: number;
  costCurrency: string;
  minOrderQuantity: number;
  isPreferred: boolean;
  isActive: boolean;
}

async function loadLinks(filter: { supplierId?: string; productId?: string }): Promise<SupplierLink[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("supplier_products")
    .select(
      `id, supplier_id, supplier_sku, unit_cost_cents, cost_currency, min_order_quantity, is_preferred, is_active,
       suppliers ( name, status ),
       product_variants!inner ( id, sku, name_fr, product_id, products!product_variants_product_id_fkey ( id, name_fr ) )`,
    )
    .order("created_at");
  if (filter.supplierId) query = query.eq("supplier_id", filter.supplierId);
  if (filter.productId) query = query.eq("product_variants.product_id", filter.productId);
  const { data, error } = await query;
  if (error) fail("supplier links", error);
  return (data ?? []).map((row) => {
    const variant = row.product_variants as unknown as { id: string; sku: string; name_fr: string; products: { id: string; name_fr: string } };
    const supplier = row.suppliers as unknown as { name: string; status: string };
    return {
      id: row.id,
      supplierId: row.supplier_id,
      supplierName: supplier?.name ?? "—",
      supplierStatus: supplier?.status ?? "inactive",
      variantId: variant.id,
      variantName: variant.name_fr,
      sku: variant.sku,
      productId: variant.products.id,
      productName: variant.products.name_fr,
      supplierSku: row.supplier_sku ?? "",
      unitCostCents: Number(row.unit_cost_cents),
      costCurrency: row.cost_currency,
      minOrderQuantity: row.min_order_quantity,
      isPreferred: row.is_preferred,
      isActive: row.is_active,
    };
  });
}

export const listSupplierLinksForSupplier = (supplierId: string) => loadLinks({ supplierId });
export const listSupplierLinksForProduct = (productId: string) => loadLinks({ productId });

export interface VariantOption {
  id: string;
  label: string;
}

export async function listVariantOptions(): Promise<VariantOption[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("product_variants")
    .select("id, sku, name_fr, products!product_variants_product_id_fkey ( name_fr )")
    .order("sku")
    .limit(2000);
  if (error) fail("variants", error);
  return (data ?? [])
    .map((v) => ({ id: v.id, label: `${(v.products as unknown as { name_fr: string }).name_fr} — ${v.name_fr} (${v.sku})` }))
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

// ---------------------------------------------------------------- Customers

interface OrderRow {
  id: string;
  order_number: string;
  email: string;
  user_id: string | null;
  currency: Currency;
  total_cents: number;
  refunded_cents: number;
  payment_status: string;
  fulfillment_status: string;
  placed_at: string;
  shipping_address: { fullName?: string } | null;
}

async function loadCustomerData() {
  const { supabase } = await adminPageClient();
  const [orders, profiles] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, email, user_id, currency, total_cents, refunded_cents, payment_status, fulfillment_status, placed_at, shipping_address")
      .order("placed_at", { ascending: false })
      .limit(5000),
    supabase.from("profiles").select("id, email, full_name, phone, created_at, preferred_locale, preferred_market").limit(5000),
  ]);
  if (orders.error) fail("orders", orders.error);
  if (profiles.error) fail("profiles", profiles.error);
  return { supabase, orders: (orders.data ?? []) as OrderRow[], profiles: profiles.data ?? [] };
}

export async function listAdminCustomers(q?: string): Promise<CustomerSummary[]> {
  const { orders, profiles } = await loadCustomerData();
  const customers = aggregateCustomers(
    orders.map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      email: o.email,
      userId: o.user_id,
      currency: o.currency,
      totalCents: Number(o.total_cents),
      refundedCents: Number(o.refunded_cents),
      paymentStatus: o.payment_status,
      placedAt: o.placed_at,
      shippingName: o.shipping_address?.fullName ?? null,
    })),
    profiles.map((p) => ({ id: p.id, email: p.email, fullName: p.full_name, createdAt: p.created_at })),
  );
  const term = search(q);
  return term ? customers.filter((c) => `${c.email} ${c.name ?? ""}`.toLowerCase().includes(term)) : customers;
}

export interface AdminCustomerDetail {
  summary: CustomerSummary;
  phone: string | null;
  preferredLocale: string | null;
  preferredMarket: string | null;
  orders: { id: string; orderNumber: string; placedAt: string; currency: Currency; totalCents: number; paymentStatus: string; fulfillmentStatus: string }[];
  addresses: { id: string; label: string | null; fullName: string; line1: string; line2: string | null; city: string; region: string; postalCode: string; country: string; isDefault: boolean }[];
  newsletter: { status: string; subscribedAt: string | null } | null;
  consents: { granted: boolean; source: string; createdAt: string; text: string }[];
}

export async function getAdminCustomer(key: string): Promise<AdminCustomerDetail | null> {
  if (!/^[ug]-[0-9a-f-]{20,40}$/i.test(key)) return null;
  const { supabase, orders, profiles } = await loadCustomerData();
  const all = await listAdminCustomers();
  const summary = all.find((c) => c.key === key);
  if (!summary) return null;
  const profile = summary.userId ? profiles.find((p) => p.id === summary.userId) : undefined;
  const mine = orders.filter(
    (o) => (summary.userId && o.user_id === summary.userId) || o.email.toLowerCase() === summary.email || customerKey(o.email, o.user_id) === key,
  );

  const [addresses, newsletter, consents] = await Promise.all([
    summary.userId
      ? supabase
          .from("addresses")
          .select("id, label, full_name, line1, line2, city, region_code, postal_code, country, is_default")
          .eq("user_id", summary.userId)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("newsletter_subscribers").select("status, subscribed_at, created_at").eq("email", summary.email).maybeSingle(),
    supabase
      .from("marketing_consents")
      .select("granted, source, created_at, consent_text")
      .eq("email", summary.email)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return {
    summary,
    phone: profile?.phone ?? null,
    preferredLocale: profile?.preferred_locale ?? null,
    preferredMarket: profile?.preferred_market ?? null,
    orders: mine.map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      placedAt: o.placed_at,
      currency: o.currency,
      totalCents: Number(o.total_cents),
      paymentStatus: o.payment_status,
      fulfillmentStatus: o.fulfillment_status,
    })),
    addresses: (addresses.data ?? []).map((a) => ({
      id: a.id,
      label: a.label,
      fullName: a.full_name,
      line1: a.line1,
      line2: a.line2,
      city: a.city,
      region: a.region_code,
      postalCode: a.postal_code,
      country: a.country,
      isDefault: a.is_default,
    })),
    newsletter: newsletter.data ? { status: newsletter.data.status, subscribedAt: newsletter.data.subscribed_at ?? newsletter.data.created_at } : null,
    consents: (consents.data ?? []).map((c) => ({ granted: c.granted, source: c.source, createdAt: c.created_at, text: c.consent_text })),
  };
}

// ---------------------------------------------------------------- Marketing

export interface AdminPromotion {
  id: string;
  code: string | null;
  name: string;
  descriptionFr: string;
  descriptionEn: string;
  kind: "percentage" | "fixed_amount" | "free_shipping";
  percentOffBps: number | null;
  amountOffCents: number | null;
  amountCurrency: Currency | null;
  markets: Market[];
  scope: "all" | "category" | "product";
  minSubtotalCents: number;
  startsAt: string;
  endsAt: string | null;
  usageLimit: number | null;
  usageCount: number;
  isActive: boolean;
  targetProductIds: string[];
  targetCategoryIds: string[];
}

export async function listAdminPromotions(): Promise<AdminPromotion[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("promotions")
    .select("*, promotion_targets ( product_id, category_id )")
    .order("starts_at", { ascending: false });
  if (error) fail("promotions", error);
  return (data ?? []).map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    descriptionFr: p.description_fr ?? "",
    descriptionEn: p.description_en ?? "",
    kind: p.kind,
    percentOffBps: p.percent_off_bps,
    amountOffCents: p.amount_off_cents === null ? null : Number(p.amount_off_cents),
    amountCurrency: p.amount_currency,
    markets: p.markets ?? [],
    scope: p.scope,
    minSubtotalCents: Number(p.min_subtotal_cents),
    startsAt: p.starts_at,
    endsAt: p.ends_at,
    usageLimit: p.usage_limit,
    usageCount: p.usage_count,
    isActive: p.is_active,
    targetProductIds: (p.promotion_targets ?? []).map((t: { product_id: string | null }) => t.product_id).filter(Boolean),
    targetCategoryIds: (p.promotion_targets ?? []).map((t: { category_id: string | null }) => t.category_id).filter(Boolean),
  }));
}

export interface Subscriber {
  email: string;
  locale: string;
  status: string;
  createdAt: string;
  subscribedAt: string | null;
  unsubscribedAt: string | null;
}

export async function listNewsletterSubscribers(status?: string): Promise<Subscriber[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("newsletter_subscribers")
    .select("email, locale, status, created_at, subscribed_at, unsubscribed_at")
    .order("created_at", { ascending: false })
    .limit(5000);
  if (status && ["pending", "subscribed", "unsubscribed"].includes(status)) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) fail("newsletter", error);
  return (data ?? []).map((s) => ({
    email: s.email,
    locale: s.locale,
    status: s.status,
    createdAt: s.created_at,
    subscribedAt: s.subscribed_at,
    unsubscribedAt: s.unsubscribed_at,
  }));
}

export interface ProductOption {
  id: string;
  name: string;
}

export async function listProductOptions(): Promise<ProductOption[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase.from("products").select("id, name_fr").order("name_fr").limit(2000);
  if (error) fail("products", error);
  return (data ?? []).map((p) => ({ id: p.id, name: p.name_fr }));
}

// ---------------------------------------------------------------- Categories

export interface AdminCategoryFull {
  id: string;
  parentId: string | null;
  slug: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  position: number;
  isActive: boolean;
  requiresSpecialReview: boolean;
  defaultTypeId: string | null;
  productCount: number;
}

export async function listAdminCategoriesFull(): Promise<AdminCategoryFull[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("categories")
    .select(
      "id, parent_id, slug, name_fr, name_en, description_fr, description_en, position, is_active, requires_special_review, default_product_type_id, product_categories ( product_id )",
    )
    .order("position");
  if (error) fail("categories", error);
  const rows = (data ?? []).map((c) => ({
    id: c.id,
    parentId: c.parent_id,
    slug: c.slug,
    nameFr: c.name_fr,
    nameEn: c.name_en,
    descriptionFr: c.description_fr ?? "",
    descriptionEn: c.description_en ?? "",
    position: c.position,
    isActive: c.is_active,
    requiresSpecialReview: c.requires_special_review,
    defaultTypeId: c.default_product_type_id,
    productCount: (c.product_categories ?? []).length,
  }));
  return rows
    .filter((c) => c.parentId === null)
    .flatMap((parent) => [parent, ...rows.filter((c) => c.parentId === parent.id)]);
}

// ---------------------------------------------------------------- Settings

export interface AdminSettings {
  store: Record<string, unknown>;
  taxes: {
    id: string;
    country: string;
    region: string | null;
    type: string;
    labelFr: string;
    labelEn: string;
    rate: number;
    isCollected: boolean;
    appliesToShipping: boolean;
    registrationNumber: string;
    effectiveFrom: string;
    notes: string;
  }[];
  zones: {
    id: string;
    name: string;
    country: Market;
    regions: string[] | null;
    isActive: boolean;
    position: number;
    rates: {
      id: string;
      nameFr: string;
      nameEn: string;
      carrier: string;
      currency: Currency;
      minWeight: number;
      maxWeight: number | null;
      amountCents: number;
      freeOverCents: number | null;
      daysMin: number | null;
      daysMax: number | null;
      isActive: boolean;
    }[];
  }[];
}

export async function getAdminSettings(): Promise<AdminSettings> {
  const { supabase } = await adminPageClient();
  const [store, notificationEmail, taxes, zones] = await Promise.all([
    supabase
      .from("store_settings")
      .select(
        "store_name, logo_url, sales_enabled, maintenance_mode, primary_domain, support_email, security_contact_email, legal_entity_name, legal_address, business_number, customs_policy_fr, customs_policy_en, announcement_fr, announcement_en, return_window_days",
      )
      .eq("id", 1)
      .single(),
    // Private column: readable only through this function (settings.manage + MFA).
    supabase.rpc("get_admin_notification_email"),
    supabase.from("tax_settings").select("*").order("country").order("region_code"),
    supabase.from("shipping_zones").select("*, shipping_rates ( * )").order("position"),
  ]);
  if (store.error) fail("store settings", store.error);
  if (notificationEmail.error) fail("notification email", notificationEmail.error);
  if (taxes.error) fail("taxes", taxes.error);
  if (zones.error) fail("shipping", zones.error);
  return {
    store: { ...(store.data as Record<string, unknown>), admin_notification_email: notificationEmail.data ?? null },
    taxes: (taxes.data ?? []).map((t) => ({
      id: t.id,
      country: t.country,
      region: t.region_code,
      type: t.tax_type,
      labelFr: t.label_fr,
      labelEn: t.label_en,
      rate: Number(t.rate),
      isCollected: t.is_collected,
      appliesToShipping: t.applies_to_shipping,
      registrationNumber: t.registration_number ?? "",
      effectiveFrom: t.effective_from,
      notes: t.notes ?? "",
    })),
    zones: (zones.data ?? []).map((z) => ({
      id: z.id,
      name: z.name,
      country: z.country,
      regions: z.region_codes,
      isActive: z.is_active,
      position: z.position,
      rates: (z.shipping_rates ?? []).map(
        (r: Record<string, unknown>) => ({
          id: r.id as string,
          nameFr: r.name_fr as string,
          nameEn: r.name_en as string,
          carrier: (r.carrier as string | null) ?? "",
          currency: r.currency as Currency,
          minWeight: r.min_weight_grams as number,
          maxWeight: (r.max_weight_grams as number | null) ?? null,
          amountCents: Number(r.amount_cents),
          freeOverCents: r.free_over_cents === null ? null : Number(r.free_over_cents),
          daysMin: (r.estimated_days_min as number | null) ?? null,
          daysMax: (r.estimated_days_max as number | null) ?? null,
          isActive: r.is_active as boolean,
        }),
      ),
    })),
  };
}
