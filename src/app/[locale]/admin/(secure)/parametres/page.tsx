import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea, TextInput, TwoColumns } from "@/components/admin/fields";
import { centsToInput } from "@/components/admin/labels";
import { LogoUploader } from "@/components/admin/logo-uploader";
import { Logo } from "@/components/brand/logo";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import {
  addTaxRule,
  deleteShippingRate,
  deleteShippingZone,
  removeLogo,
  saveAnnouncement,
  saveGeneralSettings,
  saveLogo,
  saveShippingRate,
  saveShippingZone,
  saveTaxRule,
  setMaintenance,
} from "@/server/actions/admin-settings";
import { getAdminSettings, type AdminSettings } from "@/server/admin/data-extra";

export const metadata: Metadata = { title: "Paramètres" };

type Zone = AdminSettings["zones"][number];
type Rate = Zone["rates"][number];

const COUNTRY_NAMES = { CA: "Canada", US: "États-Unis" } as const;
const PAYMENT_MODES = { disabled: "désactivés", test: "mode test (aucun argent réel)", live: "réels" } as const;

/** 0.09975 → "9,975" */
function rateToPercent(rate: number) {
  return String(Math.round(rate * 1_000_000) / 10_000).replace(".", ",");
}

function RateFields({ rate, prefix }: { rate?: Rate; prefix: string }) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Nom (FR)" htmlFor={id("fr")}>
        <TextInput id={id("fr")} name="nameFr" defaultValue={rate?.nameFr} required maxLength={120} placeholder="Standard" />
      </Field>
      <Field label="Nom (EN)" htmlFor={id("en")}>
        <TextInput id={id("en")} name="nameEn" defaultValue={rate?.nameEn} required maxLength={120} placeholder="Standard" />
      </Field>
      <Field label="Transporteur" htmlFor={id("carrier")}>
        <TextInput id={id("carrier")} name="carrier" defaultValue={rate?.carrier} maxLength={100} placeholder="Postes Canada" />
      </Field>
      <Field label="Prix" htmlFor={id("amount")} hint="0 = gratuit">
        <TextInput id={id("amount")} name="amount" inputMode="decimal" required defaultValue={rate ? centsToInput(rate.amountCents) : ""} />
      </Field>
      <Field label="Gratuit dès" htmlFor={id("free")} hint="Sous-total ; vide = jamais">
        <TextInput id={id("free")} name="freeOver" inputMode="decimal" defaultValue={centsToInput(rate?.freeOverCents)} />
      </Field>
      <Field label="Poids min. (g)" htmlFor={id("wmin")}>
        <TextInput id={id("wmin")} name="minWeight" type="number" min={0} defaultValue={rate?.minWeight ?? 0} />
      </Field>
      <Field label="Poids max. (g)" htmlFor={id("wmax")} hint="Vide = sans limite">
        <TextInput id={id("wmax")} name="maxWeight" type="number" min={1} defaultValue={rate?.maxWeight ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Délai min. (j)" htmlFor={id("dmin")}>
          <TextInput id={id("dmin")} name="daysMin" type="number" min={0} defaultValue={rate?.daysMin ?? ""} />
        </Field>
        <Field label="Délai max. (j)" htmlFor={id("dmax")}>
          <TextInput id={id("dmax")} name="daysMax" type="number" min={0} defaultValue={rate?.daysMax ?? ""} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
        <input type="checkbox" name="isActive" defaultChecked={rate?.isActive ?? true} className="size-4 accent-rose-deep" />
        Tarif proposé aux clientes
      </label>
    </div>
  );
}

function ZoneFields({ zone, prefix }: { zone?: Zone; prefix: string }) {
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {zone ? <input type="hidden" name="zoneId" value={zone.id} /> : null}
      <Field label="Nom de la zone" htmlFor={id("name")}>
        <TextInput id={id("name")} name="name" defaultValue={zone?.name} required maxLength={120} placeholder="Canada — Québec" />
      </Field>
      <Field label="Pays" htmlFor={id("country")}>
        <SelectInput id={id("country")} name="country" defaultValue={zone?.country ?? "CA"}>
          <option value="CA">Canada</option>
          <option value="US">États-Unis</option>
        </SelectInput>
      </Field>
      <Field label="Provinces ou États" htmlFor={id("regions")} hint="Codes séparés par des virgules (QC, ON…). Vide = tout le pays.">
        <TextInput id={id("regions")} name="regions" defaultValue={zone?.regions?.join(", ") ?? ""} className="uppercase" />
      </Field>
      <Field label="Ordre" htmlFor={id("position")} hint="La 1re zone qui correspond s’applique.">
        <TextInput id={id("position")} name="position" type="number" min={0} defaultValue={zone?.position ?? 0} />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
        <input type="checkbox" name="isActive" defaultChecked={zone?.isActive ?? true} className="size-4 accent-rose-deep" />
        Zone active
      </label>
    </div>
  );
}

