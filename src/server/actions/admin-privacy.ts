"use server";

import { z } from "zod";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";
import { processEmailQueue } from "@/server/email/queue";

const id = (value: FormDataEntryValue | null) => z.uuid().safeParse(value);

export async function updatePrivacyStatus(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ requestId: z.uuid(), status: z.enum(["in_progress", "completed", "rejected"]), note: z.string().trim().max(2000) })
    .safeParse({ requestId: formData.get("requestId"), status: formData.get("status"), note: formData.get("note") ?? "" });
  if (!parsed.success) return KO("Choisissez le statut (note : 2 000 caractères maximum).");
  const { data, error } = await ctx.supabase.rpc("update_privacy_request", {
    p_request_id: parsed.data.requestId,
    p_status: parsed.data.status,
    p_note: parsed.data.note || null,
  });
  if (error) return KO(/reason is required/.test(error.message) ? "Indiquez le motif du refus (il est envoyé à la personne)." : friendly(error));
  if (data === "not_allowed") return KO("Changement impossible : demande déjà close, ou identité pas encore vérifiée.");
  if (data !== "ok") return KO("Demande introuvable.");
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return OK("Demande mise à jour ; la personne est prévenue par courriel.");
}

export async function correctProfile(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const requestId = id(formData.get("requestId"));
  if (!requestId.success) return KO("Demande introuvable.");
  const { data, error } = await ctx.supabase.rpc("correct_customer_profile", {
    p_request_id: requestId.data,
    p_full_name: String(formData.get("fullName") ?? ""),
    p_phone: String(formData.get("phone") ?? ""),
  });
  if (error) return KO(friendly(error));
  if (data === "no_account") return KO("Pas de compte client : les commandes passées gardent les coordonnées saisies à l'achat.");
  if (data !== "corrected") return KO("Identité pas encore vérifiée.");
  return OK("Coordonnées du compte corrigées (consigné dans le journal).");
}

export async function withdrawConsent(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const requestId = id(formData.get("requestId"));
  if (!requestId.success) return KO("Demande introuvable.");
  const { data, error } = await ctx.supabase.rpc("withdraw_marketing_consent", { p_request_id: requestId.data });
  if (error) return KO(friendly(error));
  return data === "withdrawn" ? OK("Consentement retiré : plus aucun courriel marketing.") : KO("Identité pas encore vérifiée.");
}

/**
 * Deletion: the database anonymises what the law does not require to keep,
 * then the server deletes the login account itself.
 */
export async function anonymizeCustomer(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const requestId = id(formData.get("requestId"));
  if (!requestId.success) return KO("Demande introuvable.");
  if (formData.get("acknowledge") !== "on") return KO("Cochez la case de confirmation : l'opération est irréversible.");
  const { data, error } = await ctx.supabase.rpc("anonymize_customer", {
    p_request_id: requestId.data,
    p_confirm_email: String(formData.get("confirmEmail") ?? ""),
  });
  if (error) return KO(friendly(error));
  const result = data as { status: string; user_id?: string | null };
  if (result.status === "confirmation_mismatch") return KO("L'adresse tapée ne correspond pas à celle de la demande.");
  if (result.status === "blocked_active_orders") return KO("Impossible pour l'instant : une commande, un retour ou un litige est encore en cours pour cette personne.");
  if (result.status !== "anonymized") return KO("Seule une demande de suppression vérifiée et en cours peut être exécutée.");

  let accountNote = "";
  if (result.user_id) {
    const service = getSupabaseServiceClient();
    const { error: deleteError } = service ? await service.auth.admin.deleteUser(result.user_id) : { error: new Error("missing key") };
    accountNote = deleteError
      ? " Le compte de connexion n'a pas pu être supprimé (clé serveur manquante ou erreur) : supprimez-le dans Supabase → Authentication."
      : " Le compte de connexion est supprimé.";
  }
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return OK(`Données anonymisées ; commandes et preuves de consentement conservées comme l'exige la loi.${accountNote}`);
}
