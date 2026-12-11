import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { formatDateTime } from "@/components/admin/labels";
import { RETURN_REASON, RETURN_STATUS } from "@/components/admin/support-labels";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { listReturns } from "@/server/admin/data-support";

export const metadata: Metadata = { title: "Retours" };

const FILTERS = [
  { key: "active", label: "En cours" },
  { key: "requested", label: "Nouveaux" },
  { key: "refunded", label: "Remboursés" },
  { key: "rejected", label: "Refusés" },
  { key: "all", label: "Tous" },
] as const;

export default async function AdminReturnsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const filter = FILTERS.find((f) => f.key === query.vue)?.key ?? "active";
  const rows = await listReturns(filter === "all" ? undefined : filter);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Retours"
        intro="Demandes de retour des clientes. Acceptez ou refusez avec un message, marquez la réception, puis remboursez : le retour passe automatiquement à « Remboursé »."
      />
      <nav aria-label="Filtrer" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={{ pathname: "/admin/retours", query: { vue: f.key } }}
            aria-current={filter === f.key ? "page" : undefined}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm",
              filter === f.key ? "border-cocoa bg-cocoa text-white" : "border-input bg-white text-cocoa hover:bg-blush/60",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucun retour.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Demande</th>
                <th className="px-4 py-3 font-medium">Commande</th>
                <th className="px-4 py-3 font-medium">Motif</th>
                <th className="px-4 py-3 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/retours/[id]", params: { id: r.id } }} className="font-medium text-cocoa hover:text-rose-deep">
                      {formatDateTime(r.createdAt)}
                    </Link>
                    <p className="max-w-56 truncate text-xs text-muted-foreground">{r.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    {r.orderNumber} · {r.itemCount} article(s)
                  </td>
                  <td className="px-4 py-3">{RETURN_REASON[r.reason] ?? r.reason}</td>
                  <td className="px-4 py-3">{RETURN_STATUS[r.status] ?? r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
