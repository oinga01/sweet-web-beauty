import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { formatDateTime } from "@/components/admin/labels";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Currency, Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { listTransactions } from "@/server/admin/data-payments";

export const metadata: Metadata = { title: "Transactions" };

const STATUS: Record<string, string> = {
  pending: "En attente",
  succeeded: "Réussi",
  failed: "Échoué",
  cancelled: "Abandonné",
  partially_refunded: "Partiellement remboursé",
  refunded: "Remboursé",
};
const VIEWS = { paiements: "Paiements", remboursements: "Remboursements" } as const;
type View = keyof typeof VIEWS;

export default async function AdminTransactionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const view: View = query.vue === "remboursements" ? "remboursements" : "paiements";
  const status = typeof query.statut === "string" && query.statut in STATUS ? query.statut : undefined;
  const rows = await listTransactions(view, status);

  const totals = new Map<Currency, number>();
  for (const row of rows) {
    const counted = view === "paiements" ? ["succeeded", "partially_refunded", "refunded"].includes(row.status) : row.status === "succeeded";
    if (counted) totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.amountCents);
  }
  const hasTest = rows.some((row) => !row.livemode);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Transactions"
        intro="Historique de tous les paiements et remboursements Stripe. Les numéros de carte ne passent jamais par Sweet Web Beauty : seul Stripe les connaît."
      />
      <nav aria-label="Type de transaction" className="flex flex-wrap gap-2">
        {(Object.keys(VIEWS) as View[]).map((key) => (
          <Link
            key={key}
            href={{ pathname: "/admin/transactions", query: { vue: key } }}
            aria-current={view === key ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              view === key ? "border-cocoa bg-cocoa text-white" : "border-input bg-white text-cocoa hover:bg-blush/60",
            )}
          >
            {VIEWS[key]}
          </Link>
        ))}
      </nav>

      <div className="grid gap-3 sm:grid-cols-2">
        {(["CAD", "USD"] as const).map((currency) => (
          <div key={currency} className="rounded-2xl border border-border bg-white p-4">
            <p className="text-xs font-semibold tracking-wide text-cocoa uppercase">
              {view === "paiements" ? "Encaissé" : "Remboursé"} en {currency}
            </p>
            <p className="mt-1 text-3xl text-cocoa tabular-nums">{formatMoney(totals.get(currency) ?? 0, currency, "fr")}</p>
          </div>
        ))}
      </div>
      {hasTest ? <p className="text-xs text-muted-foreground">Inclut des transactions de test (aucun argent réel).</p> : null}

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucune transaction.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Commande</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 text-right font-medium">Montant</th>
                <th className="px-4 py-3 font-medium">{view === "paiements" ? "Référence Stripe" : "Motif"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDateTime(row.createdAt)}
                    {row.livemode ? "" : <span className="ml-1 text-xs text-muted-foreground">· test</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/commandes/[id]", params: { id: row.orderId } }} className="font-medium text-cocoa hover:text-rose-deep">
                      {row.orderNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{STATUS[row.status] ?? row.status}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {view === "remboursements" ? "−" : ""}
                    {formatMoney(row.amountCents, row.currency, "fr")}
                  </td>
                  <td className="max-w-64 truncate px-4 py-3 text-xs text-muted-foreground" title={(view === "paiements" ? row.reference : row.label) ?? ""}>
                    {(view === "paiements" ? row.reference : row.label) ?? "—"}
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
