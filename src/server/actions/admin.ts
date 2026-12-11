"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  approvalSchema,
  brandSchema,
  formToObject,
  imageSchema,
  parsePriceToCents,
  pricesSchema,
  productCreateSchema,
  productDetailsSchema,
  shipmentSchema,
  slugify,
  splitIngredients,
  variantSchema,
} from "@/lib/admin/forms";
import { canTransition } from "@/lib/domain/order-status";
import { MARKET_CURRENCY, MARKETS, type Market } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { processEmailQueue } from "@/server/email/queue";
import {
  adminContext as admin,
  DENIED,
  friendly,
  KO,
  OK,
  type AdminActionResult,
  type DbError,
} from "@/server/admin/action-helpers";

// Admin mutations. Each one: (1) re-checks admin access, (2) validates with Zod,
// (3) writes AS the admin so the database re-checks role + MFA (RLS), constraints
// and triggers, (4) refreshes the screen. Messages are in French (admin UI).

export type { AdminActionResult } from "@/server/admin/action-helpers";

function priceFields(formData: FormData) {
  return { priceCa: parsePriceToCents(formData.get("priceCa")), priceUs: parsePriceToCents(formData.get("priceUs")) };
}

async function savePricesFor(
  supabase: NonNullable<Awaited<ReturnType<typeof admin>>>["supabase"],
  variantId: string,
  prices: Record<Market, number | null>,
): Promise<DbError> {
  for (const market of MARKETS) {
    const amount = prices[market];
    const query =
      amount === null
        ? supabase.from("product_prices").delete().eq("variant_id", variantId).eq("market", market)
        : supabase
            .from("product_prices")
            .upsert(
              { variant_id: variantId, market, currency: MARKET_CURRENCY[market], amount_cents: amount },
              { onConflict: "variant_id,market" },
            );
    const { error } = await query;
    if (error) return error;
  }
  return null;
}

// ---------------------------------------------------------------- Products

export async function createProduct(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = productCreateSchema.safeParse(formToObject(formData));
  if (!parsed.success) return KO("Renseignez le nom en français et en anglais, ainsi que la marque.");

  const base = slugify(parsed.data.nameFr) || "produit";
  const { data: taken } = await ctx.supabase.from("products").select("slug").like("slug", `${base}%`);
  const used = new Set((taken ?? []).map((row) => row.slug));
  let slug = base;
  for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;

  const { data, error } = await ctx.supabase
    .from("products")
    .insert({
      slug,
      name_fr: parsed.data.nameFr,
      name_en: parsed.data.nameEn,
      brand_id: parsed.data.brandId,
      primary_category_id: parsed.data.primaryCategoryId,
      ...(parsed.data.productTypeId ? { product_type_id: parsed.data.productTypeId } : {}),
      status: "draft",
    })
    .select("id")
    .single();
  if (error || !data) return KO(friendly(error));
  if (parsed.data.primaryCategoryId) {
    await ctx.supabase.from("product_categories").insert({ product_id: data.id, category_id: parsed.data.primaryCategoryId });
  }
  const locale = formData.get("locale") === "en" ? "en" : "fr";
  redirect(`/${locale}/admin/produits/${data.id}?cree=1`);
}

export async function saveProductDetails(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const raw = formToObject(formData, ["categoryIds", "skinTypes", "concerns"]);
  const parsed = productDetailsSchema.safeParse({ ...raw, ingredients: splitIngredients(raw.ingredients) });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return KO(
      field === "slug"
        ? "Adresse de page invalide : minuscules, chiffres et tirets uniquement (ex. serum-eclat)."
        : "Vérifiez les champs : les noms français et anglais sont obligatoires, le pays est un code à 2 lettres (CA, FR…).",
    );
  }
  const p = parsed.data;
  const { data, error } = await ctx.supabase
    .from("products")
    .update({
      name_fr: p.nameFr,
      name_en: p.nameEn,
      slug: p.slug,
      brand_id: p.brandId,
      primary_category_id: p.primaryCategoryId,
      short_description_fr: p.shortFr,
      short_description_en: p.shortEn,
      description_fr: p.descriptionFr,
      description_en: p.descriptionEn,
      how_to_use_fr: p.howToUseFr,
      how_to_use_en: p.howToUseEn,
      warnings_fr: p.warningsFr,
      warnings_en: p.warningsEn,
      regulatory_info_fr: p.regulatoryFr,
      regulatory_info_en: p.regulatoryEn,
      return_policy_note_fr: p.returnNoteFr,
      return_policy_note_en: p.returnNoteEn,
      country_of_origin: p.countryOfOrigin,
      skin_types: p.skinTypes,
      concerns: p.concerns,
      regulatory_class: p.regulatoryClass,
    })
    .eq("id", p.productId)
    .select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;

  const categories = [...new Set([...(p.primaryCategoryId ? [p.primaryCategoryId] : []), ...p.categoryIds])];
  const steps = [
    () => ctx.supabase.from("product_categories").delete().eq("product_id", p.productId),
    () =>
      categories.length
        ? ctx.supabase.from("product_categories").insert(categories.map((category_id) => ({ product_id: p.productId, category_id })))
        : Promise.resolve({ error: null }),
    () => ctx.supabase.from("product_ingredients").delete().eq("product_id", p.productId),
    () =>
      p.ingredients.length
        ? ctx.supabase
            .from("product_ingredients")
            .insert(p.ingredients.map((inci_name, position) => ({ product_id: p.productId, position, inci_name })))
        : Promise.resolve({ error: null }),
  ];
  for (const step of steps) {
    const { error: stepError } = await step();
    if (stepError) return KO(friendly(stepError));
  }
  return OK("Fiche produit enregistrée.");
}

