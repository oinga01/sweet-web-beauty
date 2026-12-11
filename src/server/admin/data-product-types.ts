import "server-only";
import type { AttributeOptionInput } from "@/lib/admin/attribute-options";
import type { AttributeKind, RegulatoryProfile } from "@/lib/domain/types";
import { adminPageClient } from "./guard";

export interface AdminAttribute {
  id: string;
  key: string;
  labelFr: string;
  labelEn: string;
  kind: AttributeKind;
  options: AttributeOptionInput[];
  unit: string | null;
  filterable: boolean;
  required: boolean;
  position: number;
}

export interface AdminProductType {
  id: string;
  key: string;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  hasSkinProfile: boolean;
  hasIngredients: boolean;
  hasUsage: boolean;
  hasWarnings: boolean;
  hasSize: boolean;
  regulatoryProfile: RegulatoryProfile;
  returnWindowDays: number | null;
  returnsOpenedAllowed: boolean;
  position: number;
  isActive: boolean;
  productCount: number;
  attributes: AdminAttribute[];
}

export interface AdminAttributeValue {
  textFr: string;
  textEn: string;
  number: number | null;
  boolean: boolean | null;
  options: string[];
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

export async function listAdminProductTypes(): Promise<AdminProductType[]> {
  const { supabase } = await adminPageClient();
  const [types, products] = await Promise.all([
    supabase
      .from("product_types")
      .select(
        `id, key, name_fr, name_en, description_fr, description_en, has_skin_profile, has_ingredients, has_usage,
         has_warnings, has_size, regulatory_profile, return_window_days, returns_opened_allowed, position, is_active,
         attribute_definitions ( id, key, label_fr, label_en, kind, options, unit, filterable, required, position )`,
      )
      .order("position"),
    supabase.from("products").select("product_type_id"),
  ]);
  if (types.error) fail("product types", types.error);
  if (products.error) fail("products", products.error);
  const counts = new Map<string, number>();
  for (const p of products.data ?? []) counts.set(p.product_type_id, (counts.get(p.product_type_id) ?? 0) + 1);
  return (types.data ?? []).map((t) => ({
    id: t.id,
    key: t.key,
    nameFr: t.name_fr,
    nameEn: t.name_en,
    descriptionFr: t.description_fr ?? "",
    descriptionEn: t.description_en ?? "",
    hasSkinProfile: t.has_skin_profile,
    hasIngredients: t.has_ingredients,
    hasUsage: t.has_usage,
    hasWarnings: t.has_warnings,
    hasSize: t.has_size,
    regulatoryProfile: t.regulatory_profile,
    returnWindowDays: t.return_window_days,
    returnsOpenedAllowed: t.returns_opened_allowed,
    position: t.position,
    isActive: t.is_active,
    productCount: counts.get(t.id) ?? 0,
    attributes: [...((t.attribute_definitions ?? []) as Record<string, unknown>[])]
      .sort((a, b) => (a.position as number) - (b.position as number))
      .map((a) => ({
        id: a.id as string,
        key: a.key as string,
        labelFr: a.label_fr as string,
        labelEn: a.label_en as string,
        kind: a.kind as AttributeKind,
        options: (a.options as AttributeOptionInput[] | null) ?? [],
        unit: (a.unit as string | null) ?? null,
        filterable: Boolean(a.filterable),
        required: Boolean(a.required),
        position: a.position as number,
      })),
  }));
}

/** The product's values, by attribute id. */
export async function getAdminAttributeValues(productId: string): Promise<Record<string, AdminAttributeValue>> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("product_attribute_values")
    .select("attribute_id, value_text_fr, value_text_en, value_number, value_boolean, value_options")
    .eq("product_id", productId);
  if (error) fail("product characteristics", error);
  return Object.fromEntries(
    (data ?? []).map((v) => [
      v.attribute_id,
      {
        textFr: v.value_text_fr ?? "",
        textEn: v.value_text_en ?? "",
        number: v.value_number === null ? null : Number(v.value_number),
        boolean: v.value_boolean,
        options: v.value_options ?? [],
      },
    ]),
  );
}
