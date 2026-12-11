import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { ATTRIBUTE_KIND_LABELS, REGULATORY_PROFILE_LABELS } from "@/components/admin/attribute-fields";
import { Field, Section, SelectInput, TextArea, TextInput, TwoColumns } from "@/components/admin/fields";
import { formatAttributeOptions } from "@/lib/admin/attribute-options";
import { ATTRIBUTE_KINDS, REGULATORY_PROFILES, type Locale } from "@/lib/domain/types";
import { deleteAttribute, deleteProductType, saveAttribute, saveProductType } from "@/server/actions/admin-product-types";
import { listAdminProductTypes, type AdminAttribute, type AdminProductType } from "@/server/admin/data-product-types";

export const metadata: Metadata = { title: "Types de produits" };

const SECTIONS = [
  ["hasSkinProfile", "Profil de peau (types de peau, besoins)"],
  ["hasIngredients", "Ingrédients (liste INCI)"],
  ["hasUsage", "Mode d’emploi"],
  ["hasWarnings", "Précautions"],
  ["hasSize", "Contenance (ml, g…)"],
] as const;

function Checkbox({ name, label, checked }: { name: string; label: string; checked: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} className="size-4 accent-rose-deep" />
      {label}
    </label>
  );
}

function TypeFields({ type, prefix }: { type?: AdminProductType; prefix: string }) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <>
      {type ? <input type="hidden" name="typeId" value={type.id} /> : null}
      <TwoColumns>
        <Field label="Nom (FR)" htmlFor={id("fr")}>
          <TextInput id={id("fr")} name="nameFr" defaultValue={type?.nameFr} required maxLength={120} placeholder="Produits capillaires" />
        </Field>
        <Field label="Nom (EN)" htmlFor={id("en")}>
          <TextInput id={id("en")} name="nameEn" defaultValue={type?.nameEn} required maxLength={120} placeholder="Haircare" />
        </Field>
        {type ? (
          <p className="text-sm text-muted-foreground">
            Code : <code>{type.key}</code> (fixe)
          </p>
        ) : (
          <Field label="Code (facultatif)" htmlFor={id("key")} hint="Vide = tiré du nom français. Ne pourra plus changer.">
            <TextInput id={id("key")} name="key" maxLength={60} pattern="[a-z0-9]+(_[a-z0-9]+)*" placeholder="capillaire" />
          </Field>
        )}
        <Field label="Profil réglementaire" htmlFor={id("reg")} hint="Indicatif : rappelle les vérifications à faire avant la mise en vente.">
          <SelectInput id={id("reg")} name="regulatoryProfile" defaultValue={type?.regulatoryProfile ?? "general"}>
            {REGULATORY_PROFILES.map((p) => (
              <option key={p} value={p}>
                {REGULATORY_PROFILE_LABELS[p]}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field label="Délai de retour (jours)" htmlFor={id("days")} hint="Vide = délai général (Paramètres).">
          <TextInput id={id("days")} name="returnWindowDays" type="number" min={0} max={365} defaultValue={type?.returnWindowDays ?? ""} />
        </Field>
        <Field label="Ordre d’affichage" htmlFor={id("position")}>
          <TextInput id={id("position")} name="position" type="number" min={0} max={10000} defaultValue={type?.position ?? 0} />
        </Field>
        <Field label="Description interne (FR)" htmlFor={id("desc-fr")}>
          <TextArea id={id("desc-fr")} name="descriptionFr" defaultValue={type?.descriptionFr} rows={2} maxLength={2000} />
        </Field>
        <Field label="Description interne (EN)" htmlFor={id("desc-en")}>
          <TextArea id={id("desc-en")} name="descriptionEn" defaultValue={type?.descriptionEn} rows={2} maxLength={2000} />
        </Field>
      </TwoColumns>
      <fieldset className="mt-4 space-y-2">
        <legend className="text-xs font-semibold tracking-wide text-cocoa uppercase">Sections de la fiche produit</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SECTIONS.map(([name, label]) => (
            <Checkbox key={name} name={name} label={label} checked={type ? type[name] : name !== "hasSkinProfile" && name !== "hasIngredients"} />
          ))}
        </div>
      </fieldset>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Checkbox
          name="returnsOpenedAllowed"
          label="Retour accepté même ouvert (sinon : règle d’hygiène, ouvert = seulement si défectueux)"
          checked={type?.returnsOpenedAllowed ?? true}
        />
        <Checkbox name="isActive" label="Proposé pour les nouveaux produits" checked={type?.isActive ?? true} />
      </div>
    </>
  );
}