export async function setProductStatus(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ productId: z.uuid(), status: z.enum(["draft", "published", "archived"]) })
    .safeParse(formToObject(formData));
  if (!parsed.success) return KO("Statut invalide.");
  const { data: current } = await ctx.supabase.from("products").select("published_at").eq("id", parsed.data.productId).maybeSingle();
  const update: Record<string, unknown> = { status: parsed.data.status };
  if (parsed.data.status === "published" && !current?.published_at) update.published_at = new Date().toISOString();
  const { data, error } = await ctx.supabase.from("products").update(update).eq("id", parsed.data.productId).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  const labels = { draft: "Produit repassé en brouillon (invisible sur la boutique).", published: "Produit publié sur la boutique.", archived: "Produit archivé (retiré de la boutique, historique conservé)." };
  return OK(labels[parsed.data.status]);
}

export async function deleteProduct(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = z.object({ productId: z.uuid(), confirm: z.string() }).safeParse(formToObject(formData));
  if (!parsed.success) return KO("Demande invalide.");
  const { data: product } = await ctx.supabase.from("products").select("slug").eq("id", parsed.data.productId).maybeSingle();
  if (!product) return KO("Produit introuvable.");
  if (parsed.data.confirm.trim() !== product.slug) {
    return KO(`Pour confirmer, tapez exactement l'adresse du produit : ${product.slug}`);
  }
  const { data, error } = await ctx.supabase.from("products").delete().eq("id", parsed.data.productId).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  const locale = formData.get("locale") === "en" ? "en" : "fr";
  redirect(`/${locale}/admin/produits?supprime=1`);
}

// ---------------------------------------------------------------- Variants & prices

export async function saveVariant(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const parsed = variantSchema.safeParse({ ...raw, variantId: raw.variantId || undefined, ...priceFields(formData) });
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const messages: Record<string, string> = {
      sku: "SKU invalide : majuscules, chiffres et tirets (ex. SWB-SERUM-30).",
      barcode: "Code-barres invalide : 8 à 14 chiffres.",
      priceCa: "Prix CAD invalide : par exemple 34,00.",
      priceUs: "Prix USD invalide : par exemple 26,00.",
      sizeValue: "Contenance invalide : un nombre, par exemple 30.",
      weightGrams: "Poids invalide : un nombre entier de grammes (0 à 30 000).",
    };
    return KO(messages[field] ?? "Vérifiez les champs du format (noms FR/EN obligatoires).");
  }
  const v = parsed.data;
  const row = {
    product_id: v.productId,
    sku: v.sku,
    barcode: v.barcode,
    name_fr: v.nameFr,
    name_en: v.nameEn,
    size_value: v.sizeUnit && v.sizeValue !== null ? v.sizeValue : null,
    size_unit: v.sizeUnit && v.sizeValue !== null ? v.sizeUnit : null,
    weight_grams: v.weightGrams,
    availability: v.availability,
  };
  let variantId = v.variantId;
  if (variantId) {
    const { data, error } = await ctx.supabase.from("product_variants").update(row).eq("id", variantId).select("id");
    if (error) return KO(friendly(error));
    if (!data?.length) return DENIED;
  } else {
    const { count } = await ctx.supabase
      .from("product_variants")
      .select("id", { count: "exact", head: true })
      .eq("product_id", v.productId);
    const { data, error } = await ctx.supabase
      .from("product_variants")
      .insert({ ...row, position: count ?? 0 })
      .select("id")
      .single();
    if (error || !data) return KO(friendly(error));
    variantId = data.id;
  }
  const priceError = await savePricesFor(ctx.supabase, variantId!, { CA: v.priceCa, US: v.priceUs });
  if (priceError) return KO(friendly(priceError));
  return OK(v.variantId ? "Format et prix enregistrés." : "Nouveau format ajouté.");
}

