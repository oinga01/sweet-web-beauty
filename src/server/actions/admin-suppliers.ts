"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { formToObject, parsePriceToCents } from "@/lib/admin/forms";
import {
  adminContext,
  DENIED,
  friendly,
  KO,
  localeOf,
  OK,
  type AdminActionResult,
} from "@/server/admin/action-helpers";

const days = z
  .string()
  .trim()
  .regex(/^(\d{1,3})?$/)
  .transform((v) => (v === "" ? null : Number(v)));
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const httpsUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "url")
  .transform((v) => (v === "" ? null : v));

const supplierSchema = z
  .object({
    supplierId: z.uuid().optional(),
    name: z.string().trim().min(1).max(200),
    country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "country"),
    addressLine1: optional(200),
    addressLine2: optional(200),
    city: optional(100),
    region: optional(100),
    postalCode: optional(20),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .refine((v) => v === "" || z.email().safeParse(v).success, "email")
      .transform((v) => (v === "" ? null : v)),
    phone: optional(40),
    website: httpsUrl,
    catalogUrl: httpsUrl,
    billingCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "currency"),
    processingMin: days,
    processingMax: days,
    shippingMin: days,
    shippingMax: days,
    servedCountries: z.array(z.enum(["CA", "US"])).max(2),
    returnTerms: optional(4000),
    refundTerms: optional(4000),
    complianceNotes: optional(4000),
    notes: optional(4000),
    orderingMethod: z.enum(["manual_email", "manual_portal"]),
    status: z.enum(["active", "inactive"]),
  })
  .refine((s) => s.processingMax === null || s.processingMin === null || s.processingMax >= s.processingMin, "processing")
  .refine((s) => s.shippingMax === null || s.shippingMin === null || s.shippingMax >= s.shippingMin, "shipping");

const SUPPLIER_MESSAGES: Record<string, string> = {
  country: "Pays : code à 2 lettres (CA, US, FR…).",
  email: "Courriel du fournisseur invalide.",
  url: "Les liens doivent commencer par https://.",
  currency: "Devise de facturation : code à 3 lettres (CAD, USD, EUR…).",
  processing: "Délai de préparation : le maximum doit être ≥ au minimum.",
  shipping: "Délai de livraison : le maximum doit être ≥ au minimum.",
};

export async function saveSupplier(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData, ["servedCountries"]);
  const parsed = supplierSchema.safeParse({ ...raw, supplierId: raw.supplierId || undefined });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return KO(SUPPLIER_MESSAGES[issue?.message ?? ""] ?? "Vérifiez le formulaire : le nom, le pays et la devise sont obligatoires.");
  }
  const s = parsed.data;
  const row = {
    name: s.name,
    country: s.country,
    address_line1: s.addressLine1,
    address_line2: s.addressLine2,
    city: s.city,
    region: s.region,
    postal_code: s.postalCode,
    email: s.email,
    phone: s.phone,
    website: s.website,
    catalog_url: s.catalogUrl,
    billing_currency: s.billingCurrency,
    processing_days_min: s.processingMin,
    processing_days_max: s.processingMax,
    shipping_days_min: s.shippingMin,
    shipping_days_max: s.shippingMax,
    served_countries: s.servedCountries,
    return_terms: s.returnTerms,
    refund_terms: s.refundTerms,
    compliance_notes: s.complianceNotes,
    notes: s.notes,
    ordering_method: s.orderingMethod,
    status: s.status,
  };
  if (s.supplierId) {
    const { data, error } = await ctx.supabase.from("suppliers").update(row).eq("id", s.supplierId).select("id");
    if (error) return KO(friendly(error));
    if (!data?.length) return DENIED;
    return OK("Fournisseur enregistré.");
  }
  const { data, error } = await ctx.supabase.from("suppliers").insert(row).select("id").single();
  if (error || !data) return KO(friendly(error));
  redirect(`/${localeOf(formData)}/admin/fournisseurs/${data.id}?cree=1`);
}

const linkSchema = z.object({
  linkId: z.uuid().optional(),
  supplierId: z.uuid(),
  variantId: z.uuid(),
  supplierSku: optional(100),
  costCurrency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  minOrderQuantity: z.coerce.number().int().min(1).max(100000),
  isPreferred: z.boolean(),
  isActive: z.boolean(),
});

export async function saveSupplierLink(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const cost = parsePriceToCents(raw.unitCost);
  const parsed = linkSchema.safeParse({
    ...raw,
    linkId: raw.linkId || undefined,
    minOrderQuantity: raw.minOrderQuantity || "1",
    isPreferred: raw.isPreferred === "on",
    isActive: raw.isActive === "on",
  });
  if (!parsed.success || cost === null || Number.isNaN(cost)) {
    return KO("Choisissez le fournisseur et le format, et indiquez le coût unitaire (ex. 12,50) et sa devise.");
  }
  const l = parsed.data;
  if (l.isPreferred) {
    // Only one preferred supplier per format (enforced by a unique index).
    let reset = ctx.supabase.from("supplier_products").update({ is_preferred: false }).eq("variant_id", l.variantId);
    if (l.linkId) reset = reset.neq("id", l.linkId);
    const { error } = await reset;
    if (error) return KO(friendly(error));
  }
  const row = {
    supplier_id: l.supplierId,
    variant_id: l.variantId,
    supplier_sku: l.supplierSku,
    unit_cost_cents: cost,
    cost_currency: l.costCurrency,
    min_order_quantity: l.minOrderQuantity,
    is_preferred: l.isPreferred,
    is_active: l.isActive,
  };
  const { data, error } = l.linkId
    ? await ctx.supabase.from("supplier_products").update(row).eq("id", l.linkId).select("id")
    : await ctx.supabase.from("supplier_products").insert(row).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(l.linkId ? "Association enregistrée." : "Format associé au fournisseur.");
}

export async function deleteSupplierLink(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(formData.get("linkId"));
  if (!id.success) return KO("Association introuvable.");
  const { data, error } = await ctx.supabase.from("supplier_products").delete().eq("id", id.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Association retirée.");
}
