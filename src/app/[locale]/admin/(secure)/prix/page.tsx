import { Search } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { TextInput } from "@/components/admin/fields";
import { centsToInput, StatusBadge } from "@/components/admin/labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { savePrices } from "@/server/actions/admin";
import { listAdminVariantPrices } from "@/server/admin/data";

export const metadata: Metadata = { title: "Prix" };

export default async function AdminPricesPage({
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
  const rows = await listAdminVariantPrices(q);

  return (
    <div>
      <AdminPageHeader
        title="Prix"
        intro="Modifiez rapidement les prix de chaque format. CAD et USD sont indépendants ; laissez une case vide pour ne pas vendre dans ce pays. Les commandes déjà passées gardent leur prix."
      />
      <form method="get" className="mb-6 flex flex-wrap gap-3">
        <label className="min-w-56 flex-1" htmlFor="price-search">
          <span className="sr-only">Rechercher</span>
          <TextInput id="price-search" name="q" defaultValue={q} placeholder="Produit, format ou SKU…" />
        </label>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          <Search aria-hidden="true" /> Filtrer
        </button>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-rose/40 bg-white/60 p-8 text-center text-sm text-muted-foreground">
          Aucun format trouvé.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-3xl border border-border bg-white">
          {rows.map((row) => (
            <li key={row.variantId} className="grid gap-3 px-4 py-4 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <Link
                  href={{ pathname: "/admin/produits/[id]", params: { id: row.productId } }}
                  className="font-medium text-cocoa hover:text-rose-deep"
                >
                  {row.productName}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {row.variantName} · {row.sku}
                  {row.isDemo ? " · démo" : ""}
                </p>
                <StatusBadge kind="publication" value={row.productStatus} className="mt-1" />
              </div>
              <ActionForm action={savePrices} submitLabel="Enregistrer" size="sm" variant="outline" inlineSubmit>
                <input type="hidden" name="variantId" value={row.variantId} />
                <label className="text-xs text-muted-foreground" htmlFor={`ca-${row.variantId}`}>
                  CAD
                  <TextInput
                    id={`ca-${row.variantId}`}
                    name="priceCa"
                    defaultValue={centsToInput(row.prices.CA)}
                    inputMode="decimal"
                    placeholder="—"
                    className="mt-1 w-28 text-right"
                  />
                </label>
                <label className="text-xs text-muted-foreground" htmlFor={`us-${row.variantId}`}>
                  USD
                  <TextInput
                    id={`us-${row.variantId}`}
                    name="priceUs"
                    defaultValue={centsToInput(row.prices.US)}
                    inputMode="decimal"
                    placeholder="—"
                    className="mt-1 w-28 text-right"
                  />
                </label>
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
