import { Download, Search } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { TextInput } from "@/components/admin/fields";
import { formatDate } from "@/components/admin/labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Currency, Locale } from "@/lib/domain/types";
import { listAdminCustomers } from "@/server/admin/data-extra";

export const metadata: Metadata = { title: "Clientes" };

function spent(byCurrency: Partial<Record<Currency, number>>) {
  const parts = (Object.entries(byCurrency) as [Currency, number][]).filter(([, cents]) => cents > 0);
  return parts.length ? parts.map(([currency, cents]) => formatMoney(cents, currency, "fr")).join(" · ") : "—";
}

export default async function AdminCustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.slice(0, 60) : "";
  const customers = await listAdminCustomers(q);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Clientes"
        intro="Comptes clientes et achats sans compte, regroupés par courriel. Ces données personnelles ne servent qu’à traiter les commandes et le service client."
        actions={
          <a href="/api/admin/export/clientes" className={buttonVariants({ variant: "outline", size: "sm" })} download>
            <Download aria-hidden="true" /> Exporter (CSV)
          </a>
        }
      />

      <form role="search" className="flex flex-wrap items-end gap-3">
        <label htmlFor="customer-search" className="min-w-64 flex-1 space-y-1.5">
          <span className="text-xs font-semibold tracking-wide text-cocoa uppercase">Rechercher</span>
          <TextInput id="customer-search" name="q" defaultValue={q} placeholder="Nom ou courriel…" />
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          <Search aria-hidden="true" /> Rechercher
        </button>
      </form>

      {customers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">
          {q ? "Aucune cliente ne correspond à cette recherche." : "Aucune cliente pour l’instant."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[46rem] text-sm">
            <caption className="sr-only">{customers.length} clientes</caption>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 text-right font-medium">Commandes payées</th>
                <th className="px-4 py-3 text-right font-medium">Total dépensé</th>
                <th className="px-4 py-3 font-medium">Dernière commande</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.key} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="max-w-72 px-4 py-3">
                    <Link
                      href={{ pathname: "/admin/clientes/[key]", params: { key: c.key } }}
                      className="block truncate font-medium text-cocoa hover:text-rose-deep"
                      title={c.email}
                    >
                      {c.name || c.email}
                    </Link>
                    {c.name ? (
                      <p className="truncate text-xs text-muted-foreground" title={c.email}>
                        {c.email}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{c.registered ? "Compte" : "Sans compte"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {c.paidOrders}
                    {c.orders > c.paidOrders ? <span className="text-xs text-muted-foreground"> / {c.orders}</span> : null}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{spent(c.spentByCurrency)}</td>
                  <td className="px-4 py-3">{c.lastOrderAt ? formatDate(c.lastOrderAt) : <span className="text-muted-foreground">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Montants nets des remboursements, par devise (CAD et USD ne sont jamais additionnés). « / n » : commandes non payées incluses.
      </p>
    </div>
  );
}
