import { Search } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { TextInput } from "@/components/admin/fields";
import { formatDateTime, StatusBadge } from "@/components/admin/labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { listAdminOrders, ORDER_FILTERS, type OrderFilter } from "@/server/admin/data";

export const metadata: Metadata = { title: "Commandes" };

export default async function AdminOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q : "";
  const filter = (Object.keys(ORDER_FILTERS) as OrderFilter[]).find((key) => key === query.filtre) ?? "toutes";
  const orders = await listAdminOrders({ q, filter });

  return (
    <div>
      <AdminPageHeader
        title="Commandes"
        intro="Une commande n’est payée que lorsque le prestataire de paiement l’a confirmée. Le statut de paiement ne se modifie jamais à la main."
      />
      <nav aria-label="Filtres" className="mb-4 flex flex-wrap gap-2">
        {(Object.entries(ORDER_FILTERS) as [OrderFilter, string][]).map(([key, label]) => (
          <Link
            key={key}
            href={{ pathname: "/admin/commandes", query: key === "toutes" ? {} : { filtre: key } }}
            aria-current={key === filter ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              key === filter ? "border-cocoa bg-cocoa text-white" : "border-border bg-white text-cocoa hover:bg-blush/50",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      <form method="get" className="mb-6 flex flex-wrap gap-3">
        {filter !== "toutes" ? <input type="hidden" name="filtre" value={filter} /> : null}
        <label className="min-w-56 flex-1" htmlFor="order-search">
          <span className="sr-only">Rechercher</span>
          <TextInput id="order-search" name="q" defaultValue={q} placeholder="Numéro (SWB-…) ou courriel…" />
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          <Search aria-hidden="true" /> Rechercher
        </button>
      </form>

      {orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">
          Aucune commande pour ce filtre.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[48rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Commande</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 text-right font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Paiement</th>
                <th className="px-4 py-3 font-medium">Fournisseur</th>
                <th className="px-4 py-3 font-medium">Livraison</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/commandes/[id]", params: { id: o.id } }} className="font-medium text-cocoa hover:text-rose-deep">
                      {o.orderNumber}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(o.placedAt)}
                      {o.livemode ? "" : " · test"}
                    </p>
                  </td>
                  <td className="max-w-48 truncate px-4 py-3" title={o.email}>
                    {o.email}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(o.totalCents, o.currency, "fr")}</td>
                  <td className="px-4 py-3">
                    <StatusBadge kind="payment" value={o.paymentStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge kind="procurement" value={o.procurementStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge kind="fulfillment" value={o.fulfillmentStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
