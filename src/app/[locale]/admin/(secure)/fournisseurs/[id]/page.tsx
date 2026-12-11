import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput } from "@/components/admin/fields";
import { StatusBadge } from "@/components/admin/labels";
import { SupplierFields, SupplierLinkFields, SupplierLinkRow } from "@/components/admin/supplier-fields";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { saveSupplier, saveSupplierLink } from "@/server/actions/admin-suppliers";
import { getAdminSupplier, listSupplierLinksForSupplier, listVariantOptions } from "@/server/admin/data-extra";

export const metadata: Metadata = { title: "Fournisseur" };

export default async function AdminSupplierPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [supplier, query] = await Promise.all([getAdminSupplier(id), searchParams]);
  if (!supplier) notFound();
  const [links, variants] = await Promise.all([listSupplierLinksForSupplier(supplier.id), listVariantOptions()]);
  const unlinked = variants.filter((v) => !links.some((l) => l.variantId === v.id));

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={supplier.name}
        intro={[supplier.email, supplier.phone].filter(Boolean).join(" · ") || "Coordonnées à compléter"}
        actions={
          <Link href="/admin/fournisseurs" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Tous les fournisseurs
          </Link>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="supplier" value={supplier.status} />
        {query.cree === "1" ? (
          <span role="status" className="text-sm text-emerald-800">
            Fournisseur créé. Associez-lui maintenant les formats qu’il vous fournit.
          </span>
        ) : null}
      </div>

      <Section
        id="produits-fournis"
        title="Produits fournis"
        description="Chaque format vendu en dropshipping doit être associé à un fournisseur, avec son coût d’achat. Le fournisseur « principal » est celui à qui transmettre les commandes."
      >
        {links.length === 0 ? (
          <p className="mb-4 text-sm text-muted-foreground">Aucun format associé pour l’instant.</p>
        ) : (
          <ul className="mb-5 space-y-2">
            {links.map((link) => (
              <li key={link.id}>
                <SupplierLinkRow
                  link={link}
                  title={
                    <>
                      <Link
                        href={{ pathname: "/admin/produits/[id]", params: { id: link.productId } }}
                        className="font-medium text-cocoa hover:text-rose-deep"
                      >
                        {link.productName}
                      </Link>
                      <span className="text-sm text-muted-foreground">
                        {" "}
                        — {link.variantName} · {link.sku}
                        {link.supplierSku ? ` · réf. ${link.supplierSku}` : ""}
                      </span>
                    </>
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {unlinked.length ? (
          <div className="rounded-2xl border border-dashed border-rose/50 bg-blush/20 p-4">
            <p className="mb-3 font-medium text-cocoa">Associer un format</p>
            <ActionForm action={saveSupplierLink} submitLabel="Associer ce format" resetOnSuccess>
              <input type="hidden" name="supplierId" value={supplier.id} />
              <Field label="Produit et format" htmlFor="link-variant">
                <SelectInput id="link-variant" name="variantId" required>
                  {unlinked.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <SupplierLinkFields prefix="new-link" defaultCurrency={supplier.billingCurrency || "CAD"} />
            </ActionForm>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Tous les formats du catalogue sont déjà associés à ce fournisseur.</p>
        )}
      </Section>

      <Section id="coordonnees" title="Coordonnées et conditions">
        <ActionForm action={saveSupplier} submitLabel="Enregistrer le fournisseur">
          <input type="hidden" name="locale" value={locale} />
          <SupplierFields supplier={supplier} prefix="s" />
        </ActionForm>
      </Section>
    </div>
  );
}
