"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { formToObject, slugify } from "@/lib/admin/forms";
import { planProductImport, type ImportPlan } from "@/lib/admin/product-import";
import { MARKET_CURRENCY, MARKETS } from "@/lib/domain/types";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";

// ---------------------------------------------------------------- Categories

const categorySchema = z.object({
  categoryId: z.uuid().optional(),
  nameFr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug")
    .max(120),
  parentId: z.uuid().or(z.literal("").transform(() => null)),
  position: z.coerce.number().int().min(0).max(10000),
  descriptionFr: z.string().trim().max(2000),
  descriptionEn: z.string().trim().max(2000),
  isActive: z.boolean(),
  requiresSpecialReview: z.boolean(),
  defaultTypeId: z.uuid().or(z.literal("").transform(() => null)),
});

export async function saveCategory(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const parsed = categorySchema.safeParse({
    ...raw,
    categoryId: raw.categoryId || undefined,
    slug: raw.slug || slugify(String(raw.nameFr ?? "")),
    position: raw.position || "0",
    isActive: raw.isActive === "on",
    requiresSpecialReview: raw.requiresSpecialReview === "on",
    defaultTypeId: raw.defaultTypeId ?? "",
  });
  if (!parsed.success) return KO("Vérifiez les noms FR/EN et l'adresse (minuscules, chiffres et tirets).");
  const c = parsed.data;
  if (c.categoryId && c.parentId === c.categoryId) return KO("Une catégorie ne peut pas être sa propre catégorie parente.");
  if (c.parentId) {
    // Two levels only (category → sub-category): no loops, no deep trees.
    const [{ data: parent }, { count: children }] = await Promise.all([
      ctx.supabase.from("categories").select("parent_id").eq("id", c.parentId).maybeSingle(),
      c.categoryId
        ? ctx.supabase.from("categories").select("id", { count: "exact", head: true }).eq("parent_id", c.categoryId)
        : Promise.resolve({ count: 0 }),
    ]);
    if (!parent) return KO("Catégorie parente introuvable.");
    if (parent.parent_id) return KO("Choisissez une catégorie principale comme parente (deux niveaux maximum).");
    if ((children ?? 0) > 0) return KO("Cette catégorie a des sous-catégories : elle doit rester une catégorie principale.");
  }
  const row = {
    name_fr: c.nameFr,
    name_en: c.nameEn,
    slug: c.slug,
    parent_id: c.parentId,
    position: c.position,
    description_fr: c.descriptionFr || null,
    description_en: c.descriptionEn || null,
    is_active: c.isActive,
    requires_special_review: c.requiresSpecialReview,
    default_product_type_id: c.defaultTypeId,
  };
  const { data, error } = c.categoryId
    ? await ctx.supabase.from("categories").update(row).eq("id", c.categoryId).select("id")
    : await ctx.supabase.from("categories").insert(row).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(c.categoryId ? "Catégorie enregistrée." : "Catégorie ajoutée.");
}

