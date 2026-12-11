"use server";

import { z } from "zod";
import { attributeKey, KEY_PATTERN, parseAttributeOptions } from "@/lib/admin/attribute-options";
import { formToObject } from "@/lib/admin/forms";
import { ATTRIBUTE_KINDS, REGULATORY_PROFILES, type AttributeKind } from "@/lib/domain/types";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";

// Product types and their characteristics (Catalogue → Types de produits), and
// the characteristics of one product. Row Level Security: catalog.manage + MFA.

const on = (raw: Record<string, unknown>, name: string) => raw[name] === "on";
const id = z.uuid();

const typeSchema = z.object({
  typeId: id.optional(),
  key: z.string().regex(KEY_PATTERN).max(60),
  nameFr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  descriptionFr: z.string().trim().max(2000),
  descriptionEn: z.string().trim().max(2000),
  regulatoryProfile: z.enum(REGULATORY_PROFILES),
  returnWindowDays: z
    .literal("")
    .transform(() => null)
    .or(z.coerce.number().int().min(0).max(365)),
  position: z.coerce.number().int().min(0).max(10000),
});

export async function saveProductType(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const parsed = typeSchema.safeParse({
    ...raw,
    typeId: raw.typeId || undefined,
    key: String(raw.key ?? "").trim().toLowerCase() || attributeKey(String(raw.nameFr ?? "")),
    descriptionFr: raw.descriptionFr ?? "",
    descriptionEn: raw.descriptionEn ?? "",
    returnWindowDays: String(raw.returnWindowDays ?? "").trim(),
    position: raw.position || "0",
  });
  if (!parsed.success) {
    return KO("Vérifiez les noms FR/EN, le délai de retour (0 à 365 jours, ou vide = délai général) et le code (minuscules, chiffres et _).");
  }
  const t = parsed.data;
  const row = {
    name_fr: t.nameFr,
    name_en: t.nameEn,
    description_fr: t.descriptionFr || null,
    description_en: t.descriptionEn || null,
    has_skin_profile: on(raw, "hasSkinProfile"),
    has_ingredients: on(raw, "hasIngredients"),
    has_usage: on(raw, "hasUsage"),
    has_warnings: on(raw, "hasWarnings"),
    has_size: on(raw, "hasSize"),
    regulatory_profile: t.regulatoryProfile,
    return_window_days: t.returnWindowDays,
    returns_opened_allowed: on(raw, "returnsOpenedAllowed"),
    position: t.position,
    is_active: on(raw, "isActive"),
  };
  // The key is set once, at creation: filters and links rely on it.
  const { data, error } = t.typeId
    ? await ctx.supabase.from("product_types").update(row).eq("id", t.typeId).select("id")
    : await ctx.supabase
        .from("product_types")
        .insert({ ...row, key: t.key })
        .select("id");
  if (error) return KO(error.code === "23505" ? `Le code « ${t.key} » est déjà utilisé par un autre type.` : friendly(error));
  if (!data?.length) return DENIED;
  return OK(t.typeId ? "Type enregistré." : "Type ajouté. Ajoutez-lui maintenant ses caractéristiques.");
}

