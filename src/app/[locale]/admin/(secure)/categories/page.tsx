import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea, TextInput, TwoColumns } from "@/components/admin/fields";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { deleteCategory, saveCategory } from "@/server/actions/admin-catalog";
import { listAdminCategoriesFull, type AdminCategoryFull } from "@/server/admin/data-extra";
import { listAdminProductTypes, type AdminProductType } from "@/server/admin/data-product-types";

export const metadata: Metadata = { title: "Catégories" };

function CategoryFields({
  category,
  prefix,
  parents,
  types,
}: {
  category?: AdminCategoryFull;
  prefix: string;
  parents: AdminCategoryFull[];
  types: AdminProductType[];
}) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <>
      {category ? <input type="hidden" name="categoryId" value={category.id} /> : null}
      <TwoColumns>
        <Field label="Nom (FR)" htmlFor={id("fr")}>
          <TextInput id={id("fr")} name="nameFr" defaultValue={category?.nameFr} required maxLength={120} />
        </Field>
        <Field label="Nom (EN)" htmlFor={id("en")}>
          <TextInput id={id("en")} name="nameEn" defaultValue={category?.nameEn} required maxLength={120} />
        </Field>
        <Field label="Adresse (slug)" htmlFor={id("slug")} hint="Vide = générée à partir du nom français. Changer l’adresse casse les anciens liens.">
          <TextInput id={id("slug")} name="slug" defaultValue={category?.slug} maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </Field>
        <Field label="Catégorie parente" htmlFor={id("parent")} hint="Deux niveaux maximum.">
          <SelectInput id={id("parent")} name="parentId" defaultValue={category?.parentId ?? ""}>
            <option value="">— Aucune (catégorie principale) —</option>
            {parents
              .filter((p) => p.id !== category?.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameFr}
                </option>
              ))}
          </SelectInput>
        </Field>
        <Field label="Description (FR)" htmlFor={id("desc-fr")}>
          <TextArea id={id("desc-fr")} name="descriptionFr" defaultValue={category?.descriptionFr} rows={2} maxLength={2000} />
        </Field>
        <Field label="Description (EN)" htmlFor={id("desc-en")}>
          <TextArea id={id("desc-en")} name="descriptionEn" defaultValue={category?.descriptionEn} rows={2} maxLength={2000} />
        </Field>
        <Field label="Type des nouveaux produits" htmlFor={id("type")} hint="Proposé par défaut aux produits créés dans cette catégorie.">
          <SelectInput id={id("type")} name="defaultTypeId" defaultValue={category?.defaultTypeId ?? ""}>
            <option value="">— Soin de la peau (par défaut) —</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nameFr}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field label="Ordre d’affichage" htmlFor={id("position")} hint="Plus petit = affiché en premier.">
          <TextInput id={id("position")} name="position" type="number" min={0} max={10000} defaultValue={category?.position ?? 0} />
        </Field>
        <div className="space-y-2 self-end pb-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="isActive" defaultChecked={category?.isActive ?? true} className="size-4 accent-rose-deep" />
            Visible sur la boutique
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="requiresSpecialReview" defaultChecked={category?.requiresSpecialReview ?? false} className="size-4 accent-rose-deep" />
            Revue réglementaire spéciale (ex. écrans solaires, produits avec allégations)
          </label>
        </div>
      </TwoColumns>
    </>
  );
}

export default async function AdminCategoriesPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [categories, types] = await Promise.all([listAdminCategoriesFull(), listAdminProductTypes()]);
  const parents = categories.filter((c) => c.parentId === null);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Catégories"
        intro="Organisation du catalogue et du menu de la boutique. Les catégories principales visibles apparaissent dans le menu."
      />
      <Section id="nouvelle-categorie" title="Ajouter une catégorie">
        <ActionForm action={saveCategory} submitLabel="Ajouter la catégorie" resetOnSuccess>
          <CategoryFields prefix="new" parents={parents} types={types} />
        </ActionForm>
      </Section>
      {categories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucune catégorie.</p>
      ) : (
        <ul className="space-y-3">
          {categories.map((category) => (
            <li key={category.id} className={cn(category.parentId && "ml-6 sm:ml-10")}>
              <details className="rounded-3xl border border-border bg-white">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <span className="font-medium text-cocoa">
                    {category.parentId ? <span className="text-muted-foreground">↳ </span> : null}
                    {category.nameFr}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">/{category.slug}</span>
                  </span>
                  <span className="flex items-center gap-3 text-xs text-muted-foreground">
                    {category.requiresSpecialReview ? <span className="text-amber-800">revue spéciale</span> : null}
                    {!category.isActive ? <span>masquée</span> : null}
                    <span>{category.productCount} produit(s)</span>
                  </span>
                </summary>
                <div className="space-y-2 border-t border-border px-5 py-5">
                  <ActionForm action={saveCategory} submitLabel="Enregistrer">
                    <CategoryFields category={category} prefix={`c-${category.id}`} parents={parents} types={types} />
                  </ActionForm>
                  <ActionForm
                    action={deleteCategory}
                    submitLabel="Supprimer la catégorie"
                    variant="ghost"
                    size="sm"
                    confirmMessage={`Supprimer la catégorie « ${category.nameFr} » ?`}
                  >
                    <input type="hidden" name="categoryId" value={category.id} />
                  </ActionForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