export async function deleteVariant(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const variantId = z.uuid().safeParse(formData.get("variantId"));
  if (!variantId.success) return KO("Format introuvable.");
  const { data, error } = await ctx.supabase.from("product_variants").delete().eq("id", variantId.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Format supprimé.");
}

export async function savePrices(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = pricesSchema.safeParse({ variantId: formData.get("variantId"), ...priceFields(formData) });
  if (!parsed.success) return KO("Prix invalide : utilisez par exemple 34,00 (laissez vide pour retirer le prix).");
  const error = await savePricesFor(ctx.supabase, parsed.data.variantId, { CA: parsed.data.priceCa, US: parsed.data.priceUs });
  if (error) return KO(friendly(error));
  return OK("Prix enregistrés.");
}

// ---------------------------------------------------------------- Images

function storagePathOf(url: string): string | null {
  const prefix = `${getEnv().supabase.url}/storage/v1/object/public/product-images/`;
  return url.startsWith(prefix) ? decodeURIComponent(url.slice(prefix.length)) : null;
}

export async function addProductImage(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = imageSchema.safeParse(formToObject(formData));
  if (!parsed.success || !storagePathOf(parsed.data.url)) return KO("Photo invalide : téléversez-la depuis cette page.");
  const { count } = await ctx.supabase
    .from("product_images")
    .select("id", { count: "exact", head: true })
    .eq("product_id", parsed.data.productId);
  const { error } = await ctx.supabase.from("product_images").insert({
    product_id: parsed.data.productId,
    url: parsed.data.url,
    alt_fr: parsed.data.altFr,
    alt_en: parsed.data.altEn,
    position: count ?? 0,
  });
  if (error) return KO(friendly(error));
  return OK("Photo ajoutée.");
}

export async function deleteProductImage(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const imageId = z.uuid().safeParse(formData.get("imageId"));
  if (!imageId.success) return KO("Photo introuvable.");
  const { data, error } = await ctx.supabase.from("product_images").delete().eq("id", imageId.data).select("url");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  const path = storagePathOf(data[0]!.url);
  if (path) await ctx.supabase.storage.from("product-images").remove([path]);
  return OK("Photo retirée.");
}

// ---------------------------------------------------------------- Compliance

export async function saveApproval(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = approvalSchema.safeParse(formToObject(formData));
  if (!parsed.success) return KO("Statut de conformité invalide.");
  const { error } = await ctx.supabase
    .from("product_market_approvals")
    .upsert(
      { product_id: parsed.data.productId, market: parsed.data.market, status: parsed.data.status },
      { onConflict: "product_id,market" },
    );
  if (error) return KO(friendly(error));
  return OK(`Statut de conformité ${parsed.data.market === "CA" ? "Canada" : "États-Unis"} enregistré.`);
}

export async function recordSpecialReview(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ productId: z.uuid(), note: z.string().trim().min(20).max(4000) })
    .safeParse(formToObject(formData));
  if (!parsed.success) return KO("Décrivez la revue en au moins 20 caractères (documents vérifiés, numéro DIN/NPN, etc.).");
  const { error: docError } = await ctx.supabase.from("product_compliance_documents").insert({
    product_id: parsed.data.productId,
    kind: "special_review",
    notes: parsed.data.note,
    created_by: ctx.userId,
  });
  if (docError) return KO(friendly(docError));
  const { error } = await ctx.supabase
    .from("products")
    .update({ special_review_completed_at: new Date().toISOString() })
    .eq("id", parsed.data.productId);
  if (error) return KO(friendly(error));
  return OK("Revue réglementaire spéciale consignée.");
}

// ---------------------------------------------------------------- Brands

export async function saveBrand(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const parsed = brandSchema.safeParse({
    ...raw,
    brandId: raw.brandId || undefined,
    slug: raw.slug || slugify(String(raw.name ?? "")),
    isActive: raw.isActive === "on",
  });
  if (!parsed.success) return KO("Vérifiez le nom de la marque et son adresse (minuscules, chiffres et tirets).");
  const b = parsed.data;
  const row = {
    name: b.name,
    slug: b.slug,
    description_fr: b.descriptionFr,
    description_en: b.descriptionEn,
    authorization_status: b.authorization,
    is_active: b.isActive,
    authorization_verified_at: ["authorized", "private_label"].includes(b.authorization) ? new Date().toISOString() : null,
  };
  const { data, error } = b.brandId
    ? await ctx.supabase.from("brands").update(row).eq("id", b.brandId).select("id")
    : await ctx.supabase.from("brands").insert(row).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(b.brandId ? "Marque enregistrée." : "Marque ajoutée.");
}

