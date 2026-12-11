import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { formatDateTime, PO_STATUS } from "@/components/admin/labels";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { listPurchaseOrders } from "@/server/admin/data-purchase-orders";

export const metadata: Metadata = { title: "Bons de commande" };

const FILTERS = ["", "draft", "sent", "confirmed", "problem", "shipped", "cancelled"] as const;

export default async function AdminPurchaseOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const status = typeof query.statut === "string" && (FILTERS as readonly string[]).includes(query.statut) ? query.statut : "";
  const rows = await listPurchaseOrders(status || undefined);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Bons de commande"
        intro="Commandes passées à vos fournisseurs (dropshipping). Ils se préparent depuis chaque commande payée ; rien ne part au fournisseur sans votre validation."
      />
      <nav aria-label="Filtrer par statut" className="flex flex-wrap gap-2">
        {FILTERS.map((value) => (
          <Link
            key={value || "all"}
            href={value ? { pathname: "/admin/bons-de-commande", query: { statut: value } } : "/admin/bons-de-commande"}
            aria-current={status === value ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              status === value ? "border-cocoa bg-cocoa text-white" : "border-input bg-white text-cocoa hover:bg-blush/60",
            )}
          >
            {value ? PO_STATUS[value] : "Tous"}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucun bon de commande.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Bon</th>
                <th className="px-4 py-3 font-medium">Fournisseur</th>
                <th className="px-4 py-3 font-medium">Commande</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 text-right font-medium">Coût</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((po) => (
                <tr key={po.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3">
                    <a href={`/api/admin/purchase-orders/${po.id}/pdf`} target="_blank" rel="noopener" className="font-medium text-cocoa hover:text-rose-deep">
                      {po.poNumber}
                    </a>
                    <p className="text-xs text-muted-foreground">{formatDateTime(po.sentAt ?? po.createdAt)}</p>
                  </td>
                  <td className="px-4 py-3">{po.supplierName}</td>
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/commandes/[id]", params: { id: po.orderId } }} className="text-cocoa underline-offset-4 hover:underline">
                      {po.orderNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{PO_STATUS[po.status] ?? po.status}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {po.totalCostCents === null ? "—" : `${(po.totalCostCents / 100).toFixed(2).replace(".", ",")} ${po.costCurrency ?? ""}`}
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
