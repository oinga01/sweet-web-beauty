import { ExternalLink, ShieldAlert, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { CheckboxGroup, Field, Section, SelectInput, TextArea, TextInput, TwoColumns } from "@/components/admin/fields";
import { ImageUploader } from "@/components/admin/image-uploader";
import {
  centsToInput,
  CONCERN_LABELS,
  formatDate,
  optionsOf,
  SKIN_TYPE_LABELS,
  StatusBadge,
} from "@/components/admin/labels";
import { ProductAttributeInputs } from "@/components/admin/attribute-fields";
import { ProductThumb } from "@/components/admin/product-thumb";
import { ProductSuppliers } from "@/components/admin/supplier-fields";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { MARKETS, SKIN_CONCERNS, SKIN_TYPES, type Locale } from "@/lib/domain/types";
import {
  addProductImage,
  deleteProduct,
  deleteProductImage,
  deleteVariant,
  recordSpecialReview,
  saveApproval,
  saveProductDetails,
  saveVariant,
  setProductStatus,
} from "@/server/actions/admin";
import { saveProductAttributes } from "@/server/actions/admin-product-types";
import { getAdminProduct, listAdminBrands, listAdminCategories, type AdminVariant } from "@/server/admin/data";
import { listAdminSuppliers, listSupplierLinksForProduct } from "@/server/admin/data-extra";
import { getAdminAttributeValues, listAdminProductTypes } from "@/server/admin/data-product-types";

export const metadata: Metadata = { title: "Modifier un produit" };

const MARKET_NAMES = { CA: "Canada", US: "États-Unis" } as const;

function VariantFields({ v, prefix }: { v?: AdminVariant; prefix: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="SKU" htmlFor={`${prefix}-sku`}>
        <TextInput id={`${prefix}-sku`} name="sku" defaultValue={v?.sku} required maxLength={64} placeholder="SWB-SERUM-30" />
      </Field>
      <Field label="Format (FR)" htmlFor={`${prefix}-name-fr`}>
        <TextInput id={`${prefix}-name-fr`} name="nameFr" defaultValue={v?.nameFr} required maxLength={120} placeholder="30 ml" />
      </Field>
      <Field label="Format (EN)" htmlFor={`${prefix}-name-en`}>
        <TextInput id={`${prefix}-name-en`} name="nameEn" defaultValue={v?.nameEn} required maxLength={120} placeholder="30 ml" />
      </Field>
      <Field label="Disponibilité" htmlFor={`${prefix}-availability`}>
        <SelectInput id={`${prefix}-availability`} name="availability" defaultValue={v?.availability ?? "available"}>
          {optionsOf("availability").map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field label="Prix CAD" htmlFor={`${prefix}-price-ca`} hint="Vide = non vendu au Canada">
        <TextInput id={`${prefix}-price-ca`} name="priceCa" defaultValue={centsToInput(v?.prices.CA)} inputMode="decimal" placeholder="34,00" />
      </Field>
      <Field label="Prix USD" htmlFor={`${prefix}-price-us`} hint="Vide = non vendu aux États-Unis">
        <TextInput id={`${prefix}-price-us`} name="priceUs" defaultValue={centsToInput(v?.prices.US)} inputMode="decimal" placeholder="26,00" />
      </Field>
      <Field label="Contenance" htmlFor={`${prefix}-size`}>
        <div className="flex gap-2">
          <TextInput id={`${prefix}-size`} name="sizeValue" defaultValue={v?.sizeValue ?? ""} inputMode="decimal" placeholder="30" />
          <SelectInput aria-label="Unité" name="sizeUnit" defaultValue={v?.sizeUnit ?? ""} className="w-24">
            <option value="">—</option>
            <option value="ml">ml</option>
            <option value="g">g</option>
            <option value="fl_oz">fl oz</option>
            <option value="oz">oz</option>
            <option value="unit">unité</option>
          </SelectInput>
        </div>
      </Field>
      <Field label="Poids du colis (g)" htmlFor={`${prefix}-weight`} hint="Sert au calcul de la livraison">
        <TextInput id={`${prefix}-weight`} name="weightGrams" type="number" min={0} max={30000} defaultValue={v?.weightGrams ?? 0} />
      </Field>
      <Field label="Code-barres (facultatif)" htmlFor={`${prefix}-barcode`}>
        <TextInput id={`${prefix}-barcode`} name="barcode" defaultValue={v?.barcode ?? ""} inputMode="numeric" maxLength={14} />
      </Field>
    </div>
  );
}

export default async function AdminProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [product, brands, categories, query] = await Promise.all([
    getAdminProduct(id),
    listAdminBrands(),
    listAdminCategories(),
    searchParams,
  ]);
  if (!product) notFound();
  const [supplierLinks, suppliers, productTypes, attributeValues] = await Promise.all([
    listSupplierLinksForProduct(product.id),
    listAdminSuppliers(),
    listAdminProductTypes(),
    getAdminAttributeValues(product.id),
  ]);
  const productType = productTypes.find((t) => t.id === product.productTypeId);

  const f = product.fields;
  const brand = brands.find((b) => b.id === product.brandId);
  const needsSpecialReview =
    product.regulatoryClass === "requires_special_review" ||
    categories.some((c) => c.requiresSpecialReview && (product.categoryIds.includes(c.id) || c.id === product.primaryCategoryId));

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={f.name_fr || "Produit"}
        intro={`Adresse : /produits/${product.slug}${product.publishedAt ? ` · publié le ${formatDate(product.publishedAt)}` : ""}`}
        actions={
          <>
            {product.status === "published" ? (
              <Link
                href={{ pathname: "/products/[slug]", params: { slug: product.slug } }}
                target="_blank"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <ExternalLink aria-hidden="true" /> Voir sur la boutique
              </Link>
            ) : null}
            {(["published", "draft", "archived"] as const)
              .filter((s) => s !== product.status)
              .map((s) => (
                <ActionForm
                  key={s}
                  action={setProductStatus}
                  submitLabel={s === "published" ? "Publier" : s === "draft" ? "Repasser en brouillon" : "Archiver"}
                  variant={s === "published" ? "default" : "outline"}
                  size="sm"
                  inlineSubmit
                >
                  <input type="hidden" name="productId" value={product.id} />
                  <input type="hidden" name="status" value={s} />
                </ActionForm>
              ))}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="publication" value={product.status} />
        {brand ? <StatusBadge kind="brand" value={brand.authorization} /> : null}
        {product.isDemo ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-950">
            Produit de démonstration : ne pourra jamais être vendu
          </span>
        ) : null}
        {query.cree === "1" ? (
          <span role="status" className="text-sm text-emerald-800">
            Produit créé en brouillon. Complétez la fiche, les formats et les prix.
          </span>
        ) : null}
      </div>

      <Section id="infos" title="Informations" description="Textes affichés sur la fiche produit, en français et en anglais. Aucune promesse médicale.">
        <ActionForm action={saveProductDetails} submitLabel="Enregistrer la fiche">
          <input type="hidden" name="productId" value={product.id} />
          <TwoColumns>
            <Field label="Nom (FR)" htmlFor="p-name-fr">
              <TextInput id="p-name-fr" name="nameFr" defaultValue={f.name_fr} required maxLength={200} />
            </Field>
            <Field label="Nom (EN)" htmlFor="p-name-en">
              <TextInput id="p-name-en" name="nameEn" defaultValue={f.name_en} required maxLength={200} />
            </Field>
            <Field label="Adresse de la page (slug)" htmlFor="p-slug" hint="Minuscules, chiffres et tirets. La changer casse les anciens liens.">
              <TextInput id="p-slug" name="slug" defaultValue={product.slug} required maxLength={160} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
            </Field>
            <Field label="Marque" htmlFor="p-brand">
              <SelectInput id="p-brand" name="brandId" defaultValue={product.brandId}>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Catégorie principale" htmlFor="p-category">
              <SelectInput id="p-category" name="primaryCategoryId" defaultValue={product.primaryCategoryId ?? ""}>
                <option value="">Aucune</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentId ? `— ${c.nameFr}` : c.nameFr}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Pays d’origine (code à 2 lettres)" htmlFor="p-country" hint="Ex. CA, FR, KR">
              <TextInput id="p-country" name="countryOfOrigin" defaultValue={f.country_of_origin} maxLength={2} className="uppercase" />
            </Field>
            <Field label="Description courte (FR)" htmlFor="p-short-fr">
              <TextArea id="p-short-fr" name="shortFr" defaultValue={f.short_description_fr} maxLength={400} rows={2} />
            </Field>
            <Field label="Description courte (EN)" htmlFor="p-short-en">
              <TextArea id="p-short-en" name="shortEn" defaultValue={f.short_description_en} maxLength={400} rows={2} />
            </Field>
            <Field label="Description (FR)" htmlFor="p-desc-fr">
              <TextArea id="p-desc-fr" name="descriptionFr" defaultValue={f.description_fr} maxLength={5000} rows={5} />
            </Field>
            <Field label="Description (EN)" htmlFor="p-desc-en">
              <TextArea id="p-desc-en" name="descriptionEn" defaultValue={f.description_en} maxLength={5000} rows={5} />
            </Field>
            <Field label="Utilisation (FR)" htmlFor="p-use-fr">
              <TextArea id="p-use-fr" name="howToUseFr" defaultValue={f.how_to_use_fr} maxLength={2000} rows={3} />
            </Field>
            <Field label="Utilisation (EN)" htmlFor="p-use-en">
              <TextArea id="p-use-en" name="howToUseEn" defaultValue={f.how_to_use_en} maxLength={2000} rows={3} />
            </Field>
            <Field label="Précautions (FR)" htmlFor="p-warn-fr">
              <TextArea id="p-warn-fr" name="warningsFr" defaultValue={f.warnings_fr} maxLength={2000} rows={3} />
            </Field>
            <Field label="Précautions (EN)" htmlFor="p-warn-en">
              <TextArea id="p-warn-en" name="warningsEn" defaultValue={f.warnings_en} maxLength={2000} rows={3} />
            </Field>
            <Field label="Informations réglementaires (FR)" htmlFor="p-reg-fr">
              <TextArea id="p-reg-fr" name="regulatoryFr" defaultValue={f.regulatory_info_fr} maxLength={2000} rows={2} />
            </Field>
            <Field label="Informations réglementaires (EN)" htmlFor="p-reg-en">
              <TextArea id="p-reg-en" name="regulatoryEn" defaultValue={f.regulatory_info_en} maxLength={2000} rows={2} />
            </Field>
            <Field label="Conditions de retour propres au produit (FR)" htmlFor="p-ret-fr" hint="Vide = politique générale">
              <TextArea id="p-ret-fr" name="returnNoteFr" defaultValue={f.return_policy_note_fr} maxLength={1000} rows={2} />
            </Field>
            <Field label="Conditions de retour propres au produit (EN)" htmlFor="p-ret-en">
              <TextArea id="p-ret-en" name="returnNoteEn" defaultValue={f.return_policy_note_en} maxLength={1000} rows={2} />
            </Field>
          </TwoColumns>
          <Field label="Ingrédients (INCI)" htmlFor="p-inci" hint="Un ingrédient par ligne, dans l’ordre de l’étiquette.">
            <TextArea id="p-inci" name="ingredients" defaultValue={product.ingredients.join("\n")} rows={6} />
          </Field>
          <CheckboxGroup
            legend="Autres catégories"
            name="categoryIds"
            selected={product.categoryIds}
            options={categories.map((c) => ({ value: c.id, label: c.parentId ? c.nameFr : `${c.nameFr} (univers)` }))}
          />
          <CheckboxGroup
            legend="Types de peau (seulement si justifié)"
            name="skinTypes"
            selected={product.skinTypes}
            options={SKIN_TYPES.map((s) => ({ value: s, label: SKIN_TYPE_LABELS[s] ?? s }))}
          />
          <CheckboxGroup
            legend="Besoins"
            name="concerns"
            selected={product.concerns}
            options={SKIN_CONCERNS.map((c) => ({ value: c, label: CONCERN_LABELS[c] ?? c }))}
          />
          <Field
            label="Catégorie réglementaire"
            htmlFor="p-reg-class"
            hint="Écrans solaires, anti-acné, etc. : choisissez « revue spéciale » (médicament ou produit de santé naturel possible)."
          >
            <SelectInput id="p-reg-class" name="regulatoryClass" defaultValue={product.regulatoryClass}>
              <option value="cosmetic">Cosmétique</option>
              <option value="requires_special_review">À revue réglementaire spéciale</option>
            </SelectInput>
          </Field>
        </ActionForm>
      </Section>

      <Section
        id="type"
        title="Type et caractéristiques"
        description="Le type décide des sections affichées sur la fiche (profil de peau, ingrédients…), des caractéristiques, des filtres de la boutique et des règles de retour."
      >
        <ActionForm action={saveProductAttributes} submitLabel="Enregistrer le type et les caractéristiques">
          <input type="hidden" name="productId" value={product.id} />
          <div className="space-y-5">
            <Field
              label="Type de produit"
              htmlFor="p-type"
              hint="Changer de type efface les caractéristiques de l’ancien type ; enregistrez, puis complétez celles du nouveau."
            >
              <SelectInput id="p-type" name="typeId" defaultValue={product.productTypeId} className="max-w-md">
                {productTypes
                  .filter((t) => t.isActive || t.id === product.productTypeId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nameFr}
                    </option>
                  ))}
              </SelectInput>
            </Field>
            <ProductAttributeInputs attributes={productType?.attributes ?? []} values={attributeValues} />
          </div>
        </ActionForm>
      </Section>

      <Section id="formats" title="Formats et prix" description="Chaque format a son SKU, son poids et ses prix CAD et USD, saisis indépendamment (aucune conversion automatique).">
        <div className="space-y-6">
          {product.variants.map((v) => (
            <div key={v.id} className="rounded-2xl border border-border p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="font-medium text-cocoa">
                  {v.nameFr} <span className="text-xs text-muted-foreground">· {v.sku}</span>
                </p>
                <StatusBadge kind="availability" value={v.availability} />
              </div>
              <ActionForm action={saveVariant} submitLabel="Enregistrer ce format">
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="variantId" value={v.id} />
                <VariantFields v={v} prefix={`v-${v.id}`} />
              </ActionForm>
              <ActionForm
                action={deleteVariant}
                submitLabel="Supprimer ce format"
                variant="ghost"
                size="sm"
                className="mt-2"
                confirmMessage={`Supprimer définitivement le format ${v.nameFr} (${v.sku}) ?`}
              >
                <input type="hidden" name="variantId" value={v.id} />
              </ActionForm>
            </div>
          ))}
          <div className="rounded-2xl border border-dashed border-rose/50 bg-blush/20 p-4">
            <p className="mb-3 font-medium text-cocoa">Ajouter un format</p>
            <ActionForm action={saveVariant} submitLabel="Ajouter ce format" resetOnSuccess>
              <input type="hidden" name="productId" value={product.id} />
              <VariantFields prefix="v-new" />
            </ActionForm>
          </div>
        </div>
      </Section>

      <Section id="photos" title="Photos" description="La première photo est utilisée dans la boutique et les listes.">
        {product.images.length ? (
          <ul className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {product.images.map((image) => (
              <li key={image.id} className="space-y-2">
                <ProductThumb url={image.url} alt={image.altFr} uid={`img-${image.id}`} className="aspect-square size-auto w-full rounded-xl" />
                <ActionForm
                  action={deleteProductImage}
                  submitLabel="Retirer"
                  variant="ghost"
                  size="sm"
                  confirmMessage="Retirer cette photo du produit ?"
                >
                  <input type="hidden" name="imageId" value={image.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-5 text-sm text-muted-foreground">Aucune photo pour l’instant.</p>
        )}
        <ImageUploader productId={product.id} defaultAlt={{ fr: f.name_fr ?? "", en: f.name_en ?? "" }} onUploaded={addProductImage} />
      </Section>

      <Section
        id="fournisseurs"
        title="Fournisseurs (dropshipping)"
        description="Qui expédie chaque format, à quel coût. Sans fournisseur actif livrant le pays de la cliente, le format ne peut pas être vendu."
      >
        <ProductSuppliers variants={product.variants} links={supplierLinks} suppliers={suppliers} />
      </Section>

      <Section
        id="conformite"
        title="Conformité par pays"
        description="Validation interne de Sweet Web Beauty (jamais une certification officielle). Seul « Approuvé » rend le produit achetable dans ce pays, s’il est aussi publié, d’une marque autorisée, avec un prix, disponible et un fournisseur actif."
      >
        {needsSpecialReview ? (
          <div className="mb-5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
            <p className="flex items-center gap-2 font-medium">
              <ShieldAlert className="size-4" aria-hidden="true" /> Revue réglementaire spéciale requise
            </p>
            {product.specialReviewCompletedAt ? (
              <p className="mt-1">Revue consignée le {formatDate(product.specialReviewCompletedAt)}.</p>
            ) : (
              <ActionForm action={recordSpecialReview} submitLabel="Consigner la revue" className="mt-3">
                <input type="hidden" name="productId" value={product.id} />
                <Field label="Résumé de la revue" htmlFor="special-review" hint="Documents vérifiés, numéro DIN ou NPN au Canada, monographie OTC aux États-Unis…">
                  <TextArea id="special-review" name="note" rows={3} minLength={20} maxLength={4000} required />
                </Field>
              </ActionForm>
            )}
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          {MARKETS.map((market) => (
            <div key={market} className="rounded-2xl border border-border p-4">
              <p className="mb-3 flex items-center justify-between gap-2 font-medium text-cocoa">
                {MARKET_NAMES[market]}
                <StatusBadge kind="compliance" value={product.approvals[market]?.status ?? "not_verified"} />
              </p>
              <ActionForm action={saveApproval} submitLabel="Enregistrer" inlineSubmit>
                <input type="hidden" name="productId" value={product.id} />
                <input type="hidden" name="market" value={market} />
                <label htmlFor={`approval-${market}`} className="sr-only">
                  Statut {MARKET_NAMES[market]}
                </label>
                <SelectInput
                  id={`approval-${market}`}
                  name="status"
                  defaultValue={product.approvals[market]?.status ?? "not_verified"}
                  className="w-56"
                >
                  {optionsOf("compliance").map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </SelectInput>
              </ActionForm>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Checklist complète : COMPLIANCE_CHECKLIST.md.
        </p>
      </Section>

      <Section id="danger" title="Supprimer le produit" description="Préférez « Archiver » : le produit disparaît de la boutique mais son historique est conservé. La suppression est définitive.">
        <ActionForm action={deleteProduct} submitLabel="Supprimer définitivement" variant="outline" inlineSubmit>
          <input type="hidden" name="productId" value={product.id} />
          <input type="hidden" name="locale" value={locale} />
          <Field label={`Pour confirmer, tapez « ${product.slug} »`} htmlFor="confirm-delete" className="min-w-64 flex-1">
            <TextInput id="confirm-delete" name="confirm" autoComplete="off" required />
          </Field>
          <Trash2 className="mb-3 size-4 text-destructive" aria-hidden="true" />
        </ActionForm>
      </Section>
    </div>
  );
}
