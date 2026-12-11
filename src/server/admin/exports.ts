import "server-only";
import { toCsv } from "@/lib/admin/csv";
import { PRODUCT_CSV_COLUMNS } from "@/lib/admin/product-import";
import { requireAdmin } from "@/server/auth";
import { listAdminCustomers, listNewsletterSubscribers } from "./data-extra";

// CSV exports for the admin (UTF-8 with BOM for Excel; formulas neutralised by toCsv).

const AVAILABILITY_FR: Record<string, string> = {
  available: "disponible",
  preorder: "précommande",
  out_of_stock: "rupture",
  discontinued: "arrêté",
};

const money = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(2).replace(".", ","));

/** Whole catalogue in the import format: edit in a spreadsheet, then re-import. */
export async function exportProductsCsv(): Promise<string> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("products")
    .select(
      `slug, name_fr, name_en, country_of_origin, short_description_fr, short_description_en, description_fr, description_en,
       how_to_use_fr, how_to_use_en, warnings_fr, warnings_en,
       brands ( slug ),
       product_types ( key ),
       categories!products_primary_category_id_fkey ( slug ),
       product_ingredients ( position, inci_name ),
       product_variants!product_variants_product_id_fkey ( sku, name_fr, name_en, size_value, size_unit, weight_grams, availability, position,
         product_prices ( market, amount_cents ) )`,
    )
    .order("name_fr");
  if (error) throw new Error(`Admin: unable to export products (${error.message})`);

  const rows: string[][] = [[...PRODUCT_CSV_COLUMNS]];
  for (const p of data ?? []) {
    const brand = p.brands as unknown as { slug: string } | null;
    const category = p.categories as unknown as { slug: string } | null;
    const productType = p.product_types as unknown as { key: string } | null;
    const ingredients = ((p.product_ingredients ?? []) as { position: number; inci_name: string }[])
      .sort((a, b) => a.position - b.position)
      .map((i) => i.inci_name)
      .join("|");
    const variants = ((p.product_variants ?? []) as {
      sku: string;
      name_fr: string;
      name_en: string;
      size_value: number | null;
      size_unit: string | null;
      weight_grams: number;
      availability: string;
      position: number;
      product_prices: { market: string; amount_cents: number }[];
    }[]).sort((a, b) => a.position - b.position);
    for (const v of variants) {
      const price = (market: string) => v.product_prices.find((x) => x.market === market)?.amount_cents;
      const values: Record<(typeof PRODUCT_CSV_COLUMNS)[number], string> = {
        slug: p.slug,
        nom_fr: p.name_fr,
        nom_en: p.name_en,
        marque: brand?.slug ?? "",
        categorie: category?.slug ?? "",
        description_courte_fr: p.short_description_fr ?? "",
        description_courte_en: p.short_description_en ?? "",
        description_fr: p.description_fr ?? "",
        description_en: p.description_en ?? "",
        utilisation_fr: p.how_to_use_fr ?? "",
        utilisation_en: p.how_to_use_en ?? "",
        precautions_fr: p.warnings_fr ?? "",
        precautions_en: p.warnings_en ?? "",
        pays_origine: p.country_of_origin ?? "",
        ingredients_inci: ingredients,
        sku: v.sku,
        format_fr: v.name_fr,
        format_en: v.name_en,
        contenance: v.size_value === null ? "" : String(v.size_value).replace(".", ","),
        unite: v.size_unit === "unit" ? "unité" : (v.size_unit ?? ""),
        poids_g: String(v.weight_grams),
        disponibilite: AVAILABILITY_FR[v.availability] ?? v.availability,
        prix_cad: money(price("CA")),
        prix_usd: money(price("US")),
        type_produit: productType?.key ?? "",
      };
      rows.push(PRODUCT_CSV_COLUMNS.map((column) => values[column]));
    }
  }
  return toCsv(rows);
}

export async function exportNewsletterCsv(): Promise<string> {
  await requireAdmin(); // 403 for anyone else, before any read
  const subscribers = await listNewsletterSubscribers();
  const status: Record<string, string> = { pending: "à confirmer", subscribed: "inscrite", unsubscribed: "désinscrite" };
  return toCsv([
    ["courriel", "langue", "statut", "demande_le", "confirmee_le", "desinscrite_le"],
    ...subscribers.map((s) => [s.email, s.locale, status[s.status] ?? s.status, s.createdAt, s.subscribedAt ?? "", s.unsubscribedAt ?? ""]),
  ]);
}

export async function exportCustomersCsv(): Promise<string> {
  await requireAdmin(); // 403 for anyone else, before any read
  const customers = await listAdminCustomers();
  return toCsv([
    ["courriel", "nom", "type", "commandes", "commandes_payees", "total_cad", "total_usd", "derniere_commande", "compte_cree_le"],
    ...customers.map((c) => [
      c.email,
      c.name ?? "",
      c.registered ? "compte" : "sans compte",
      String(c.orders),
      String(c.paidOrders),
      money(c.spentByCurrency.CAD ?? 0),
      money(c.spentByCurrency.USD ?? 0),
      c.lastOrderAt ?? "",
      c.createdAt ?? "",
    ]),
  ]);
}
