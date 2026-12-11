"use server";

import { z } from "zod";
import { formToObject, parsePriceToCents } from "@/lib/admin/forms";
import { isValidRegion } from "@/lib/domain/regions";
import { MARKET_CURRENCY, type Market } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => v === "" || z.email().safeParse(v).success, "email")
  .transform((v) => (v === "" ? null : v));

async function updateStore(values: Record<string, unknown>, message: string): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const { data, error } = await ctx.supabase.from("store_settings").update(values).eq("id", 1).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(message);
}

export async function saveGeneralSettings(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = z
    .object({
      storeName: z.string().trim().min(1).max(120),
      supportEmail: optionalEmail,
      adminNotificationEmail: optionalEmail,
      securityContactEmail: optionalEmail,
      legalEntityName: text(200),
      legalAddress: text(400),
      businessNumber: text(100),
      primaryDomain: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^(([a-z0-9-]+\.)+[a-z]{2,})?$/, "domain")
        .transform((v) => (v === "" ? null : v)),
      customsPolicyFr: text(2000),
      customsPolicyEn: text(2000),
      returnWindowDays: z.coerce.number().int().min(0).max(365),
    })
    .safeParse(formToObject(formData));
  if (!parsed.success) {
    const reason = parsed.error.issues[0]?.message;
    return KO(reason === "email" ? "Une des adresses courriel est invalide." : reason === "domain" ? "Domaine invalide (ex. sweetwebbeauty.com, sans https://)." : "Vérifiez les champs (nom de la boutique obligatoire, délai de retour de 0 à 365 jours).");
  }
  const s = parsed.data;
  return updateStore(
    {
      store_name: s.storeName,
      support_email: s.supportEmail,
      admin_notification_email: s.adminNotificationEmail,
      security_contact_email: s.securityContactEmail,
      legal_entity_name: s.legalEntityName,
      legal_address: s.legalAddress,
      business_number: s.businessNumber,
      primary_domain: s.primaryDomain,
      customs_policy_fr: s.customsPolicyFr,
      customs_policy_en: s.customsPolicyEn,
      return_window_days: s.returnWindowDays,
    },
    "Informations de la boutique enregistrées.",
  );
}

export async function saveAnnouncement(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = z.object({ announcementFr: text(200), announcementEn: text(200) }).safeParse(formToObject(formData));
  if (!parsed.success) return KO("Bandeau : 200 caractères maximum par langue.");
  return updateStore(
    { announcement_fr: parsed.data.announcementFr, announcement_en: parsed.data.announcementEn },
    parsed.data.announcementFr || parsed.data.announcementEn ? "Bandeau d'annonce publié sur la boutique." : "Bandeau d'annonce retiré.",
  );
}

export async function setMaintenance(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const on = formData.get("maintenance") === "on";
  return updateStore({ maintenance_mode: on }, on ? "Mode maintenance activé : les achats sont suspendus." : "Mode maintenance désactivé.");
}

function brandAssetPath(url: string): string | null {
  const prefix = `${getEnv().supabase.url}/storage/v1/object/public/brand-assets/`;
  return url.startsWith(prefix) ? decodeURIComponent(url.slice(prefix.length)) : null;
}

export async function saveLogo(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const url = String(formData.get("url") ?? "");
  if (!brandAssetPath(url)) return KO("Logo invalide : téléversez-le depuis cette page.");
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const { data: current } = await ctx.supabase.from("store_settings").select("logo_url").eq("id", 1).maybeSingle();
  const result = await updateStore({ logo_url: url }, "Logo mis à jour sur la boutique.");
  // The previous file is no longer used anywhere: remove it from storage.
  const previous = current?.logo_url && current.logo_url !== url ? brandAssetPath(current.logo_url) : null;
  if (result.ok && previous) await ctx.supabase.storage.from("brand-assets").remove([previous]);
  return result;
}

export async function removeLogo(): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const { data: current } = await ctx.supabase.from("store_settings").select("logo_url").eq("id", 1).maybeSingle();
  const result = await updateStore({ logo_url: null }, "Logo retiré : le logo provisoire est de nouveau affiché.");
  const path = current?.logo_url ? brandAssetPath(current.logo_url) : null;
  if (result.ok && path) await ctx.supabase.storage.from("brand-assets").remove([path]);
  return result;
}

// ---------------------------------------------------------------- Taxes

/** "13", "9,975" → 0.13, 0.09975 (rate stored with 6 decimals). */
function percentToRate(raw: unknown): number | null {
  const text = String(raw ?? "").replace(",", ".").trim();
  if (text === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value >= 100) return null;
  return Math.round(value * 10_000) / 1_000_000;
}

export async function saveTaxRule(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const id = z.uuid().safeParse(raw.taxId);
  const rate = percentToRate(raw.ratePercent);
  if (!id.success || rate === null) return KO("Taux invalide : un pourcentage entre 0 et 100 (ex. 13 ou 9,975).");
  const { data, error } = await ctx.supabase
    .from("tax_settings")
    .update({
      rate,
      is_collected: raw.isCollected === "on",
      applies_to_shipping: raw.appliesToShipping === "on",
      registration_number: String(raw.registrationNumber ?? "").trim().slice(0, 60) || null,
    })
    .eq("id", id.data)
    .select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(raw.isCollected === "on" ? "Taxe enregistrée : elle sera perçue." : "Taxe enregistrée : elle n'est pas perçue.");
}

