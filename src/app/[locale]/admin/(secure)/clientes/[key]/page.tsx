import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Section } from "@/components/admin/fields";
import { formatDate, formatDateTime, StatusBadge } from "@/components/admin/labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Currency, Locale } from "@/lib/domain/types";
import { getAdminCustomer } from "@/server/admin/data-extra";

export const metadata: Metadata = { title: "Fiche cliente" };

const SOURCES: Record<string, string> = {
  newsletter_form: "Formulaire infolettre",
  checkout: "Passage en caisse",
  account: "Compte client",
  unsubscribe_link: "Lien de désinscription",
  admin: "Administration",
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]">
      <dt className="text-xs font-semibold tracking-wide text-cocoa uppercase">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export default async function AdminCustomerPage({ params }: { params: Promise<{ locale: Locale; key: string }> }) {
  const { locale, key } = await params;
  setRequestLocale(locale);
  const customer = await getAdminCustomer(key);
  if (!customer) notFound();
  const { summary } = customer;
  const totals = (Object.entries(summary.spentByCurrency) as [Currency, number][]).filter(([, cents]) => cents > 0);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={summary.name || summary.email}
        intro={
          summary.registered
            ? `Compte client${summary.createdAt ? ` créé le ${formatDate(summary.createdAt)}` : ""}`
            : "Cliente sans compte (achats invités regroupés par courriel)"
        }
        actions={
          <Link href="/admin/clientes" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Toutes les clientes
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Section id="coordonnees" title="Coordonnées">
          <dl className="divide-y divide-border/60 text-sm">
            <Row label="Courriel">{summary.email}</Row>
            <Row label="Téléphone">{customer.phone || "—"}</Row>
            <Row label="Langue">{customer.preferredLocale === "en" ? "Anglais" : customer.preferredLocale === "fr" ? "Français" : "—"}</Row>
            <Row label="Pays de la boutique">
              {customer.preferredMarket === "US" ? "États-Unis" : customer.preferredMarket === "CA" ? "Canada" : "—"}
            </Row>
          </dl>
        </Section>
        <Section id="achats" title="Achats">
          <dl className="divide-y divide-border/60 text-sm">
            <Row label="Commandes payées">
              {summary.paidOrders} sur {summary.orders}
            </Row>
            <Row label="Total dépensé">
              {totals.length ? totals.map(([currency, cents]) => formatMoney(cents, currency, "fr")).join(" · ") : "—"}
            </Row>
            <Row label="Dernière commande">{summary.lastOrderAt ? formatDateTime(summary.lastOrderAt) : "—"}</Row>
          </dl>
        </Section>
      </div>

      <Section id="commandes" title="Historique des commandes">
        {customer.orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune commande.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Commande</th>
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 text-right font-medium">Total</th>
                  <th className="py-2 pr-4 font-medium">Paiement</th>
                  <th className="py-2 font-medium">Livraison</th>
                </tr>
              </thead>
              <tbody>
                {customer.orders.map((o) => (
                  <tr key={o.id} className="border-b border-border/60 last:border-0">
                    <td className="py-2 pr-4">
                      <Link href={{ pathname: "/admin/commandes/[id]", params: { id: o.id } }} className="font-medium text-cocoa hover:text-rose-deep">
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td className="py-2 pr-4">{formatDateTime(o.placedAt)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatMoney(o.totalCents, o.currency, "fr")}</td>
                    <td className="py-2 pr-4">
                      <StatusBadge kind="payment" value={o.paymentStatus} />
                    </td>
                    <td className="py-2">
                      <StatusBadge kind="fulfillment" value={o.fulfillmentStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {summary.registered ? (
        <Section id="adresses" title="Adresses enregistrées">
          {customer.addresses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune adresse enregistrée dans le compte.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {customer.addresses.map((a) => (
                <li key={a.id} className="rounded-2xl border border-border p-4 text-sm">
                  <p className="font-medium text-cocoa">
                    {a.label || a.fullName}
                    {a.isDefault ? <span className="ml-2 text-xs font-normal text-muted-foreground">par défaut</span> : null}
                  </p>
                  <address className="mt-1 not-italic text-muted-foreground">
                    {a.fullName}
                    <br />
                    {a.line1}
                    {a.line2 ? `, ${a.line2}` : ""}
                    <br />
                    {a.city} ({a.region}) {a.postalCode}, {a.country}
                  </address>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      <Section
        id="consentements"
        title="Infolettre et consentements"
        description="Preuve des consentements marketing (LCAP / CASL) : date, source et texte exact accepté."
      >
        <p className="mb-4 flex items-center gap-2 text-sm">
          Infolettre :{" "}
          {customer.newsletter ? <StatusBadge kind="subscription" value={customer.newsletter.status} /> : <span className="text-muted-foreground">non inscrite</span>}
        </p>
        {customer.consents.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun consentement enregistré.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {customer.consents.map((c, i) => (
              <li key={`${c.createdAt}-${i}`} className="rounded-2xl border border-border p-3">
                <p className="font-medium text-cocoa">
                  {c.granted ? "Consentement donné" : "Consentement retiré"} · {formatDateTime(c.createdAt)} · {SOURCES[c.source] ?? c.source}
                </p>
                <p className="mt-1 text-muted-foreground">« {c.text} »</p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
