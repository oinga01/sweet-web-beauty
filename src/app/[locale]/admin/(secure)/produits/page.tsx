import { FileUp, Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { SelectInput, TextInput } from "@/components/admin/fields";
import { formatDate, StatusBadge } from "@/components/admin/labels";
import { ProductThumb } from "@/components/admin/product-thumb";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { listAdminProducts } from "@/server/admin/data";

export const metadata: Metadata = { title: "Produits" };

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminProductsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q : "";
  const status = typeof query.statut === "string" ? query.statut : "";
  const products = await listAdminProducts({ q, status });

  return (
    <div>
      <AdminPageHeader
        title="Produits"
        intro="Ajoutez, modifiez, publiez ou archivez vos produits. Un produit n’est achetable que s’il est publié, approuvé pour le pays, avec un prix et un fournisseur actif."
        actions={
          <>
            <Link href="/admin/produits/import" className={buttonVariants({ variant: "outline" })}>
              <FileUp aria-hidden="true" /> Importer / exporter (CSV)
            </Link>
            <Link href="/admin/produits/nouveau" className={buttonVariants()}>
              <Plus aria-hidden="true" /> Nouveau produit
            </Link>
          </>
        }
      />
      {query.supprime === "1" ? (
        <p role="status" className="mb-6 rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          Produit supprimé définitivement.
        </p>
      ) : null}
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1" htmlFor="product-search">
          <span className="sr-only">Rechercher</span>
          <TextInput id="product-search" name="q" defaultValue={q} placeholder="Nom ou adresse du produit…" />
        </label>
        <label htmlFor="product-status">
          <span className="sr-only">Statut</span>
          <SelectInput id="product-status" name="statut" defaultValue={status} className="w-44">
            <option value="">Tous les statuts</option>
            <option value="draft">Brouillons</option>
            <option value="published">Publiés</option>
            <option value="archived">Archivés</option>
          </SelectInput>
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          <Search aria-hidden="true" /> Filtrer
        </button>
      </form>

      {products.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">
          Aucun produit ne correspond. Créez votre premier produit avec le bouton « Nouveau produit ».
        </p>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-border bg-white">
          <table className="w-full min-w-[56rem] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-3 font-medium">Produit</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 text-right font-medium">Prix CAD</th>
                <th className="px-4 py-3 text-right font-medium">Prix USD</th>
                <th className="px-4 py-3 font-medium">Conformité CA / US</th>
                <th className="px-4 py-3 font-medium">Modifié</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className="border-b border-border/60 last:border-0 hover:bg-cream">
                  <td className="px-4 py-3">
                    <Link href={{ pathname: "/admin/produits/[id]", params: { id: p.id } }} className="flex items-center gap-3">
                      <ProductThumb url={p.image} alt="" uid={`list-${p.id}`} />
                      <span>
                        <span className="block font-medium text-cocoa hover:text-rose-deep">{p.nameFr}</span>
                        <span className="text-xs text-muted-foreground">
                          {p.brandName} · {p.variantCount} format(s){p.isDemo ? " · démo" : ""}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge kind="publication" value={p.status} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.priceCa === null ? "—" : formatMoney(p.priceCa, "CAD", "fr")}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{p.priceUs === null ? "—" : formatMoney(p.priceUs, "USD", "fr")}</td>
                  <td className="space-x-1 px-4 py-3">
                    <StatusBadge kind="compliance" value={p.approvals.CA ?? "not_verified"} />
                    <StatusBadge kind="compliance" value={p.approvals.US ?? "not_verified"} />
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