export async function addTaxRule(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const country = raw.country === "CA" ? "CA" : "US";
  const region = String(raw.region ?? "").trim().toUpperCase();
  const rate = percentToRate(raw.ratePercent);
  const type = z.enum(["GST", "HST", "PST", "QST", "RST", "SALES_TAX"]).safeParse(raw.taxType);
  if (!isValidRegion(country, region)) return KO(`Code de ${country === "CA" ? "province" : "l'État"} invalide (ex. ${country === "CA" ? "BC" : "NY"}).`);
  if (rate === null || !type.success) return KO("Type de taxe ou taux invalide.");
  const label = String(raw.label ?? "").trim().slice(0, 60) || (country === "US" ? `Sales tax (${region})` : `${type.data} (${region})`);
  const { error } = await ctx.supabase.from("tax_settings").insert({
    country,
    region_code: region,
    tax_type: type.data,
    label_fr: label,
    label_en: label,
    rate,
    is_collected: raw.isCollected === "on",
    applies_to_shipping: raw.appliesToShipping === "on",
    effective_from: new Date().toISOString().slice(0, 10),
    notes: "Ajoutée depuis l'administration",
  });
  if (error) return KO(friendly(error));
  return OK("Taxe ajoutée.");
}

// ---------------------------------------------------------------- Shipping

export async function saveShippingZone(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const country: Market = raw.country === "US" ? "US" : "CA";
  const regions = String(raw.regions ?? "")
    .split(/[\s,;]+/)
    .map((r) => r.trim().toUpperCase())
    .filter(Boolean);
  const invalid = regions.filter((r) => !isValidRegion(country, r));
  if (invalid.length) return KO(`Codes inconnus pour ce pays : ${invalid.join(", ")}.`);
  const name = String(raw.name ?? "").trim().slice(0, 120);
  if (!name) return KO("Donnez un nom à la zone (ex. Canada — Nord).");
  const row = {
    name,
    country,
    region_codes: regions.length ? regions : null,
    is_active: raw.isActive === "on",
    position: Number.parseInt(String(raw.position ?? "0"), 10) || 0,
  };
  const zoneId = z.uuid().safeParse(raw.zoneId);
  const { data, error } = zoneId.success
    ? await ctx.supabase.from("shipping_zones").update(row).eq("id", zoneId.data).select("id")
    : await ctx.supabase.from("shipping_zones").insert(row).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(zoneId.success ? "Zone enregistrée." : "Zone ajoutée : ajoutez-lui au moins un tarif.");
}

export async function deleteShippingZone(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(formData.get("zoneId"));
  if (!id.success) return KO("Zone introuvable.");
  const { data, error } = await ctx.supabase.from("shipping_zones").delete().eq("id", id.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Zone et tarifs supprimés.");
}

export async function saveShippingRate(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData);
  const zoneId = z.uuid().safeParse(raw.zoneId);
  if (!zoneId.success) return KO("Zone introuvable.");
  const { data: zone } = await ctx.supabase.from("shipping_zones").select("country").eq("id", zoneId.data).maybeSingle();
  if (!zone) return DENIED;
  const amount = parsePriceToCents(raw.amount);
  const freeOverRaw = parsePriceToCents(raw.freeOver);
  const freeOver = freeOverRaw === 0 ? null : freeOverRaw;
  const int = (v: unknown) => (String(v ?? "").trim() === "" ? null : Number.parseInt(String(v), 10));
  const minWeight = int(raw.minWeight) ?? 0;
  const maxWeight = int(raw.maxWeight);
  const daysMin = int(raw.daysMin);
  const daysMax = int(raw.daysMax);
  const nameFr = String(raw.nameFr ?? "").trim().slice(0, 120);
  const nameEn = String(raw.nameEn ?? "").trim().slice(0, 120);
  if (!nameFr || !nameEn) return KO("Nommez le tarif en français et en anglais (ex. Standard / Standard).");
  if (amount === null || Number.isNaN(amount)) return KO("Prix de livraison invalide (ex. 9,95 ; 0 pour gratuit).");
  if (freeOver !== null && Number.isNaN(freeOver)) return KO("Seuil de livraison gratuite invalide (ex. 75,00).");
  if ([minWeight, maxWeight, daysMin, daysMax].some((n) => n !== null && (Number.isNaN(n) || n < 0))) {
    return KO("Poids et délais : nombres entiers positifs.");
  }
  const row = {
    zone_id: zoneId.data,
    name_fr: nameFr,
    name_en: nameEn,
    carrier: String(raw.carrier ?? "").trim().slice(0, 100) || null,
    currency: MARKET_CURRENCY[zone.country as Market],
    min_weight_grams: minWeight,
    max_weight_grams: maxWeight,
    amount_cents: amount,
    free_over_cents: freeOver,
    estimated_days_min: daysMin,
    estimated_days_max: daysMax,
    is_active: raw.isActive === "on",
  };
  const rateId = z.uuid().safeParse(raw.rateId);
  const { data, error } = rateId.success
    ? await ctx.supabase.from("shipping_rates").update(row).eq("id", rateId.data).select("id")
    : await ctx.supabase.from("shipping_rates").insert(row).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK(rateId.success ? "Tarif enregistré." : "Tarif ajouté.");
}

export async function deleteShippingRate(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(formData.get("rateId"));
  if (!id.success) return KO("Tarif introuvable.");
  const { data, error } = await ctx.supabase.from("shipping_rates").delete().eq("id", id.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Tarif supprimé.");
}
