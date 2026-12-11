import { Download } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Section } from "@/components/admin/fields";
import { ProductImport } from "@/components/admin/product-import";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";

export const metadata: Metadata = { title: "Importer des produits" };

const COLUMNS: [string, string][] = [
  ["slug", "Adresse de la fiche (facultatif : générée depuis le nom). Les lignes au même slug forment un seul produit à plusieurs formats."],
  ["nom_fr, nom_en", "Nom du produit en français et en anglais (obligatoires)."],
  ["marque", "Nom ou adresse d’une marque déjà créée dans Marques (obligatoire)."],
  ["categorie", "Adresse d’une catégorie existante, ex. serums (facultatif)."],
  ["description_courte_fr/en, description_fr/en", "Textes de la fiche."],
  ["utilisation_fr/en, precautions_fr/en", "Mode d’emploi et précautions."],
  ["pays_origine", "Code à 2 lettres : CA, FR, KR…"],
  ["ingredients_inci", "Liste INCI séparée par des barres verticales : Aqua|Glycerin|…"],
  ["sku", "Code unique du format : majuscules, chiffres, tirets (obligatoire)."],
  ["format_fr, format_en", "Nom du format, ex. 50 ml (obligatoires)."],
  ["contenance, unite", "Ex. 50 et ml (ml, g, fl_oz, oz, unité)."],
  ["poids_g", "Poids d’expédition en grammes."],
  ["disponibilite", "disponible, précommande, rupture ou arrêté."],
  ["prix_cad, prix_usd", "Prix de vente, ex. 34,00. Vide = pas vendu dans ce pays."],
];

export default async function AdminProductImportPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Importer des produits"
        intro="Ajoutez ou mettez à jour des produits depuis un tableur (Excel, Numbers, Google Sheets) enregistré en CSV. Les nouveaux produits arrivent en brouillon : rien n’apparaît sur la boutique avant votre relecture."
        actions={
          <>
            <a href="/api/admin/export/produits" className={buttonVariants({ variant: "outline", size: "sm" })} download>
              <Download aria-hidden="true" /> Exporter le catalogue (CSV)
            </a>
            <Link href="/admin/produits" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Retour aux produits
            </Link>
          </>
        }
      />

      <Section
        id="import"
        title="Fichier CSV"
        description="Étape 1 : vérification complète, sans rien enregistrer. Étape 2 : import. Un SKU déjà existant met à jour son format ; une cellule vide ne remplace jamais un texte existant."
      >
        <ProductImport />
      </Section>

      <Section id="colonnes" title="Colonnes du fichier" description="Une ligne par format. Séparateur : point-virgule (Excel en français) ou virgule. 2 000 lignes et 900 Ko maximum par fichier.">
        <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
          {COLUMNS.map(([name, help]) => (
            <div key={name}>
              <dt className="font-mono text-xs text-cocoa">{name}</dt>
              <dd className="text-muted-foreground">{help}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-5 text-xs text-muted-foreground">
          Après l’import, complétez chaque fiche : photos, fournisseur, approbation par pays. Astuce : « Exporter le catalogue » produit un fichier
          au même format, à modifier puis réimporter.
        </p>
      </Section>
    </div>
  );
}
