import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Section } from "@/components/admin/fields";
import { StatusBadge } from "@/components/admin/labels";
import { SupplierFields } from "@/components/admin/supplier-fields";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { saveSupplier } from "@/server/actions/admin-suppliers";
import { listAdminSuppliers } from "@/server/admin/data-extra";

export const metadata: Metadata = { title: "Fournisseurs" };

const COUNTRY_NAMES: Record<string, string> = { CA: "Canada", US: "États-Unis" };

export default async function AdminSuppliersPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const suppliers = await listAdminSuppliers();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Fournisseurs"
        intro="Vos partenaires dropshipping : coordonnées, délais, conditions et produits fournis. Un format n’est vendable que s’il a un fournisseur actif qui livre le pays de la cliente."
      />

      {suppliers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">
          Aucun fournisseur pour l’instant. Ajoutez le premier avec le formulaire ci-dessous.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Fournisseur</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium">Livre</th>
                <th className="px-4 py-3 text-right font-medium">Formats fournis</th>
                <th className="px-4 py-3 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/fournisseurs/[id]", params: { id: s.id } }} className="font-medium text-cocoa hover:text-rose-deep">
                      {s.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {[s.city, s.country].filter(Boolean).join(", ")} · facture en {s.billingCurrency}
                    </p>
                  </td>
                  <td className="max-w-56 truncate px-4 py-3" title={s.email}>
                    {s.email || <span className="text-muted-foreground">—</span>}
                    {s.phone ? <p className="text-xs text-muted-foreground">{s.phone}</p> : null}
                  </td>
                  <td className="px-4 py-3">
                    {s.servedCountries.length ? s.servedCountries.map((c) => COUNTRY_NAMES[c] ?? c).join(", ") : <span className="text-muted-foreground">À préciser</span>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{s.productCount}</td>
                  <td className="px-4 py-3">
                    <StatusBadge kind="supplier" value={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Section
        id="nouveau-fournisseur"
        title="Ajouter un fournisseur"
        description="Créé « Inactif » par défaut : activez-le quand l’accord commercial et les documents de conformité sont réunis."
      >
        <ActionForm action={saveSupplier} submitLabel="Ajouter le fournisseur">
          <input type="hidden" name="locale" value={locale} />
          <SupplierFields prefix="new" />
        </ActionForm>
      </Section>
    </div>
  );
}