function AttributeFields({ attribute, typeId, prefix }: { attribute?: AdminAttribute; typeId: string; prefix: string }) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <>
      <input type="hidden" name="typeId" value={typeId} />
      {attribute ? <input type="hidden" name="attributeId" value={attribute.id} /> : null}
      <TwoColumns>
        <Field label="Libellé (FR)" htmlFor={id("fr")}>
          <TextInput id={id("fr")} name="labelFr" defaultValue={attribute?.labelFr} required maxLength={120} placeholder="Type de cheveux" />
        </Field>
        <Field label="Libellé (EN)" htmlFor={id("en")}>
          <TextInput id={id("en")} name="labelEn" defaultValue={attribute?.labelEn} required maxLength={120} placeholder="Hair type" />
        </Field>
        {attribute ? (
          <p className="text-sm text-muted-foreground">
            {ATTRIBUTE_KIND_LABELS[attribute.kind]} · code <code>{attribute.key}</code> (fixes)
          </p>
        ) : (
          <>
            <Field label="Genre de valeur" htmlFor={id("kind")} hint="Ne pourra plus changer.">
              <SelectInput id={id("kind")} name="kind" defaultValue="select">
                {ATTRIBUTE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {ATTRIBUTE_KIND_LABELS[k]}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Code (facultatif)" htmlFor={id("key")} hint="Vide = tiré du libellé français.">
              <TextInput id={id("key")} name="key" maxLength={60} pattern="[a-z0-9]+(_[a-z0-9]+)*" />
            </Field>
          </>
        )}
        <Field label="Unité (nombres seulement)" htmlFor={id("unit")} hint="Ex. cm, W, h">
          <TextInput id={id("unit")} name="unit" defaultValue={attribute?.unit ?? ""} maxLength={20} />
        </Field>
        <Field label="Ordre" htmlFor={id("position")}>
          <TextInput id={id("position")} name="position" type="number" min={0} max={10000} defaultValue={attribute?.position ?? 0} />
        </Field>
      </TwoColumns>
      <Field
        label="Choix (listes seulement)"
        htmlFor={id("options")}
        hint="Un choix par ligne : « Libellé FR | English label ». Le code avant « = » est enregistré sur les produits : gardez-le si vous renommez."
        className="mt-4"
      >
        <TextArea id={id("options")} name="options" rows={4} defaultValue={attribute ? formatAttributeOptions(attribute.options) : ""} placeholder={"Bouclés | Curly\nCrépus | Coily"} />
      </Field>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Checkbox name="filterable" label="Filtre dans la boutique (listes et oui / non)" checked={attribute?.filterable ?? false} />
        <Checkbox name="required" label="Obligatoire sur les produits de ce type" checked={attribute?.required ?? false} />
      </div>
    </>
  );
}

export default async function AdminProductTypesPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const types = await listAdminProductTypes();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Types de produits"
        intro="Un type décide des sections de la fiche produit, des caractéristiques à remplir, des filtres de la boutique et des règles de retour. Pour vendre une nouvelle famille de produits, ajoutez un type : aucun développement n’est nécessaire."
      />
      <Section id="nouveau-type" title="Ajouter un type">
        <ActionForm action={saveProductType} submitLabel="Ajouter le type" resetOnSuccess>
          <TypeFields prefix="new-type" />
        </ActionForm>
      </Section>
      <ul className="space-y-3">
        {types.map((type) => (
          <li key={type.id}>
            <details className="rounded-3xl border border-border bg-white">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className="font-medium text-cocoa">
                  {type.nameFr}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">{type.key}</span>
                </span>
                <span className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {!type.isActive ? <span>inactif</span> : null}
                  <span>{REGULATORY_PROFILE_LABELS[type.regulatoryProfile]}</span>
                  <span>{type.attributes.length} caractéristique(s)</span>
                  <span>{type.productCount} produit(s)</span>
                </span>
              </summary>
              <div className="space-y-6 border-t border-border px-5 py-5">
                <ActionForm action={saveProductType} submitLabel="Enregistrer le type">
                  <TypeFields type={type} prefix={`t-${type.id}`} />
                </ActionForm>

                <div className="space-y-3">
                  <h3 className="font-sans text-xs font-semibold tracking-[0.14em] text-cocoa uppercase">Caractéristiques</h3>
                  {type.attributes.map((attribute) => (
                    <details key={attribute.id} className="rounded-2xl border border-border">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                        <span className="font-medium text-cocoa">{attribute.labelFr}</span>
                        <span className="text-xs text-muted-foreground">
                          {ATTRIBUTE_KIND_LABELS[attribute.kind]}
                          {attribute.filterable ? " · filtre" : ""}
                          {attribute.required ? " · obligatoire" : ""}
                        </span>
                      </summary>
                      <div className="space-y-2 border-t border-border px-4 py-4">
                        <ActionForm action={saveAttribute} submitLabel="Enregistrer">
                          <AttributeFields attribute={attribute} typeId={type.id} prefix={`a-${attribute.id}`} />
                        </ActionForm>
                        <ActionForm
                          action={deleteAttribute}
                          submitLabel="Supprimer cette caractéristique"
                          variant="ghost"
                          size="sm"
                          confirmMessage={`Supprimer « ${attribute.labelFr} » ? Les valeurs saisies sur les produits seront effacées.`}
                        >
                          <input type="hidden" name="attributeId" value={attribute.id} />
                        </ActionForm>
                      </div>
                    </details>
                  ))}
                  <div className="rounded-2xl border border-dashed border-rose/50 bg-blush/20 p-4">
                    <p className="mb-3 text-sm font-medium text-cocoa">Ajouter une caractéristique</p>
                    <ActionForm action={saveAttribute} submitLabel="Ajouter" resetOnSuccess>
                      <AttributeFields typeId={type.id} prefix={`new-attr-${type.id}`} />
                    </ActionForm>
                  </div>
                </div>

                {type.key !== "skincare" && type.productCount === 0 ? (
                  <ActionForm
                    action={deleteProductType}
                    submitLabel="Supprimer ce type"
                    variant="ghost"
                    size="sm"
                    confirmMessage={`Supprimer le type « ${type.nameFr} » et ses caractéristiques ?`}
                  >
                    <input type="hidden" name="typeId" value={type.id} />
                  </ActionForm>
                ) : null}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
