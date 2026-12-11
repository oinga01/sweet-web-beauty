import { Star } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import { deleteSupplierLink, saveSupplierLink } from "@/server/actions/admin-suppliers";
import type { AdminSupplier, SupplierLink } from "@/server/admin/data-extra";
import { ActionForm } from "./action-form";
import { CheckboxGroup, Field, SelectInput, TextArea, TextInput, TwoColumns } from "./fields";
import { centsToInput, StatusBadge } from "./labels";

// Supplier forms shared by the supplier pages and the product sheet.

const legend = "mb-3 text-sm font-semibold text-cocoa";

export function SupplierFields({ supplier, prefix }: { supplier?: AdminSupplier; prefix: string }) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <div className="space-y-6">
      {supplier ? <input type="hidden" name="supplierId" value={supplier.id} /> : null}
      <fieldset>
        <legend className={legend}>Identité et contact</legend>
        <TwoColumns>
          <Field label="Nom du fournisseur" htmlFor={id("name")}>
            <TextInput id={id("name")} name="name" defaultValue={supplier?.name} required maxLength={200} />
          </Field>
          <Field label="Statut" htmlFor={id("status")} hint="Seul un fournisseur actif rend ses formats vendables.">
            <SelectInput id={id("status")} name="status" defaultValue={supplier?.status ?? "inactive"}>
              <option value="active">Actif</option>
              <option value="inactive">Inactif</option>
            </SelectInput>
          </Field>
          <Field label="Courriel (commandes)" htmlFor={id("email")}>
            <TextInput id={id("email")} name="email" type="email" defaultValue={supplier?.email} maxLength={320} autoComplete="off" />
          </Field>
          <Field label="Téléphone" htmlFor={id("phone")}>
            <TextInput id={id("phone")} name="phone" type="tel" defaultValue={supplier?.phone} maxLength={40} autoComplete="off" />
          </Field>
          <Field label="Site web" htmlFor={id("website")} hint="Commence par https://">
            <TextInput id={id("website")} name="website" type="url" defaultValue={supplier?.website} maxLength={2048} placeholder="https://" />
          </Field>
          <Field label="Catalogue ou espace revendeur" htmlFor={id("catalog")} hint="Lien vers la liste de prix ou le portail de commande.">
            <TextInput id={id("catalog")} name="catalogUrl" type="url" defaultValue={supplier?.catalogUrl} maxLength={2048} placeholder="https://" />
          </Field>
        </TwoColumns>
      </fieldset>

      <fieldset>
        <legend className={legend}>Adresse</legend>
        <TwoColumns>
          <Field label="Adresse" htmlFor={id("line1")}>
            <TextInput id={id("line1")} name="addressLine1" defaultValue={supplier?.addressLine1} maxLength={200} autoComplete="off" />
          </Field>
          <Field label="Complément" htmlFor={id("line2")}>
            <TextInput id={id("line2")} name="addressLine2" defaultValue={supplier?.addressLine2} maxLength={200} autoComplete="off" />
          </Field>
          <Field label="Ville" htmlFor={id("city")}>
            <TextInput id={id("city")} name="city" defaultValue={supplier?.city} maxLength={100} autoComplete="off" />
          </Field>
          <Field label="Province, État ou région" htmlFor={id("region")}>
            <TextInput id={id("region")} name="region" defaultValue={supplier?.region} maxLength={100} autoComplete="off" />
          </Field>
          <Field label="Code postal" htmlFor={id("postal")}>
            <TextInput id={id("postal")} name="postalCode" defaultValue={supplier?.postalCode} maxLength={20} autoComplete="off" />
          </Field>
          <Field label="Pays (code à 2 lettres)" htmlFor={id("country")} hint="CA, US, FR, KR…">
            <TextInput
              id={id("country")}
              name="country"
              defaultValue={supplier?.country ?? "CA"}
              required
              maxLength={2}
              pattern="[A-Za-z]{2}"
              className="uppercase"
            />
          </Field>
        </TwoColumns>
      </fieldset>

      <fieldset>
        <legend className={legend}>Commandes et délais</legend>
        <TwoColumns>
          <Field label="Comment passer commande" htmlFor={id("method")}>
            <SelectInput id={id("method")} name="orderingMethod" defaultValue={supplier?.orderingMethod === "manual_portal" ? "manual_portal" : "manual_email"}>
              <option value="manual_email">Par courriel</option>
              <option value="manual_portal">Sur son site ou portail revendeur</option>
            </SelectInput>
          </Field>
          <Field label="Devise de facturation" htmlFor={id("currency")} hint="Code à 3 lettres : CAD, USD, EUR…">
            <TextInput
              id={id("currency")}
              name="billingCurrency"
              defaultValue={supplier?.billingCurrency ?? "CAD"}
              required
              maxLength={3}
              pattern="[A-Za-z]{3}"
              className="uppercase"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Préparation min. (jours)" htmlFor={id("pmin")}>
              <TextInput id={id("pmin")} name="processingMin" type="number" min={0} max={999} defaultValue={supplier?.processingMin ?? ""} />
            </Field>
            <Field label="Préparation max. (jours)" htmlFor={id("pmax")}>
              <TextInput id={id("pmax")} name="processingMax" type="number" min={0} max={999} defaultValue={supplier?.processingMax ?? ""} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Livraison min. (jours)" htmlFor={id("smin")}>
              <TextInput id={id("smin")} name="shippingMin" type="number" min={0} max={999} defaultValue={supplier?.shippingMin ?? ""} />
            </Field>
            <Field label="Livraison max. (jours)" htmlFor={id("smax")}>
              <TextInput id={id("smax")} name="shippingMax" type="number" min={0} max={999} defaultValue={supplier?.shippingMax ?? ""} />
            </Field>
          </div>
        </TwoColumns>
        <div className="mt-4">
          <CheckboxGroup
            legend="Pays où il livre vos clientes"
            name="servedCountries"
            options={[
              { value: "CA", label: "Canada" },
              { value: "US", label: "États-Unis" },
            ]}
            selected={supplier?.servedCountries ?? []}
          />
        </div>
      </fieldset>

      <fieldset>
        <legend className={legend}>Conditions et notes internes</legend>
        <TwoColumns>
          <Field label="Conditions de retour" htmlFor={id("returns")}>
            <TextArea id={id("returns")} name="returnTerms" defaultValue={supplier?.returnTerms} rows={3} maxLength={4000} />
          </Field>
          <Field label="Conditions de remboursement" htmlFor={id("refunds")}>
            <TextArea id={id("refunds")} name="refundTerms" defaultValue={supplier?.refundTerms} rows={3} maxLength={4000} />
          </Field>
          <Field label="Conformité (documents reçus, certificats…)" htmlFor={id("compliance")}>
            <TextArea id={id("compliance")} name="complianceNotes" defaultValue={supplier?.complianceNotes} rows={3} maxLength={4000} />
          </Field>
          <Field label="Notes" htmlFor={id("notes")} hint="Visibles uniquement dans l’administration.">
            <TextArea id={id("notes")} name="notes" defaultValue={supplier?.notes} rows={3} maxLength={4000} />
          </Field>
        </TwoColumns>
      </fieldset>
    </div>
  );
}