export async function deleteCategory(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(formData.get("categoryId"));
  if (!id.success) return KO("Catégorie introuvable.");
  const [{ count: children }, { count: products }] = await Promise.all([
    ctx.supabase.from("categories").select("id", { count: "exact", head: true }).eq("parent_id", id.data),
    ctx.supabase.from("product_categories").select("product_id", { count: "exact", head: true }).eq("category_id", id.data),
  ]);
  if ((children ?? 0) > 0) return KO("Cette catégorie contient des sous-catégories : déplacez-les ou désactivez-la.");
  if ((products ?? 0) > 0) return KO("Des produits sont rangés dans cette catégorie : désactivez-la plutôt (elle sera masquée).");
  const { data, error } = await ctx.supabase.from("categories").delete().eq("id", id.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Catégorie supprimée.");
}

// ---------------------------------------------------------------- CSV import

export interface ImportReport {
  ok: boolean;
  message: string;
  errors: { line: number; message: string }[];
  summary: { productsToCreate: number; productsToUpdate: number; formats: number; lines: number } | null;
  imported: boolean;
}

// Server actions accept up to 1 MB per request: ~2,000 lines of products.
const MAX_CSV_BYTES = 900_000;

type Ctx = NonNullable<Awaited<ReturnType<typeof adminContext>>>;

/** Resolves brands/categories and checks SKUs against the database. Never trusts the browser. */
async function resolvePlan(ctx: Ctx, csv: string) {
  const plan: ImportPlan = planProductImport(csv);
  const errors = [...plan.errors];
  const [brands, categories, productTypes, existingProducts, existingVariants] = await Promise.all([
    ctx.supabase.from("brands").select("id, slug, name"),
    ctx.supabase.from("categories").select("id, slug"),
    ctx.supabase.from("product_types").select("id, key, name_fr"),
    ctx.supabase.from("products").select("id, slug").in("slug", plan.products.map((p) => p.slug).slice(0, 1000)),
    ctx.supabase
      .from("product_variants")
      .select("id, sku, product_id")
      .in("sku", plan.products.flatMap((p) => p.variants.map((v) => v.sku)).slice(0, 2000)),
  ]);
  const brandOf = new Map<string, string>();
  for (const b of brands.data ?? []) {
    brandOf.set(b.slug.toLowerCase(), b.id);
    brandOf.set(b.name.toLowerCase(), b.id);
  }
  const categoryOf = new Map((categories.data ?? []).map((c) => [c.slug.toLowerCase(), c.id]));
  const typeOf = new Map<string, string>();
  for (const t of productTypes.data ?? []) {
    typeOf.set(t.key.toLowerCase(), t.id);
    typeOf.set(t.name_fr.toLowerCase(), t.id);
  }
  const productOf = new Map((existingProducts.data ?? []).map((p) => [p.slug, p.id]));
  const variantOf = new Map((existingVariants.data ?? []).map((v) => [v.sku, v]));

  const resolved = plan.products.flatMap((product) => {
    const brandId = brandOf.get(product.brandKey.toLowerCase());
    const categoryId = product.categoryKey ? categoryOf.get(product.categoryKey.toLowerCase()) : null;
    const typeId = product.typeKey ? typeOf.get(product.typeKey.toLowerCase()) : null;
    const problems: string[] = [];
    if (!brandId) problems.push(`marque « ${product.brandKey} » inconnue (créez-la d'abord dans Marques)`);
    if (product.categoryKey && !categoryId) problems.push(`catégorie « ${product.categoryKey} » inconnue (indiquez son adresse, ex. serums)`);
    if (product.typeKey && !typeId) problems.push(`type de produit « ${product.typeKey} » inconnu (voir Catalogue → Types de produits)`);
    const productId = productOf.get(product.slug) ?? null;
    for (const variant of product.variants) {
      const existing = variantOf.get(variant.sku);
      if (existing && existing.product_id !== productId) {
        errors.push({ line: variant.line, message: `le SKU ${variant.sku} appartient déjà à un autre produit` });
      }
    }
    if (problems.length) {
      errors.push({ line: product.line, message: problems.join(" ; ") });
      return [];
    }
    return [{ ...product, brandId: brandId!, categoryId: categoryId ?? null, typeId: typeId ?? null, productId }];
  });
  errors.sort((a, b) => a.line - b.line);
  return { resolved, errors, lines: Math.max(0, csv.split(/\r?\n/).filter((l) => l.trim()).length - 1) };
}

export async function importProducts(_prev: ImportReport, formData: FormData): Promise<ImportReport> {
  const empty: ImportReport = { ok: false, message: "", errors: [], summary: null, imported: false };
  const ctx = await adminContext();
  if (!ctx) return { ...empty, message: DENIED.message };
  const csv = String(formData.get("csv") ?? "");
  const execute = formData.get("mode") === "import";
  if (!csv.trim()) return { ...empty, message: "Choisissez un fichier CSV." };
  if (csv.length > MAX_CSV_BYTES) return { ...empty, message: "Fichier trop volumineux (900 Ko maximum) : découpez-le en plusieurs fichiers." };

  const { resolved, errors, lines } = await resolvePlan(ctx, csv);
  const summary = {
    productsToCreate: resolved.filter((p) => !p.productId).length,
    productsToUpdate: resolved.filter((p) => p.productId).length,
    formats: resolved.reduce((n, p) => n + p.variants.length, 0),
    lines,
  };
  if (errors.length) {
    return { ok: false, message: "Corrigez ces lignes puis vérifiez de nouveau : rien n'a été importé.", errors, summary, imported: false };
  }
  if (!execute) {
    return { ok: true, message: "Fichier valide. Vérifiez le résumé, puis cliquez sur « Importer ».", errors: [], summary, imported: false };
  }

  for (const product of resolved) {
    const fields = {
      name_fr: product.nameFr,
      name_en: product.nameEn,
      brand_id: product.brandId,
      short_description_fr: product.fields.shortFr,
      short_description_en: product.fields.shortEn,
      description_fr: product.fields.descriptionFr,
      description_en: product.fields.descriptionEn,
      how_to_use_fr: product.fields.howToUseFr,
      how_to_use_en: product.fields.howToUseEn,
      warnings_fr: product.fields.warningsFr,
      warnings_en: product.fields.warningsEn,
      country_of_origin: product.fields.countryOfOrigin,
      ...(product.categoryId ? { primary_category_id: product.categoryId } : {}),
      ...(product.typeId ? { product_type_id: product.typeId } : {}),
    };
    let productId = product.productId;
    if (productId) {
      // Empty cells never erase what is already on the product sheet.
      const changes = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null));
      const { error } = await ctx.supabase.from("products").update(changes).eq("id", productId);
      if (error) return { ...empty, message: `Ligne ${product.line} : ${friendly(error)}`, summary };
    } else {
      // New products are always created as drafts: nothing appears on the store without review.
      const { data, error } = await ctx.supabase
        .from("products")
        .insert({ ...fields, slug: product.slug, status: "draft" })
        .select("id")
        .single();
      if (error || !data) return { ...empty, message: `Ligne ${product.line} : ${friendly(error)}`, summary };
      productId = data.id as string;
    }
    if (product.categoryId) {
      await ctx.supabase.from("product_categories").upsert({ product_id: productId, category_id: product.categoryId }, { onConflict: "product_id,category_id" });
    }
    if (product.ingredients.length) {
      await ctx.supabase.from("product_ingredients").delete().eq("product_id", productId);
      const { error } = await ctx.supabase
        .from("product_ingredients")
        .insert(product.ingredients.map((inci_name, position) => ({ product_id: productId, position, inci_name })));
      if (error) return { ...empty, message: `Ligne ${product.line} : ${friendly(error)}`, summary };
    }
    for (const [position, variant] of product.variants.entries()) {
      const { data, error } = await ctx.supabase
        .from("product_variants")
        .upsert(
          {
            product_id: productId,
            sku: variant.sku,
            name_fr: variant.nameFr,
            name_en: variant.nameEn,
            size_value: variant.sizeValue,
            size_unit: variant.sizeUnit,
            weight_grams: variant.weightGrams,
            availability: variant.availability,
            position,
          },
          { onConflict: "sku" },
        )
        .select("id")
        .single();
      if (error || !data) return { ...empty, message: `Ligne ${variant.line} : ${friendly(error)}`, summary };
      for (const market of MARKETS) {
        const amount = market === "CA" ? variant.priceCa : variant.priceUs;
        if (amount === null) continue;
        const { error: priceError } = await ctx.supabase
          .from("product_prices")
          .upsert({ variant_id: data.id, market, currency: MARKET_CURRENCY[market], amount_cents: amount }, { onConflict: "variant_id,market" });
        if (priceError) return { ...empty, message: `Ligne ${variant.line} : ${friendly(priceError)}`, summary };
      }
    }
  }
  refresh();
  return {
    ok: true,
    message: `Import terminé : ${summary.productsToCreate} produit(s) créé(s) en brouillon, ${summary.productsToUpdate} mis à jour, ${summary.formats} format(s).`,
    errors: [],
    summary,
    imported: true,
  };
}
