"use server";

import { z } from "zod";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";
import { ADMIN_TEMPLATES, CUSTOMER_TEMPLATES } from "@/server/email/copy";
import { processEmailQueue } from "@/server/email/queue";

const TEMPLATES = [...CUSTOMER_TEMPLATES, ...ADMIN_TEMPLATES, "supplier_purchase_order"] as const;

/** Subject, title and introduction of an email, per language (empty = default text). */
export async function saveEmailTemplate(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({
      template: z.enum(TEMPLATES),
      locale: z.enum(["fr", "en"]),
      subject: z.string().trim().max(200),
      heading: z.string().trim().max(200),
      intro: z.string().trim().max(2000),
    })
    .safeParse(Object.fromEntries(["template", "locale", "subject", "heading", "intro"].map((k) => [k, String(formData.get(k) ?? "")])));
  if (!parsed.success) return KO("Objet et titre : 200 caractères maximum ; introduction : 2 000.");
  const { template, locale, subject, heading, intro } = parsed.data;
  if (!subject && !heading && !intro) {
    const { error } = await ctx.supabase.from("email_template_overrides").delete().eq("template", template).eq("locale", locale);
    if (error) return KO(friendly(error));
    return OK("Textes par défaut rétablis.");
  }
  const { error } = await ctx.supabase
    .from("email_template_overrides")
    .upsert({ template, locale, subject: subject || null, heading: heading || null, intro: intro || null }, { onConflict: "template,locale" });
  if (error) return KO(friendly(error));
  return OK("Textes du courriel enregistrés : ils s'appliquent aux prochains envois.");
}

const REASONS: Record<string, string> = {
  not_configured: "Envoi non configuré : il faut RESEND_API_KEY, EMAIL_FROM et la clé serveur Supabase dans .env.local.",
  off: "Envoi désactivé (EMAIL_MODE=off).",
  hourly_cap: "Limite horaire atteinte (protection contre les envois massifs) : réessayez plus tard.",
};

export async function sendQueuedEmails(): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const result = await processEmailQueue({ limit: 20 });
  if (result.reason) return KO(REASONS[result.reason]!);
  return OK(`${result.sent} envoyé(s), ${result.cancelled} annulé(s) (destinataire non autorisé ou plus nécessaire), ${result.failed} en échec.`);
}

export async function requeueEmail(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = z.uuid().safeParse(formData.get("emailId"));
  if (!id.success) return KO("Courriel introuvable.");
  const { data, error } = await ctx.supabase.rpc("requeue_email", { p_id: id.data });
  if (error) return KO(friendly(error));
  return data === "requeued" ? OK("Remis dans la file d'envoi.") : KO("Ce courriel ne peut pas être renvoyé.");
}
