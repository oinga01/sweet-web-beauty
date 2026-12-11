import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, SelectInput, TextInput, TwoColumns } from "@/components/admin/fields";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { createProduct } from "@/server/actions/admin";
import { listAdminBrands, listAdminCategories } from "@/server/admin/data";
import { listAdminProductTypes } from "@/server/admin/data-product-types";

export const metadata: Metadata = { title: "Nouveau produit" };

export default async function NewProductPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [brands, categories, types] = await Promise.all([listAdminBrands(), listAdminCategories(), listAdminProductTypes()]);

  return (
    <div className="max-w-3xl">
      <AdminPageHeader
        title="Nouveau produit"
        intro="Commencez par le nom et la marque. Le produit est créé en brouillon : il reste invisible tant que vous ne le publiez pas."
      />
      {brands.length === 0 ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
          Aucune marque pour l’instant.{" "}
          <Link href="/admin/marques" className="underline">
            Créez d’abord une marque
          </Link>
          .
        </p>
      ) : (
        <div className="rounded-3xl border border-border bg-white p-6">
          <ActionForm action={createProduct} submitLabel="Créer le produit">
            <input type="hidden" name="locale" value={locale} />
            <TwoColumns>
              <Field label="Nom (français)" htmlFor="new-name-fr">
                <TextInput id="new-name-fr" name="nameFr" required maxLength={200} />
              </Field>
              <Field label="Nom (anglais)" htmlFor="new-name-en">
                <TextInput id="new-name-en" name="nameEn" required maxLength={200} />
              </Field>
              <Field label="Marque" htmlFor="new-brand">
                <SelectInput id="new-brand" name="brandId" required defaultValue="">
                  <option value="" disabled>
                    Choisir…
                  </option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Catégorie principale" htmlFor="new-category">
                <SelectInput id="new-category" name="primaryCategoryId" defaultValue="">
                  <option value="">Aucune pour l’instant</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parentId ? `— ${c.nameFr}` : c.nameFr}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Type de produit" htmlFor="new-type" hint="Décide des sections de la fiche, des caractéristiques et des règles de retour.">
                <SelectInput id="new-type" name="productTypeId" defaultValue="">
                  <option value="">Celui de la catégorie (sinon Soin de la peau)</option>
                  {types
                    .filter((t) => t.isActive)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nameFr}
                      </option>
                    ))}
                </SelectInput>
              </Field>
            </TwoColumns>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
