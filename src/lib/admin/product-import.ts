import { z } from "zod";
import { parseCsv } from "./csv";
import { parsePriceToCents, slugify } from "./forms";

// Product CSV import: one line per format (variant). Lines sharing the same
// "slug" (or the same French name) belong to the same product.

export const PRODUCT_CSV_COLUMNS = [
  "slug",
  "nom_fr",
  "nom_en",
  "marque",
  "categorie",
  "description_courte_fr",
  "description_courte_en",
  "description_fr",
  "description_en",
  "utilisation_fr",
  "utilisation_en",
  "precautions_fr",
  "precautions_en",
  "pays_origine",
  "ingredients_inci",
  "sku",
  "format_fr",
  "format_en",
  "contenance",
  "unite",
  "poids_g",
  "disponibilite",
  "prix_cad",
  "prix_usd",
  // Optional, last so older files still import: type key (skincare, haircare…) or French name.
  "type_produit",
] as const;

export type ProductCsvColumn = (typeof PRODUCT_CSV_COLUMNS)[number];
const REQUIRED: ProductCsvColumn[] = ["nom_fr", "nom_en", "marque", "sku", "format_fr", "format_en"];

const AVAILABILITY: Record<string, "available" | "preorder" | "out_of_stock" | "discontinued"> = {
  disponible: "available",
  available: "available",
  precommande: "preorder",
  "précommande": "preorder",
  preorder: "preorder",
  rupture: "out_of_stock",
  out_of_stock: "out_of_stock",
  arrete: "discontinued",
  "arrêté": "discontinued",
  discontinued: "discontinued",
};
const UNITS: Record<string, "ml" | "g" | "fl_oz" | "oz" | "unit"> = {
  ml: "ml",
  g: "g",
  fl_oz: "fl_oz",
  "fl oz": "fl_oz",
  oz: "oz",
  unite: "unit",
  "unité": "unit",
  unit: "unit",
};

export interface ImportVariant {
  line: number;
  sku: string;
  nameFr: string;
  nameEn: string;
  sizeValue: number | null;
  sizeUnit: "ml" | "g" | "fl_oz" | "oz" | "unit" | null;
  weightGrams: number;
  availability: "available" | "preorder" | "out_of_stock" | "discontinued";
  priceCa: number | null;
  priceUs: number | null;
}

export interface ImportProduct {
  line: number;
  slug: string;
  nameFr: string;
  nameEn: string;
  brandKey: string;
  categoryKey: string | null;
  /** Product type key or French name; null = the category's type, else skincare. */
  typeKey: string | null;
  fields: {
    shortFr: string | null;
    shortEn: string | null;
    descriptionFr: string | null;
    descriptionEn: string | null;
    howToUseFr: string | null;
    howToUseEn: string | null;
    warningsFr: string | null;
    warningsEn: string | null;
    countryOfOrigin: string | null;
  };
  ingredients: string[];
  variants: ImportVariant[];
}

export interface ImportPlan {
  products: ImportProduct[];
  errors: { line: number; message: string }[];
}

const MAX_LINES = 2000;
const opt = (value: string | undefined) => (value && value.trim() !== "" ? value.trim() : null);