export async function deleteProductType(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const typeId = id.safeParse(formData.get("typeId"));
  if (!typeId.success) return KO("Type introuvable.");
  const [{ data: type }, { count }] = await Promise.all([
    ctx.supabase.from("product_types").select("key").eq("id", typeId.data).maybeSingle(),
    ctx.supabase.from("products").select("id", { count: "exact", head: true }).eq("product_type_id", typeId.data),
  ]);
  if (!type) return KO("Type introuvable.");
  if (type.key === "skincare") return KO("« Soin de la peau » est le type par défaut des nouveaux produits : il peut être renommé, pas supprimé.");
  if ((count ?? 0) > 0) return KO(`${count} produit(s) utilisent ce type : changez d'abord leur type, ou désactivez-le.`);
  const { data, error } = await ctx.supabase.from("product_types").delete().eq("id", typeId.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Type supprimé.");
}

const attributeSchema = z.object({
  attributeId: id.optional(),
  typeId: id,
  key: z.string().regex(KEY_PATTERN).max(60),
  labelFr: z.string().trim().min(1).max(120),
  labelEn: z.string().trim().min(1).max(120),
  kind: z.enum(ATTRIBUTE_KINDS),
  unit: z.string().trim().max(20),
  position: z.coerce.number().int().min(0).max(10000),
});

export async function saveAttribute(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const parsed = attributeSchema.safeParse({
    ...raw,
    attributeId: raw.attributeId || undefined,
    key: String(raw.key ?? "").trim().toLowerCase() || attributeKey(String(raw.labelFr ?? "")),
    kind: raw.kind || "text",
    unit: raw.unit ?? "",
    position: raw.position || "0",
  });
  if (!parsed.success) return KO("Vérifiez les libellés FR/EN et le code (minuscules, chiffres et _).");
  const a = parsed.data;
  const options = parseAttributeOptions(String(raw.options ?? ""));
  if (options.error) return KO(options.error);

  // The kind of an existing characteristic never changes (values depend on it).
  let kind: AttributeKind = a.kind;
  if (a.attributeId) {
    const { data: existing } = await ctx.supabase.from("attribute_definitions").select("kind").eq("id", a.attributeId).maybeSingle();
    if (!existing) return KO("Caractéristique introuvable.");
    kind = existing.kind as AttributeKind;
  }
  const isList = kind === "select" || kind === "multiselect";
  if (isList && options.options.length === 0) return KO("Une liste de choix a besoin d'au moins un choix (un par ligne).");
  const row = {
    label_fr: a.labelFr,
    label_en: a.labelEn,
    options: isList ? options.options : [],
    unit: kind === "number" ? a.unit || null : null,
    // Free text and numbers are shown on the product sheet, not as shop filters.
    filterable: on(raw, "filterable") && (isList || kind === "boolean"),
    required: on(raw, "required"),
    position: a.position,
  };
  const { data, error } = a.attributeId
    ? await ctx.supabase.from("attribute_definitions").update(row).eq("id", a.attributeId).select("id")
    : await ctx.supabase
        .from("attribute_definitions")
        .insert({ ...row, product_type_id: a.typeId, key: a.key, kind })
        .select("id");
  if (error) return KO(error.code === "23505" ? `Ce type a déjà une caractéristique « ${a.key} ».` : friendly(error));
  if (!data?.length) return DENIED;
  return OK(a.attributeId ? "Caractéristique enregistrée." : "Caractéristique ajoutée.");
}

export async function deleteAttribute(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const attributeId = id.safeParse(formData.get("attributeId"));
  if (!attributeId.success) return KO("Caractéristique introuvable.");
  const { data, error } = await ctx.supabase.from("attribute_definitions").delete().eq("id", attributeId.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Caractéristique supprimée (et ses valeurs sur les produits).");
}

// ---------------------------------------------------------------- One product

type ValueRow = {
  product_id: string;
  attribute_id: string;
  value_text_fr: string | null;
  value_text_en: string | null;
  value_number: number | null;
  value_boolean: boolean | null;
  value_options: string[];
};

export async function saveProductAttributes(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const productId = id.safeParse(formData.get("productId"));
  const typeId = id.safeParse(formData.get("typeId"));
  if (!productId.success || !typeId.success) return KO("Produit ou type introuvable.");
  const { data: product } = await ctx.supabase.from("products").select("id, product_type_id").eq("id", productId.data).maybeSingle();
  if (!product) return DENIED;
  const { data: definitions, error: definitionsError } = await ctx.supabase
    .from("attribute_definitions")
    .select("id, label_fr, kind, options, required")
    .eq("product_type_id", typeId.data);
  if (definitionsError) return KO(friendly(definitionsError));
  const defs = (definitions ?? []) as { id: string; label_fr: string; kind: AttributeKind; options: { value: string }[]; required: boolean }[];

  if (product.product_type_id !== typeId.data) {
    // New type: its sections apply at once; values of the old type's characteristics are removed.
    const { error } = await ctx.supabase.from("products").update({ product_type_id: typeId.data }).eq("id", productId.data);
    if (error) return KO(friendly(error));
    const cleanup = ctx.supabase.from("product_attribute_values").delete().eq("product_id", productId.data);
    const { error: cleanupError } = defs.length ? await cleanup.not("attribute_id", "in", `(${defs.map((d) => d.id).join(",")})`) : await cleanup;
    if (cleanupError) return KO(friendly(cleanupError));
    return OK("Type de produit changé. Complétez maintenant ses caractéristiques.");
  }

  const rows: ValueRow[] = [];
  const empty: string[] = [];
  for (const def of defs) {
    const field = `attr:${def.id}`;
    const base = { product_id: productId.data, attribute_id: def.id, value_text_fr: null, value_text_en: null, value_number: null, value_boolean: null, value_options: [] };
    let row: ValueRow | null = null;
    if (def.kind === "text") {
      const fr = String(formData.get(`${field}:fr`) ?? "").trim();
      const en = String(formData.get(`${field}:en`) ?? "").trim();
      if (fr.length > 500 || en.length > 500) return KO(`« ${def.label_fr} » : 500 caractères maximum.`);
      if (fr || en) row = { ...base, value_text_fr: fr || null, value_text_en: en || null };
    } else if (def.kind === "number") {
      const text = String(formData.get(field) ?? "").trim().replace(",", ".");
      if (text) {
        const value = Number(text);
        if (!Number.isFinite(value) || Math.abs(value) >= 1e9) return KO(`« ${def.label_fr} » : nombre invalide.`);
        row = { ...base, value_number: value };
      }
    } else if (def.kind === "boolean") {
      const value = String(formData.get(field) ?? "");
      if (value === "true" || value === "false") row = { ...base, value_boolean: value === "true" };
    } else {
      const allowed = new Set((def.options ?? []).map((o) => o.value));
      const values = formData
        .getAll(field)
        .map(String)
        .filter((v) => allowed.has(v));
      const chosen = def.kind === "select" ? values.slice(0, 1) : [...new Set(values)];
      if (chosen.length) row = { ...base, value_options: chosen };
    }
    if (row) rows.push(row);
    else if (def.required) return KO(`« ${def.label_fr} » est obligatoire pour ce type de produit.`);
    else empty.push(def.id);
  }
  if (rows.length) {
    const { error } = await ctx.supabase.from("product_attribute_values").upsert(rows, { onConflict: "product_id,attribute_id" });
    if (error) return KO(friendly(error));
  }
  if (empty.length) {
    const { error } = await ctx.supabase.from("product_attribute_values").delete().eq("product_id", productId.data).in("attribute_id", empty);
    if (error) return KO(friendly(error));
  }
  return OK("Caractéristiques enregistrées.");
}
