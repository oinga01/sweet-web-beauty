import { ArrowRight, Info, PackageSearch, Truck } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { formatDate } from "@/components/admin/labels";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import { summarizeSales, type CurrencySummary } from "@/lib/domain/sales";
import type { Currency, Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { getAdminSalesOrders } from "@/server/admin/data";

export const metadata: Metadata = { title: "Tableau de bord" };

const PERIODS = [7, 30, 90, 365] as const;
const money = (cents: number, currency: Currency) => formatMoney(cents, currency, "fr");

function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-white p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-sans text-2xl font-semibold text-cocoa tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function CurrencyBlock({ s }: { s: CurrencySummary }) {
  return (
    <section aria-labelledby={`sales-${s.currency}`} className="space-y-3">
      <h2 id={`sales-${s.currency}`} className="font-sans text-sm font-semibold tracking-wide text-cocoa uppercase">
        {s.currency === "CAD" ? "Canada · dollars canadiens (CAD)" : "États-Unis · dollars américains (USD)"}
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Ventes hors taxes" value={money(s.salesExTaxCents, s.currency)} note="Produits après réductions + livraison, avant remboursements" />
        <StatTile label="Commandes payées" value={String(s.orders)} />
        <StatTile label="Panier moyen hors taxes" value={money(s.averageOrderCents, s.currency)} />
        <StatTile label="Taxes perçues" value={money(s.taxCents, s.currency)} note="À reverser : ce n’est pas un revenu" />
        <StatTile label="Remboursements" value={money(s.refundedCents, s.currency)} note="Taxes comprises" />
        <StatTile label="Encaissé net" value={money(s.netCollectedCents, s.currency)} note="Payé par les clientes − remboursements" />
        <StatTile label="Coûts fournisseurs connus" value={money(s.knownCostCents, s.currency)} />
        <StatTile
          label="Marge brute estimée"
          value={money(s.estimatedMarginCents, s.currency)}
          note={
            s.ordersMissingCost
              ? `Incomplète : coût fournisseur manquant sur ${s.ordersMissingCost} commande(s)`
              : "Ventes HT − remboursements HT − coûts fournisseurs"
          }
        />
      </div>
    </section>
  );
}

export default async function AdminDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const days = PERIODS.find((p) => String(p) === query.jours) ?? 30;
  const summary = summarizeSales(await getAdminSalesOrders(), { now: new Date(), days });

  return (
    <div className="space-y-10">
      <AdminPageHeader
        title="Tableau de bord"
        intro="Vos ventes, ce qu’il reste à faire, et une estimation de marge. Le CAD et l’USD sont toujours présentés séparément."
        actions={
          <nav aria-label="Période" className="flex rounded-full border border-border bg-white p-1 text-sm">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={{ pathname: "/admin", query: { jours: String(p) } }}
                aria-current={p === days ? "page" : undefined}
                className={cn("rounded-full px-3 py-1.5", p === days ? "bg-cocoa text-white" : "text-cocoa hover:bg-blush/60")}
              >
                {p === 365 ? "12 mois" : `${p} jours`}
              </Link>
            ))}
          </nav>
        }
      />

      <section aria-label="À faire" className="grid gap-3 sm:grid-cols-2">
        <Link
          href={{ pathname: "/admin/commandes", query: { filtre: "a_traiter" } }}
          className="group flex items-center gap-4 rounded-2xl border border-border bg-white p-4 transition-colors hover:border-rose/60"
        >
          <PackageSearch className="size-8 text-rose-deep" aria-hidden="true" />
          <span className="flex-1">
            <span className="block font-sans text-2xl font-semibold text-cocoa tabular-nums">{summary.pendingProcurement}</span>
            <span className="text-sm text-muted-foreground">Commande(s) payée(s) à passer ou à suivre chez le fournisseur</span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
        <Link
          href={{ pathname: "/admin/commandes", query: { filtre: "a_expedier" } }}
          className="group flex items-center gap-4 rounded-2xl border border-border bg-white p-4 transition-colors hover:border-rose/60"
        >
          <Truck className="size-8 text-rose-deep" aria-hidden="true" />
          <span className="flex-1">
            <span className="block font-sans text-2xl font-semibold text-cocoa tabular-nums">{summary.toShip}</span>
            <span className="text-sm text-muted-foreground">Commande(s) payée(s) pas encore expédiée(s)</span>
          </span>
          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </section>

      {summary.byCurrency.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">
          Aucune vente payée sur cette période. Les commandes apparaîtront ici dès que les paiements seront confirmés.
        </p>
      ) : (
        summary.byCurrency.map((s) => <CurrencyBlock key={s.currency} s={s} />)
      )}

      <aside className="flex gap-3 rounded-2xl bg-blush/40 p-4 text-sm text-cocoa">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          <strong>Ventes ≠ marge ≠ bénéfice.</strong> La marge brute estimée ne retire que les remboursements (part hors taxes)
          et les coûts fournisseurs saisis dans les commandes. Le bénéfice net dépend aussi des frais de paiement, de la
          publicité, des abonnements et de vos autres dépenses : il n’est pas calculé ici.
        </p>
      </aside>

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="top-products" className="rounded-3xl border border-border bg-white p-5">
          <h2 id="top-products" className="text-2xl text-cocoa">
            Produits les plus vendus
          </h2>
          {summary.topProducts.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Pas encore de ventes sur la période.</p>
          ) : (
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Produit</th>
                  <th className="py-2 text-right font-medium">Unités</th>
                  <th className="py-2 text-right font-medium">Ventes</th>
                </tr>
              </thead>
              <tbody>
                {summary.topProducts.map((p) => (
                  <tr key={p.key} className="border-b border-border/60 last:border-0">
                    <td className="py-2">{p.name}</td>
                    <td className="py-2 text-right tabular-nums">{p.units}</td>
                    <td className="py-2 text-right tabular-nums">
                      {(Object.entries(p.salesByCurrency) as [Currency, number][]).map(([c, v]) => money(v, c)).join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-labelledby="daily-sales" className="rounded-3xl border border-border bg-white p-5">
          <h2 id="daily-sales" className="text-2xl text-cocoa">
            Ventes par jour (hors taxes)
          </h2>
          {summary.daily.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Pas encore de ventes sur la période.</p>
          ) : (
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Jour</th>
                  <th className="py-2 text-right font-medium">Commandes</th>
                  <th className="py-2 text-right font-medium">CAD</th>
                  <th className="py-2 text-right font-medium">USD</th>
                </tr>
              </thead>
              <tbody>
                {summary.daily.map((d) => (
                  <tr key={d.date} className="border-b border-border/60 last:border-0">
                    <td className="py-2">{formatDate(`${d.date}T12:00:00Z`)}</td>
                    <td className="py-2 text-right tabular-nums">{d.orders}</td>
                    <td className="py-2 text-right tabular-nums">{d.salesByCurrency.CAD ? money(d.salesByCurrency.CAD, "CAD") : "—"}</td>
                    <td className="py-2 text-right tabular-nums">{d.salesByCurrency.USD ? money(d.salesByCurrency.USD, "USD") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