// ---------------------------------------------------------------- Orders

export async function updateOrderStatus(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ orderId: z.uuid(), kind: z.enum(["procurement", "fulfillment"]), from: z.string(), to: z.string().min(1) })
    .safeParse(formToObject(formData));
  if (!parsed.success) return KO("Choisissez un nouveau statut.");
  const { orderId, kind, from, to } = parsed.data;
  if (!canTransition(kind, from, to) || from === to) return KO("Ce changement de statut n'est pas autorisé.");
  const column = kind === "procurement" ? "procurement_status" : "fulfillment_status";
  const { data, error } = await ctx.supabase
    .from("orders")
    .update({ [column]: to })
    .eq("id", orderId)
    .eq(column, from)
    .select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return KO("La commande a changé entre-temps : rechargez la page.");
  return OK("Statut mis à jour (historique enregistré).");
}

export async function recordItemCost(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const cost = parsePriceToCents(formData.get("unitCost"));
  const parsed = z
    .object({ itemId: z.uuid(), currency: z.enum(["CAD", "USD"]) })
    .safeParse(formToObject(formData));
  if (!parsed.success || cost === null || Number.isNaN(cost)) return KO("Coût invalide : par exemple 12,50.");
  const { data, error } = await ctx.supabase
    .from("order_items")
    .update({ unit_cost_cents: cost, cost_currency: parsed.data.currency })
    .eq("id", parsed.data.itemId)
    .select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Coût fournisseur enregistré.");
}

export async function addShipment(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = shipmentSchema.safeParse(formToObject(formData));
  if (!parsed.success) return KO("Indiquez le transporteur et le numéro de suivi (lien de suivi en https:// facultatif).");
  const { orderId, carrier, trackingNumber, trackingUrl } = parsed.data;

  const { data: order, error: orderError } = await ctx.supabase
    .from("orders")
    .select(
      "payment_status, fulfillment_status, order_items ( id, quantity ), shipments ( leg, shipment_items ( order_item_id, quantity ) )",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (orderError || !order) return KO(friendly(orderError));
  if (!["paid", "partially_refunded"].includes(order.payment_status)) return KO("La commande doit d'abord être payée.");

  const shipped = new Map<string, number>();
  for (const s of (order.shipments ?? []) as { leg: string; shipment_items: { order_item_id: string; quantity: number }[] }[]) {
    if (s.leg === "supplier_to_merchant") continue;
    for (const i of s.shipment_items) shipped.set(i.order_item_id, (shipped.get(i.order_item_id) ?? 0) + i.quantity);
  }
  const remaining = (order.order_items as { id: string; quantity: number }[])
    .map((i) => ({ order_item_id: i.id, quantity: i.quantity - (shipped.get(i.id) ?? 0) }))
    .filter((i) => i.quantity > 0);
  if (!remaining.length) return KO("Tous les articles de cette commande sont déjà expédiés.");

  const { data: shipment, error } = await ctx.supabase
    .from("shipments")
    .insert({
      order_id: orderId,
      leg: "supplier_to_customer",
      carrier,
      tracking_number: trackingNumber,
      tracking_url: trackingUrl,
      status: "shipped",
      shipped_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !shipment) return KO(friendly(error));
  const { error: itemsError } = await ctx.supabase
    .from("shipment_items")
    .insert(remaining.map((i) => ({ ...i, shipment_id: shipment.id })));
  if (itemsError) return KO(friendly(itemsError));

  if (canTransition("fulfillment", order.fulfillment_status, "shipped") && order.fulfillment_status !== "shipped") {
    const { error: statusError } = await ctx.supabase.from("orders").update({ fulfillment_status: "shipped" }).eq("id", orderId);
    if (statusError) return KO(friendly(statusError));
  }
  // The database queued the shipping email (tracking number): send it now.
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return OK("Expédition enregistrée avec son numéro de suivi ; la cliente est prévenue par courriel.");
}

export async function addOrderNote(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await admin();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ orderId: z.uuid(), note: z.string().trim().min(2).max(2000) })
    .safeParse(formToObject(formData));
  if (!parsed.success) return KO("La note est vide.");
  const { error } = await ctx.supabase.from("order_status_history").insert({
    order_id: parsed.data.orderId,
    kind: "note",
    note: parsed.data.note,
    visible_to_customer: false,
    actor_user_id: ctx.userId,
    actor_kind: "admin",
  });
  if (error) return KO(friendly(error));
  return OK("Note interne ajoutée.");
}
