import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Link } from "@/i18n/navigation";
import { marginsByProduct } from "@/lib/domain/margins";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { getAdminSalesOrders } from "@/server/admin/data";

export const metadata: Metadata = { title: "Marges" };

const PERIODS = [30, 90, 365] as const;

export default async function AdminMarginsPage({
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
  const rows = marginsByProduct(await getAdminSalesOrders(), { now: new Date(), days });

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Marges"
        intro="Marge brute estimée par produit : ventes hors taxes (après réductions et remboursements, hors livraison) moins les coûts fournisseurs enregistrés. Les frais Stripe, la publicité et les autres dépenses ne sont pas inclus. CAD et USD sont présentés séparément."
      />
      <nav aria-label="Période" className="flex flex-wrap gap-2">
        {PERIODS.map((period) => (
          <Link
            key={period}
            href={{ pathname: "/admin/marges", query: { jours: String(period) } }}
            aria-current={days === period ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              days === period ? "border-cocoa bg-cocoa text-white" : "border-input bg-white text-cocoa hover:bg-blush/60",
            )}
          >
            {period} jours
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucune vente payée sur la période.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[48rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Produit</th>
                <th className="px-4 py-3 text-right font-medium">Unités</th>
                <th className="px-4 py-3 text-right font-medium">Ventes HT</th>
                <th className="px-4 py-3 text-right font-medium">Coûts</th>
                <th className="px-4 py-3 text-right font-medium">Marge</th>
                <th className="px-4 py-3 text-right font-medium">Taux</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3">
                    {row.name} <span className="text-xs text-muted-foreground">· {row.currency}</span>
                    {row.unitsWithoutCost ? <p className="text-xs text-amber-800">{row.unitsWithoutCost} unité(s) sans coût connu : marge surestimée</p> : null}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{row.units}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(row.revenueCents, row.currency, "fr")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(row.costCents, row.currency, "fr")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(row.marginCents, row.currency, "fr")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{row.rate === null ? "—" : `${Math.round(row.rate * 100)} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
