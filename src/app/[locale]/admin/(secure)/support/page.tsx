import { AlertTriangle } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { formatDateTime } from "@/components/admin/labels";
import { SUPPORT_CATEGORY, SUPPORT_STATUS } from "@/components/admin/support-labels";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { listSupportRequests } from "@/server/admin/data-support";

export const metadata: Metadata = { title: "Support" };

const FILTERS = [
  { key: "active", label: "À traiter" },
  { key: "urgent", label: "Urgentes" },
  { key: "resolved", label: "Résolues" },
  { key: "closed", label: "Closes" },
  { key: "all", label: "Toutes" },
] as const;

export default async function AdminSupportPage({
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
  const rows = await listSupportRequests(
    filter === "urgent" ? { status: "active", urgent: true } : filter === "all" ? {} : { status: filter },
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Support"
        intro="Demandes des clientes (formulaire de contact et espace client). Une demande qui parle de réaction cutanée, de réclamation ou de paiement est marquée urgente et vous est signalée par courriel."
      />
      <nav aria-label="Filtrer" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={{ pathname: "/admin/support", query: { vue: f.key } }}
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
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucune demande.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Demande</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">Sujet</th>
                <th className="px-4 py-3 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/support/[id]", params: { id: r.id } }} className="font-medium text-cocoa hover:text-rose-deep">
                      {r.reference}
                    </Link>
                    <p className="text-xs text-muted-foreground">{formatDateTime(r.lastMessageAt)}</p>
                  </td>
                  <td className="max-w-56 truncate px-4 py-3" title={r.email}>
                    {r.name}
                    <p className="truncate text-xs text-muted-foreground">{r.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    {r.priority === "urgent" ? (
                      <span className="mr-2 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-900">
                        <AlertTriangle className="size-3" aria-hidden="true" /> Urgent
                      </span>
                    ) : null}
                    {r.subject}
                    <p className="text-xs text-muted-foreground">{SUPPORT_CATEGORY[r.category] ?? r.category}</p>
                  </td>
                  <td className="px-4 py-3">{SUPPORT_STATUS[r.status] ?? r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