export function SupplierLinkFields({
  link,
  prefix,
  defaultCurrency,
  defaultPreferred = false,
}: {
  link?: SupplierLink;
  prefix: string;
  defaultCurrency: string;
  defaultPreferred?: boolean;
}) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Coût unitaire" htmlFor={id("cost")} hint="Prix d’achat, ex. 12,50">
        <TextInput id={id("cost")} name="unitCost" inputMode="decimal" required defaultValue={centsToInput(link?.unitCostCents)} />
      </Field>
      <Field label="Devise du coût" htmlFor={id("currency")}>
        <TextInput
          id={id("currency")}
          name="costCurrency"
          defaultValue={link?.costCurrency ?? defaultCurrency}
          required
          maxLength={3}
          pattern="[A-Za-z]{3}"
          className="uppercase"
        />
      </Field>
      <Field label="Réf. chez le fournisseur" htmlFor={id("sku")}>
        <TextInput id={id("sku")} name="supplierSku" defaultValue={link?.supplierSku} maxLength={100} />
      </Field>
      <Field label="Quantité minimale" htmlFor={id("moq")}>
        <TextInput id={id("moq")} name="minOrderQuantity" type="number" min={1} max={100000} defaultValue={link?.minOrderQuantity ?? 1} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="isPreferred" defaultChecked={link?.isPreferred ?? defaultPreferred} className="size-4 accent-rose-deep" />
        Fournisseur principal pour ce format
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="isActive" defaultChecked={link?.isActive ?? true} className="size-4 accent-rose-deep" />
        Association active
      </label>
    </div>
  );
}