export function planProductImport(csv: string): ImportPlan {
  const rows = parseCsv(csv);
  const errors: ImportPlan["errors"] = [];
  if (rows.length < 2) return { products: [], errors: [{ line: 1, message: "Le fichier est vide ou ne contient que l’en-tête." }] };
  if (rows.length - 1 > MAX_LINES) return { products: [], errors: [{ line: 1, message: `Trop de lignes (maximum ${MAX_LINES}).` }] };

  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const missing = REQUIRED.filter((column) => !header.includes(column));
  if (missing.length) {
    return { products: [], errors: [{ line: 1, message: `Colonnes obligatoires manquantes : ${missing.join(", ")}.` }] };
  }
  const index = new Map(header.map((name, i) => [name, i]));
  const products = new Map<string, ImportProduct>();
  const skus = new Set<string>();

  rows.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const get = (column: ProductCsvColumn) => {
      const position = index.get(column);
      const value = position === undefined ? "" : (cells[position] ?? "").trim();
      // Undo the formula guard added by our own export ("'-texte" → "-texte").
      return /^'[=+@-]/.test(value) ? value.slice(1) : value;
    };
    const problems: string[] = [];
    for (const column of REQUIRED) if (!get(column)) problems.push(`« ${column} » est vide`);

    const sku = get("sku").toUpperCase();
    if (sku && !/^[A-Z0-9][A-Z0-9-]{1,63}$/.test(sku)) problems.push("SKU invalide (majuscules, chiffres, tirets)");
    if (skus.has(sku)) problems.push(`SKU ${sku} en double dans le fichier`);

    const slug = get("slug") ? get("slug").toLowerCase() : slugify(get("nom_fr"));
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) problems.push("adresse (slug) invalide");

    const priceCa = parsePriceToCents(get("prix_cad"));
    const priceUs = parsePriceToCents(get("prix_usd"));
    if (Number.isNaN(priceCa) || priceCa === 0) problems.push("prix CAD invalide (ex. 34,00 ; vide si non vendu au Canada)");
    if (Number.isNaN(priceUs) || priceUs === 0) problems.push("prix USD invalide (ex. 26,00 ; vide si non vendu aux États-Unis)");

    const availabilityRaw = get("disponibilite").toLowerCase() || "disponible";
    const availability = AVAILABILITY[availabilityRaw];
    if (!availability) problems.push("disponibilité inconnue (disponible, précommande, rupture, arrêté)");

    const unitRaw = get("unite").toLowerCase();
    const sizeUnit = unitRaw ? UNITS[unitRaw] : null;
    if (unitRaw && !sizeUnit) problems.push("unité inconnue (ml, g, fl_oz, oz, unité)");
    const sizeText = get("contenance").replace(",", ".");
    const sizeValue = sizeText ? Number(sizeText) : null;
    if (sizeText && (!Number.isFinite(sizeValue) || (sizeValue ?? 0) <= 0)) problems.push("contenance invalide");

    const weight = z.coerce.number().int().min(0).max(30000).safeParse(get("poids_g") || "0");
    if (!weight.success) problems.push("poids invalide (grammes entiers, 0 à 30 000)");

    const country = get("pays_origine").toUpperCase();
    if (country && !/^[A-Z]{2}$/.test(country)) problems.push("pays d’origine : code à 2 lettres (CA, FR…)");

    if (problems.length) {
      errors.push({ line, message: problems.join(" ; ") });
      return;
    }
    skus.add(sku);

    let product = products.get(slug);
    if (!product) {
      product = {
        line,
        slug,
        nameFr: get("nom_fr"),
        nameEn: get("nom_en"),
        brandKey: get("marque"),
        categoryKey: opt(get("categorie")),
        typeKey: opt(get("type_produit")),
        fields: {
          shortFr: opt(get("description_courte_fr")),
          shortEn: opt(get("description_courte_en")),
          descriptionFr: opt(get("description_fr")),
          descriptionEn: opt(get("description_en")),
          howToUseFr: opt(get("utilisation_fr")),
          howToUseEn: opt(get("utilisation_en")),
          warningsFr: opt(get("precautions_fr")),
          warningsEn: opt(get("precautions_en")),
          countryOfOrigin: country || null,
        },
        ingredients: get("ingredients_inci")
          .split("|")
          .map((item) => item.trim())
          .filter(Boolean),
        variants: [],
      };
      products.set(slug, product);
    }
    product.variants.push({
      line,
      sku,
      nameFr: get("format_fr"),
      nameEn: get("format_en"),
      sizeValue: sizeUnit && sizeValue ? sizeValue : null,
      sizeUnit: sizeUnit && sizeValue ? sizeUnit : null,
      weightGrams: weight.success ? weight.data : 0,
      availability: availability!,
      priceCa,
      priceUs,
    });
  });

  return { products: [...products.values()], errors };
}
