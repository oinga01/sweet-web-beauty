import "server-only";
import { refresh } from "next/cache";
import { AdminAccessError, requireAdmin } from "@/server/auth";

// Shared plumbing for admin server actions: access check, French messages,
// screen refresh after a successful change.

export type AdminActionResult = { ok: boolean; message: string };
export type DbError = { message?: string; code?: string; details?: string } | null;

export function OK(message: string): AdminActionResult {
  refresh();
  return { ok: true, message };
}

export function KO(message: string): AdminActionResult {
  return { ok: false, message };
}

export const DENIED: AdminActionResult = KO("Session administrateur expirée : reconnectez-vous avec votre code à 6 chiffres.");

/** The admin's Supabase client (RLS: role + MFA), or null when access is not granted. */
export async function adminContext() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AdminAccessError) return null;
    throw error;
  }
}

/** Turns database errors into actionable French messages. */
export function friendly(error: DbError): string {
  const text = `${error?.message ?? ""} ${error?.details ?? ""}`;
  const rules: [RegExp, string][] = [
    [/demo products can never be approved/, "Un produit de démonstration ne peut jamais être approuvé à la vente."],
    [/special regulatory review/, "Consignez d'abord la revue réglementaire spéciale (section Conformité)."],
    [/invalid \w+ status transition/, "Ce changement de statut n'est pas autorisé depuis le statut actuel."],
    [/paid order|requires a paid order/, "La commande doit d'abord être payée."],
    [/exceed ordered quantity/, "Cette expédition dépasserait la quantité commandée."],
    [/products_slug_key/, "Cette adresse de page (slug) est déjà utilisée par un autre produit."],
    [/brands_slug_key/, "Cette adresse (slug) est déjà utilisée par une autre marque."],
    [/categories_slug_key/, "Cette adresse (slug) est déjà utilisée par une autre catégorie."],
    [/categories_not_own_parent/, "Une catégorie ne peut pas être sa propre catégorie parente."],
    [/product_variants_sku_key/, "Ce SKU existe déjà."],
    [/promotions_code_key/, "Ce code promo existe déjà."],
    [/promotions_dates/, "La date de fin doit être après la date de début."],
    [/promotions_fixed_amount_market/, "Une remise en dollars s'applique à un seul pays : CAD pour le Canada, USD pour les États-Unis."],
    [/promotions_kind_values/, "Valeur de remise manquante ou incohérente avec le type choisi."],
    [/supplier_products_one_preferred_idx/, "Ce format a déjà un fournisseur principal : décochez-le d'abord."],
    [/supplier_products_supplier_id_variant_id_key/, "Ce fournisseur est déjà associé à ce format."],
    [/shipping_rates_weight_range/, "Le poids maximum doit être supérieur au poids minimum."],
    [/shipping_rates_days_/, "Délais : renseignez le minimum et le maximum (maximum ≥ minimum), ou aucun des deux."],
    [/tax_settings_unique_idx/, "Cette taxe existe déjà pour cette région et cette date."],
  ];
  for (const [pattern, message] of rules) if (pattern.test(text)) return message;
  if (error?.code === "23503") return "Impossible : cet élément est utilisé ailleurs (produit, coffret, commande…). Désactivez-le plutôt.";
  if (error?.code === "23514") return "Une règle de cohérence de la base a refusé cette valeur. Vérifiez le formulaire.";
  if (error?.code === "42501") return "Action refusée : session administrateur avec double authentification requise.";
  return "L'enregistrement a échoué. Réessayez ; si le problème persiste, notez l'heure et prévenez le support technique.";
}

export function localeOf(formData: FormData): "fr" | "en" {
  return formData.get("locale") === "en" ? "en" : "fr";
}
