"use server";

import { z } from "zod";
import { torontoDayToIso } from "@/lib/admin/dates";
import { formToObject, parsePriceToCents } from "@/lib/admin/forms";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const promotionSchema = z.object({
  promotionId: z.uuid().optional(),
  name: z.string().trim().min(1).max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z0-9_-]{3,40})?$/, "code")
    .transform((v) => (v === "" ? null : v)),
  descriptionFr: z.string().trim().max(300),
  descriptionEn: z.string().trim().max(300),
  kind: z.enum(["percentage", "fixed_amount", "free_shipping"]),
  markets: z.array(z.enum(["CA", "US"])).min(1, "markets"),
  scope: z.enum(["all", "category", "product"]),
  productIds: z.array(z.uuid()).max(500),
  categoryIds: z.array(z.uuid()).max(200),
  startsOn: day,
  endsOn: day.or(z.literal("")),
  usageLimit: z
    .string()
    .trim()
    .regex(/^(\d{1,7})?$/)
    .transform((v) => (v === "" ? null : Number(v))),
  isActive: z.boolean(),
});

const MESSAGES: Record<string, string> = {
  code: "Code : 3 à 40 caractères, lettres, chiffres, tiret ou souligné (ex. BIENVENUE10).",
  markets: "Choisissez au moins un pays.",
};

export async function savePromotion(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const raw = formToObject(formData, ["markets", "productIds", "categoryIds"]);
  const parsed = promotionSchema.safeParse({ ...raw, promotionId: raw.promotionId || undefined, isActive: raw.isActive === "on" });
  if (!parsed.success) return KO(MESSAGES[parsed.error.issues[0]?.message ?? ""] ?? "Vérifiez le nom, le type, les pays et les dates.");
  const p = parsed.data;

  let percentOffBps: number | null = null;
  let amountOffCents: number | null = null;
  let amountCurrency: "CAD" | "USD" | null = null;
  if (p.kind === "percentage") {
    const percent = Number(String(raw.percentOff ?? "").replace(",", "."));
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) return KO("Pourcentage invalide : entre 1 et 100 (ex. 10 ou 12,5).");
    percentOffBps = Math.round(percent * 100);
  }
  if (p.kind === "fixed_amount") {
    amountOffCents = parsePriceToCents(raw.amountOff);
    if (amountOffCents === null || Number.isNaN(amountOffCents) || amountOffCents <= 0) return KO("Montant de remise invalide (ex. 5,00).");
    if (p.markets.length !== 1) return KO("Une remise en dollars vaut pour un seul pays : CAD pour le Canada ou USD pour les États-Unis.");
    amountCurrency = p.markets[0] === "CA" ? "CAD" : "USD";
  }
  const minSubtotal = parsePriceToCents(raw.minSubtotal) ?? 0;
  if (Number.isNaN(minSubtotal)) return KO("Montant minimum de commande invalide (ex. 50,00).");
  if (p.scope === "product" && !p.productIds.length) return KO("Choisissez au moins un produit concerné.");
  if (p.scope === "category" && !p.categoryIds.length) return KO("Choisissez au moins une catégorie concernée.");

  const startsAt = torontoDayToIso(p.startsOn, "start");
  const endsAt = p.endsOn ? torontoDayToIso(p.endsOn, "end") : null;
  if (endsAt && endsAt <= startsAt) return KO("La date de fin doit être après la date de début.");

  const row = {
    name: p.name,
    code: p.code,
    description_fr: p.descriptionFr || null,
    description_en: p.descriptionEn || null,
    kind: p.kind,
    percent_off_bps: percentOffBps,
    amount_off_cents: amountOffCents,
    amount_currency: amountCurrency,
    markets: p.markets,
    scope: p.scope,
    min_subtotal_cents: minSubtotal,
    starts_at: startsAt,
    ends_at: endsAt,
    usage_limit: p.usageLimit,
    is_active: p.isActive,
  };
  const saved = p.promotionId
    ? await ctx.supabase.from("promotions").update(row).eq("id", p.promotionId).select("id").maybeSingle()
    : await ctx.supabase.from("promotions").insert(row).select("id").single();
  if (saved.error || !saved.data) return saved.error ? KO(friendly(saved.error)) : DENIED;
  const promotionId = saved.data.id as string;

  const { error: clearError } = await ctx.supabase.from("promotion_targets").delete().eq("promotion_id", promotionId);
  if (clearError) return KO(friendly(clearError));
  const targets: { promotion_id: string; product_id?: string; category_id?: string }[] =
    p.scope === "product"
      ? p.productIds.map((product_id) => ({ promotion_id: promotionId, product_id }))
      : p.scope === "category"
        ? p.categoryIds.map((category_id) => ({ promotion_id: promotionId, category_id }))
        : [];
  if (targets.length) {
    const { error } = await ctx.supabase.from("promotion_targets").insert(targets);
    if (error) return KO(friendly(error));
  }
  return OK(p.promotionId ? "Promotion enregistrée." : "Promotion créée.");
}

export async function deletePromotion(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(formData.get("promotionId"));
  if (!id.success) return KO("Promotion introuvable.");
  const { data: promo } = await ctx.supabase.from("promotions").select("usage_count").eq("id", id.data).maybeSingle();
  if (promo && promo.usage_count > 0) return KO("Cette promotion a déjà servi : désactivez-la plutôt (l'historique des commandes y fait référence).");
  const { data, error } = await ctx.supabase.from("promotions").delete().eq("id", id.data).select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  return OK("Promotion supprimée.");
}

export async function unsubscribeSubscriber(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z.object({ email: z.email().max(320), locale: z.enum(["fr", "en"]) }).safeParse(formToObject(formData));
  if (!parsed.success) return KO("Adresse invalide.");
  const { data, error } = await ctx.supabase
    .from("newsletter_subscribers")
    .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() })
    .eq("email", parsed.data.email.toLowerCase())
    .select("email");
  if (error) return KO(friendly(error));
  if (!data?.length) return DENIED;
  // Keep a trace of the withdrawal next to the original consent (CASL proof).
  await ctx.supabase.from("marketing_consents").insert({
    email: parsed.data.email.toLowerCase(),
    granted: false,
    consent_text: "Désinscription enregistrée par l'administration",
    source: "admin",
    locale: parsed.data.locale,
  });
  return OK("Adresse désinscrite : elle ne recevra plus de courriels marketing.");
}