export default async function AdminSettingsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const settings = await getAdminSettings();
  const store = settings.store;
  const str = (key: string) => (store[key] as string | null) ?? "";
  const salesEnabled = Boolean(store.sales_enabled);
  const maintenance = Boolean(store.maintenance_mode);
  const logoUrl = (store.logo_url as string | null) ?? null;
  const paymentsMode = getEnv().payments.mode;

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Paramètres" intro="Identité de la boutique, logo, bandeau d’annonce, taxes et livraison. Chaque modification s’applique immédiatement à la boutique." />

      <Section id="ventes" title="Ventes et maintenance">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-border p-4 text-sm">
            <p className="flex items-center gap-2 font-medium text-cocoa">
              <Lock className="size-4" aria-hidden="true" />
              {salesEnabled ? "Ventes ouvertes" : "Ventes fermées : aucun achat possible"}
            </p>
            <p className="mt-2 text-muted-foreground">
              Paiements : {PAYMENT_MODES[paymentsMode]}. L’ouverture des ventes se décide avec vous, après validation des paiements, des
              produits réels et des fournisseurs. Elle n’est volontairement pas modifiable ici, pour éviter toute ouverture par erreur.
            </p>
          </div>
          <div className="rounded-2xl border border-border p-4">
            <ActionForm action={setMaintenance} submitLabel="Enregistrer">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="maintenance" defaultChecked={maintenance} className="mt-0.5 size-4 accent-rose-deep" />
                <span>
                  <span className="font-medium text-cocoa">Mode maintenance</span>
                  <span className="block text-muted-foreground">Suspend les achats (la boutique reste consultable). Utile pendant une mise à jour.</span>
                </span>
              </label>
            </ActionForm>
          </div>
        </div>
      </Section>

      <Section id="boutique" title="Identité de la boutique" description="Coordonnées affichées aux clientes et utilisées dans les courriels.">
        <ActionForm action={saveGeneralSettings} submitLabel="Enregistrer">
          <TwoColumns>
            <Field label="Nom de la boutique" htmlFor="store-name">
              <TextInput id="store-name" name="storeName" defaultValue={str("store_name")} required maxLength={120} />
            </Field>
            <Field label="Domaine principal" htmlFor="store-domain" hint="Ex. sweetwebbeauty.com (sans https://)">
              <TextInput id="store-domain" name="primaryDomain" defaultValue={str("primary_domain")} maxLength={253} />
            </Field>
            <Field label="Courriel du service client" htmlFor="store-support" hint="Affiché aux clientes.">
              <TextInput id="store-support" name="supportEmail" type="email" defaultValue={str("support_email")} maxLength={320} />
            </Field>
            <Field label="Courriel des notifications" htmlFor="store-admin" hint="Reçoit les alertes de nouvelles commandes.">
              <TextInput id="store-admin" name="adminNotificationEmail" type="email" defaultValue={str("admin_notification_email")} maxLength={320} />
            </Field>
            <Field label="Contact sécurité" htmlFor="store-security">
              <TextInput id="store-security" name="securityContactEmail" type="email" defaultValue={str("security_contact_email")} maxLength={320} />
            </Field>
            <Field label="Raison sociale" htmlFor="store-legal">
              <TextInput id="store-legal" name="legalEntityName" defaultValue={str("legal_entity_name")} maxLength={200} />
            </Field>
            <Field label="Adresse de l’entreprise" htmlFor="store-address">
              <TextArea id="store-address" name="legalAddress" defaultValue={str("legal_address")} rows={2} maxLength={400} />
            </Field>
            <Field
              label="Délai de retour (jours)"
              htmlFor="store-return-days"
              hint="Délai général après l’expédition. Un type de produit peut avoir le sien (Catalogue → Types de produits)."
            >
              <TextInput
                id="store-return-days"
                name="returnWindowDays"
                type="number"
                min={0}
                max={365}
                required
                defaultValue={String(store.return_window_days ?? 30)}
              />
            </Field>
            <Field label="Numéro d’entreprise (NEQ, BN…)" htmlFor="store-bn">
              <TextInput id="store-bn" name="businessNumber" defaultValue={str("business_number")} maxLength={100} />
            </Field>
            <Field label="Douanes et droits (FR)" htmlFor="store-customs-fr" hint="Affiché aux clientes américaines.">
              <TextArea id="store-customs-fr" name="customsPolicyFr" defaultValue={str("customs_policy_fr")} rows={3} maxLength={2000} />
            </Field>
            <Field label="Douanes et droits (EN)" htmlFor="store-customs-en">
              <TextArea id="store-customs-en" name="customsPolicyEn" defaultValue={str("customs_policy_en")} rows={3} maxLength={2000} />
            </Field>
          </TwoColumns>
        </ActionForm>
      </Section>

      <Section id="logo" title="Logo" description="PNG, WebP ou JPEG, 2 Mo maximum, fond transparent idéalement. Il remplace le logo provisoire dans l’en-tête et le pied de page.">
        <div className="flex flex-wrap items-center gap-6">
          <div className="rounded-2xl border border-border bg-cream px-6 py-4">
            <Logo src={logoUrl} name={str("store_name") || "Sweet Web Beauty"} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <LogoUploader onUploaded={saveLogo} />
            {logoUrl ? (
              <ActionForm action={removeLogo} submitLabel="Retirer le logo" variant="ghost" size="sm" inlineSubmit confirmMessage="Retirer le logo et revenir au logo provisoire ?" />
            ) : null}
          </div>
        </div>
      </Section>

      <Section id="bandeau" title="Bandeau d’annonce" description="Court message affiché en haut de toutes les pages (200 caractères). Laissez vide pour le retirer. Annonces vraies uniquement.">
        <ActionForm action={saveAnnouncement} submitLabel="Enregistrer le bandeau">
          <TwoColumns>
            <Field label="Message (FR)" htmlFor="announce-fr">
              <TextInput id="announce-fr" name="announcementFr" defaultValue={str("announcement_fr")} maxLength={200} />
            </Field>
            <Field label="Message (EN)" htmlFor="announce-en">
              <TextInput id="announce-en" name="announcementEn" defaultValue={str("announcement_en")} maxLength={200} />
            </Field>
          </TwoColumns>
        </ActionForm>
      </Section>

      <Section
        id="taxes"
        title="Taxes"
        description="Ne cochez « Perçue » qu’une fois inscrite auprès de l’administration fiscale concernée (ARC, Revenu Québec, État américain), avec le numéro d’inscription. Faites valider ces réglages par un comptable."
      >
        {(["CA", "US"] as const).map((country) => {
          const taxes = settings.taxes.filter((t) => t.country === country);
          return (
            <div key={country} className="mb-6">
              <h3 className="mb-3 text-lg text-cocoa">{COUNTRY_NAMES[country]}</h3>
              {taxes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune taxe configurée.</p>
              ) : (
                <ul className="space-y-2">
                  {taxes.map((t) => (
                    <li key={t.id} className="rounded-2xl border border-border p-3">
                      <ActionForm action={saveTaxRule} submitLabel="Enregistrer" size="sm" inlineSubmit>
                        <input type="hidden" name="taxId" value={t.id} />
                        <p className="w-full text-sm font-medium text-cocoa sm:w-48">
                          {t.labelFr}
                          <span className="block text-xs font-normal text-muted-foreground">
                            {t.region ?? "Tout le pays"} · {t.type}
                          </span>
                        </p>
                        <Field label="Taux (%)" htmlFor={`tax-${t.id}`} className="w-28">
                          <TextInput id={`tax-${t.id}`} name="ratePercent" inputMode="decimal" required defaultValue={rateToPercent(t.rate)} />
                        </Field>
                        <Field label="N° d’inscription" htmlFor={`tax-reg-${t.id}`} className="w-48">
                          <TextInput id={`tax-reg-${t.id}`} name="registrationNumber" defaultValue={t.registrationNumber} maxLength={60} />
                        </Field>
                        <label className="flex items-center gap-2 pb-2 text-sm">
                          <input type="checkbox" name="isCollected" defaultChecked={t.isCollected} className="size-4 accent-rose-deep" /> Perçue
                        </label>
                        <label className="flex items-center gap-2 pb-2 text-sm">
                          <input type="checkbox" name="appliesToShipping" defaultChecked={t.appliesToShipping} className="size-4 accent-rose-deep" />
                          Sur la livraison
                        </label>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <details className="rounded-2xl border border-dashed border-rose/50 bg-blush/20">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-cocoa">Ajouter une taxe (ex. taxe de vente d’un État américain)</summary>
          <div className="px-4 pb-4">
            <ActionForm action={addTaxRule} submitLabel="Ajouter la taxe" resetOnSuccess>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Pays" htmlFor="newtax-country">
                  <SelectInput id="newtax-country" name="country" defaultValue="US">
                    <option value="US">États-Unis</option>
                    <option value="CA">Canada</option>
                  </SelectInput>
                </Field>
                <Field label="Province ou État" htmlFor="newtax-region" hint="Code à 2 lettres, ex. NY">
                  <TextInput id="newtax-region" name="region" required maxLength={2} pattern="[A-Za-z]{2}" className="uppercase" />
                </Field>
                <Field label="Type" htmlFor="newtax-type">
                  <SelectInput id="newtax-type" name="taxType" defaultValue="SALES_TAX">
                    <option value="SALES_TAX">Sales tax (États-Unis)</option>
                    <option value="GST">TPS / GST</option>
                    <option value="HST">TVH / HST</option>
                    <option value="PST">TVP / PST</option>
                    <option value="QST">TVQ / QST</option>
                    <option value="RST">RST</option>
                  </SelectInput>
                </Field>
                <Field label="Taux (%)" htmlFor="newtax-rate">
                  <TextInput id="newtax-rate" name="ratePercent" inputMode="decimal" required placeholder="4" />
                </Field>
                <Field label="Libellé" htmlFor="newtax-label" hint="Vide = généré automatiquement" className="sm:col-span-2">
                  <TextInput id="newtax-label" name="label" maxLength={60} />
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="isCollected" className="size-4 accent-rose-deep" /> Perçue
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="appliesToShipping" defaultChecked className="size-4 accent-rose-deep" /> Sur la livraison
                </label>
              </div>
            </ActionForm>
          </div>
        </details>
      </Section>

      <Section
        id="livraison"
        title="Livraison"
        description="Zones (pays, provinces ou États) et leurs tarifs, en CAD pour le Canada et en USD pour les États-Unis. Au moins une zone active avec un tarif est nécessaire pour livrer un pays."
      >
        <div className="space-y-5">
          {settings.zones.map((zone) => (
            <div key={zone.id} className="rounded-2xl border border-border p-4">
              <p className="mb-3 font-medium text-cocoa">
                {zone.name}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {COUNTRY_NAMES[zone.country]}
                  {zone.isActive ? "" : " · inactive"}
                </span>
              </p>
              <ActionForm action={saveShippingZone} submitLabel="Enregistrer la zone" size="sm">
                <ZoneFields zone={zone} prefix={`z-${zone.id}`} />
              </ActionForm>

              <ul className="mt-4 space-y-2">
                {zone.rates.map((rate) => (
                  <li key={rate.id}>
                    <details className="rounded-2xl border border-border bg-white">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                        <span className="font-medium text-cocoa">
                          {rate.nameFr}
                          {rate.carrier ? <span className="font-normal text-muted-foreground"> · {rate.carrier}</span> : null}
                        </span>
                        <span className="tabular-nums">
                          {rate.amountCents === 0 ? "Gratuit" : formatMoney(rate.amountCents, rate.currency, "fr")}
                          {rate.freeOverCents ? ` · gratuit dès ${formatMoney(rate.freeOverCents, rate.currency, "fr")}` : ""}
                          {rate.isActive ? "" : " · inactif"}
                        </span>
                      </summary>
                      <div className="space-y-2 border-t border-border px-4 py-4">
                        <ActionForm action={saveShippingRate} submitLabel="Enregistrer le tarif" size="sm">
                          <input type="hidden" name="zoneId" value={zone.id} />
                          <input type="hidden" name="rateId" value={rate.id} />
                          <RateFields rate={rate} prefix={`r-${rate.id}`} />
                        </ActionForm>
                        <ActionForm
                          action={deleteShippingRate}
                          submitLabel="Supprimer ce tarif"
                          variant="ghost"
                          size="sm"
                          confirmMessage={`Supprimer le tarif « ${rate.nameFr} » de la zone ${zone.name} ?`}
                        >
                          <input type="hidden" name="rateId" value={rate.id} />
                        </ActionForm>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
              {zone.rates.length === 0 ? (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">Aucun tarif : cette zone ne peut pas être livrée.</p>
              ) : null}

              <details className="mt-3 rounded-2xl border border-dashed border-rose/50 bg-blush/20">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-cocoa">Ajouter un tarif</summary>
                <div className="px-4 pb-4">
                  <ActionForm action={saveShippingRate} submitLabel="Ajouter le tarif" size="sm" resetOnSuccess>
                    <input type="hidden" name="zoneId" value={zone.id} />
                    <RateFields prefix={`r-new-${zone.id}`} />
                  </ActionForm>
                </div>
              </details>
              <ActionForm
                action={deleteShippingZone}
                submitLabel="Supprimer la zone"
                variant="ghost"
                size="sm"
                className="mt-2"
                confirmMessage={`Supprimer la zone « ${zone.name} » et tous ses tarifs ?`}
              >
                <input type="hidden" name="zoneId" value={zone.id} />
              </ActionForm>
            </div>
          ))}
          <div className="rounded-2xl border border-dashed border-rose/50 bg-blush/20 p-4">
            <p className="mb-3 font-medium text-cocoa">Ajouter une zone</p>
            <ActionForm action={saveShippingZone} submitLabel="Ajouter la zone" resetOnSuccess>
              <ZoneFields prefix="z-new" />
            </ActionForm>
          </div>
        </div>
      </Section>
    </div>
  );
}