function costLabel(link: SupplierLink) {
  return link.costCurrency === "CAD" || link.costCurrency === "USD"
    ? formatMoney(link.unitCostCents, link.costCurrency, "fr")
    : `${centsToInput(link.unitCostCents)} ${link.costCurrency}`;
}

/** One existing supplier ↔ format association, editable in place. */
export function SupplierLinkRow({ link, title }: { link: SupplierLink; title: React.ReactNode }) {
  return (
    <details className="rounded-2xl border border-border bg-white">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3">
        <span className="min-w-0">{title}</span>
        <span className="flex flex-wrap items-center gap-2 text-sm">
          <span className="tabular-nums">{costLabel(link)}</span>
          {link.isPreferred ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-blush/70 px-2.5 py-0.5 text-xs font-medium text-cocoa">
              <Star className="size-3" aria-hidden="true" /> Principal
            </span>
          ) : null}
          {!link.isActive ? <span className="text-xs text-muted-foreground">association inactive</span> : null}
          <StatusBadge kind="supplier" value={link.supplierStatus} />
        </span>
      </summary>
      <div className="space-y-2 border-t border-border px-4 py-4">
        <ActionForm action={saveSupplierLink} submitLabel="Enregistrer">
          <input type="hidden" name="linkId" value={link.id} />
          <input type="hidden" name="supplierId" value={link.supplierId} />
          <input type="hidden" name="variantId" value={link.variantId} />
          <SupplierLinkFields link={link} prefix={`l-${link.id}`} defaultCurrency={link.costCurrency} />
        </ActionForm>
        <ActionForm
          action={deleteSupplierLink}
          submitLabel="Retirer cette association"
          variant="ghost"
          size="sm"
          confirmMessage={`Retirer ${link.supplierName} pour ${link.productName} — ${link.variantName} ?`}
        >
          <input type="hidden" name="linkId" value={link.id} />
        </ActionForm>
      </div>
    </details>
  );
}

/** "Fournisseurs" block of the product sheet: who ships each format, at what cost. */
export function ProductSuppliers({
  variants,
  links,
  suppliers,
}: {
  variants: { id: string; nameFr: string; sku: string }[];
  links: SupplierLink[];
  suppliers: AdminSupplier[];
}) {
  if (!suppliers.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Aucun fournisseur enregistré.{" "}
        <Link href="/admin/fournisseurs" className="font-medium text-cocoa underline underline-offset-4">
          Ajoutez d’abord un fournisseur
        </Link>
        , puis revenez associer ses formats.
      </p>
    );
  }
  if (!variants.length) return <p className="text-sm text-muted-foreground">Ajoutez d’abord un format (section Formats et prix).</p>;
  return (
    <div className="space-y-5">
      {variants.map((variant) => {
        const mine = links.filter((l) => l.variantId === variant.id);
        const available = suppliers.filter((s) => !mine.some((l) => l.supplierId === s.id));
        return (
          <div key={variant.id} className="rounded-2xl border border-border p-4">
            <p className="mb-3 font-medium text-cocoa">
              {variant.nameFr} <span className="text-xs text-muted-foreground">· {variant.sku}</span>
            </p>
            {mine.length === 0 ? (
              <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
                Aucun fournisseur : ce format ne peut pas être vendu.
              </p>
            ) : (
              <ul className="mb-3 space-y-2">
                {mine.map((link) => (
                  <li key={link.id}>
                    <SupplierLinkRow
                      link={link}
                      title={
                        <Link
                          href={{ pathname: "/admin/fournisseurs/[id]", params: { id: link.supplierId } }}
                          className="font-medium text-cocoa hover:text-rose-deep"
                        >
                          {link.supplierName}
                        </Link>
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
            {available.length ? (
              <details className="rounded-2xl border border-dashed border-rose/50 bg-blush/20">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-cocoa">Associer un fournisseur à ce format</summary>
                <div className="px-4 pb-4">
                  <ActionForm action={saveSupplierLink} submitLabel="Associer" resetOnSuccess>
                    <input type="hidden" name="variantId" value={variant.id} />
                    <Field label="Fournisseur" htmlFor={`sup-${variant.id}`}>
                      <SelectInput id={`sup-${variant.id}`} name="supplierId" required>
                        {available.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {s.status === "inactive" ? " (inactif)" : ""}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                    <SupplierLinkFields prefix={`new-${variant.id}`} defaultCurrency={available[0]?.billingCurrency || "CAD"} defaultPreferred={mine.length === 0} />
                  </ActionForm>
                </div>
              </details>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
