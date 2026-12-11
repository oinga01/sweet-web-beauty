import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { formatDate, formatDateTime } from "@/components/admin/labels";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { PRIVACY_KIND, PRIVACY_STATUS } from "@/components/admin/privacy-labels";
import { listPrivacyRequests } from "@/server/admin/data-privacy";

export const metadata: Metadata = { title: "Données personnelles" };

export default async function AdminPrivacyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const view = query.vue === "toutes" ? "all" : "open";
  const rows = await listPrivacyRequests(view);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Données personnelles"
        intro="Demandes d'accès, de copie, de correction, de suppression ou de retrait du consentement (LPRPDE, Loi 25, lois des États). Réponse obligatoire sous 30 jours. Chaque action est consignée."
      />
      <nav aria-label="Filtrer" className="flex flex-wrap gap-2">
        {(
          [
            ["open", "À traiter", "/admin/donnees-personnelles"],
            ["all", "Toutes", { pathname: "/admin/donnees-personnelles", query: { vue: "toutes" } }],
          ] as const
        ).map(([key, label, href]) => (
          <Link
            key={key}
            href={href}
            aria-current={view === key ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1.5 text-sm", view === key ? "border-cocoa bg-cocoa text-white" : "border-input bg-white text-cocoa hover:bg-blush/60")}
          >
            {label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">Aucune demande.</p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Demande</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium">Échéance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const late = r.late;
                return (
                  <tr key={r.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                    <td className="px-4 py-3">
                      <Link href={{ pathname: "/admin/donnees-personnelles/[id]", params: { id: r.id } }} className="font-medium text-cocoa hover:text-rose-deep">
                        {r.reference}
                      </Link>
                      <p className="max-w-56 truncate text-xs text-muted-foreground">
                        {r.email} · {formatDateTime(r.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">{PRIVACY_KIND[r.kind] ?? r.kind}</td>
                    <td className="px-4 py-3">{PRIVACY_STATUS[r.status] ?? r.status}</td>
                    <td className={cn("px-4 py-3", late && "font-medium text-red-800")}>
                      {formatDate(r.dueAt)}
                      {late ? " · en retard" : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
