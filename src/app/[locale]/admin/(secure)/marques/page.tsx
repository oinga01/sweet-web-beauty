import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea, TextInput, TwoColumns } from "@/components/admin/fields";
import { optionsOf, StatusBadge } from "@/components/admin/labels";
import type { Locale } from "@/lib/domain/types";
import { saveBrand } from "@/server/actions/admin";
import { listAdminBrands, type AdminBrand } from "@/server/admin/data";

export const metadata: Metadata = { title: "Marques" };

function BrandFields({ brand, prefix }: { brand?: AdminBrand; prefix: string }) {
  return (
    <>
      {brand ? <input type="hidden" name="brandId" value={brand.id} /> : null}
      <TwoColumns>
        <Field label="Nom" htmlFor={`${prefix}-name`}>
          <TextInput id={`${prefix}-name`} name="name" defaultValue={brand?.name} required maxLength={120} />
        </Field>
        <Field label="Adresse (slug)" htmlFor={`${prefix}-slug`} hint="Vide = générée à partir du nom">
          <TextInput id={`${prefix}-slug`} name="slug" defaultValue={brand?.slug} maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        </Field>
        <Field
          label="Autorisation de revente"
          htmlFor={`${prefix}-auth`}
          hint="Seules « Marque privée » et « Revente autorisée » permettent la vente."
        >
          <SelectInput id={`${prefix}-auth`} name="authorization" defaultValue={brand?.authorization ?? "unverified"}>
            {optionsOf("brand").map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectInput>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="isActive" defaultChecked={brand?.isActive ?? true} className="size-4 accent-rose-deep" />
          Marque visible sur la boutique
        </label>
        <Field label="Description (FR)" htmlFor={`${prefix}-desc-fr`}>
          <TextArea id={`${prefix}-desc-fr`} name="descriptionFr" defaultValue={brand?.descriptionFr} rows={2} maxLength={2000} />
        </Field>
        <Field label="Description (EN)" htmlFor={`${prefix}-desc-en`}>
          <TextArea id={`${prefix}-desc-en`} name="descriptionEn" defaultValue={brand?.descriptionEn} rows={2} maxLength={2000} />
        </Field>
      </TwoColumns>
    </>
  );
}

export default async function AdminBrandsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const brands = await listAdminBrands();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Marques"
        intro="Ne marquez une marque « Revente autorisée » qu’avec une preuve écrite (contrat, facture d’un distributeur autorisé), à conserver."
      />
      <Section id="new-brand" title="Ajouter une marque">
        <ActionForm action={saveBrand} submitLabel="Ajouter la marque" resetOnSuccess>
          <BrandFields prefix="new" />
        </ActionForm>
      </Section>
      <ul className="space-y-3">
        {brands.map((brand) => (
          <li key={brand.id}>
            <details className="group rounded-3xl border border-border bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                <span className="font-medium text-cocoa">{brand.name}</span>
                <span className="flex items-center gap-2">
                  {!brand.isActive ? <span className="text-xs text-muted-foreground">masquée</span> : null}
                  <StatusBadge kind="brand" value={brand.authorization} />
                </span>
              </summary>
              <div className="border-t border-border px-5 py-5">
                <ActionForm action={saveBrand} submitLabel="Enregistrer">
                  <BrandFields brand={brand} prefix={`b-${brand.id}`} />
                </ActionForm>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
