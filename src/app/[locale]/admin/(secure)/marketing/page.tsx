import { Download } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Section } from "@/components/admin/fields";
import { formatDate, StatusBadge } from "@/components/admin/labels";
import { PromotionFields } from "@/components/admin/promotion-fields";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { cn } from "@/lib/utils";
import { deletePromotion, savePromotion, unsubscribeSubscriber } from "@/server/actions/admin-marketing";
import {
  listAdminCategoriesFull,
  listAdminPromotions,
  listNewsletterSubscribers,
  listProductOptions,
  type AdminPromotion,
} from "@/server/admin/data-extra";

export const metadata: Metadata = { title: "Marketing" };

function promotionState(p: AdminPromotion, now: Date) {
  if (!p.isActive) return "disabled";
  if (p.usageLimit !== null && p.usageCount >= p.usageLimit) return "exhausted";
  if (new Date(p.startsAt) > now) return "scheduled";
  if (p.endsAt && new Date(p.endsAt) <= now) return "ended";
  return "running";
}

function promotionSummary(p: AdminPromotion) {
  const value =
    p.kind === "percentage"
      ? `${String((p.percentOffBps ?? 0) / 100).replace(".", ",")} %`
      : p.kind === "fixed_amount" && p.amountCurrency
        ? formatMoney(p.amountOffCents ?? 0, p.amountCurrency, "fr")
        : "Livraison gratuite";
  const scope =
    p.scope === "all" ? "tout le catalogue" : p.scope === "category" ? `${p.targetCategoryIds.length} catégorie(s)` : `${p.targetProductIds.length} produit(s)`;
  const markets = p.markets.map((m) => (m === "CA" ? "Canada" : "États-Unis")).join(" et ");
  return `${value} · ${scope} · ${markets}`;
}

const FILTERS = [
  { value: "", label: "Toutes" },
  { value: "subscribed", label: "Inscrites" },
  { value: "pending", label: "À confirmer" },
  { value: "unsubscribed", label: "Désinscrites" },
] as const;

export default async function AdminMarketingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const statut = typeof query.statut === "string" && FILTERS.some((f) => f.value === query.statut) ? query.statut : "";
  const [promotions, subscribers, products, categories] = await Promise.all([
    listAdminPromotions(),
    listNewsletterSubscribers(),
    listProductOptions(),
    listAdminCategoriesFull(),
  ]);
  const categoryOptions = categories.map((c) => ({ id: c.id, name: c.parentId ? `— ${c.nameFr}` : c.nameFr }));
  const now = new Date();
  const counts = {
    subscribed: subscribers.filter((s) => s.status === "subscribed").length,
    pending: subscribers.filter((s) => s.status === "pending").length,
    unsubscribed: subscribers.filter((s) => s.status === "unsubscribed").length,
  };
  const shown = statut ? subscribers.filter((s) => s.status === statut) : subscribers;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Marketing"
        intro="Promotions réelles et datées, codes de réduction et infolettre. Aucun faux prix barré, aucune fausse urgence : la boutique n’affiche que ce qui est vrai."
      />

      <Section
        id="promotions"
        title="Promotions et codes de réduction"
        description="Une seule promotion s’applique par commande : le code saisi par la cliente, sinon la meilleure promotion automatique. Les codes ne sont jamais affichés publiquement."
      >
        {promotions.length === 0 ? (
          <p className="mb-5 text-sm text-muted-foreground">Aucune promotion pour l’instant.</p>
        ) : (
          <ul className="mb-6 space-y-3">
            {promotions.map((p) => (
              <li key={p.id}>
                <details className="rounded-2xl border border-border bg-white">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0">
                      <span className="font-medium text-cocoa">{p.name}</span>
                      {p.code ? (
                        <code className="ml-2 rounded-md bg-blush/60 px-2 py-0.5 text-xs text-cocoa">{p.code}</code>
                      ) : (
                        <span className="ml-2 text-xs text-muted-foreground">automatique</span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {promotionSummary(p)} · du {formatDate(p.startsAt)}
                        {p.endsAt ? ` au ${formatDate(p.endsAt)}` : ", sans fin"} · utilisée {p.usageCount} fois
                        {p.usageLimit ? ` sur ${p.usageLimit}` : ""}
                      </span>
                    </span>
                    <StatusBadge kind="promotion" value={promotionState(p, now)} />
                  </summary>
                  <div className="space-y-2 border-t border-border px-4 py-4">
                    <ActionForm action={savePromotion} submitLabel="Enregistrer la promotion">
                      <PromotionFields promotion={p} prefix={`p-${p.id}`} products={products} categories={categoryOptions} />
                    </ActionForm>
                    <ActionForm
                      action={deletePromotion}
                      submitLabel="Supprimer"
                      variant="ghost"
                      size="sm"
                      confirmMessage={`Supprimer définitivement la promotion « ${p.name} » ?`}
                    >
                      <input type="hidden" name="promotionId" value={p.id} />
                    </ActionForm>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-2xl border border-dashed border-rose/50 bg-blush/20 p-4">
          <p className="mb-4 font-medium text-cocoa">Créer une promotion</p>
          <ActionForm action={savePromotion} submitLabel="Créer la promotion" resetOnSuccess>
            <PromotionFields prefix="new-promo" products={products} categories={categoryOptions} />
          </ActionForm>
        </div>
      </Section>

      <Section
        id="infolettre"
        title="Infolettre"
        description="LCAP / CASL : n’envoyez des courriels marketing qu’aux adresses « Inscrite » (consentement confirmé). Une demande « À confirmer » attend le courriel de confirmation."
      >
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          {(
            [
              ["subscribed", "Inscrites"],
              ["pending", "À confirmer"],
              ["unsubscribed", "Désinscrites"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-2xl border border-border p-4">
              <p className="text-xs font-semibold tracking-wide text-cocoa uppercase">{label}</p>
              <p className="mt-1 text-3xl text-cocoa tabular-nums">{counts[key]}</p>
            </div>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Filtrer les abonnées" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Link
                key={f.value || "all"}
                href={f.value ? { pathname: "/admin/marketing", query: { statut: f.value } } : "/admin/marketing"}
                aria-current={statut === f.value ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm",
                  statut === f.value ? "border-cocoa bg-cocoa text-white" : "border-input bg-white text-cocoa hover:bg-blush/60",
                )}
              >
                {f.label}
              </Link>
            ))}
          </nav>
          <a href="/api/admin/export/newsletter" className={buttonVariants({ variant: "outline", size: "sm" })} download>
            <Download aria-hidden="true" /> Exporter (CSV)
          </a>
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune adresse dans cette liste.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Courriel</th>
                  <th className="py-2 pr-4 font-medium">Langue</th>
                  <th className="py-2 pr-4 font-medium">Statut</th>
                  <th className="py-2 pr-4 font-medium">Demande</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => (
                  <tr key={s.email} className="border-b border-border/60 last:border-0">
                    <td className="max-w-72 truncate py-2 pr-4" title={s.email}>
                      {s.email}
                    </td>
                    <td className="py-2 pr-4 uppercase">{s.locale}</td>
                    <td className="py-2 pr-4">
                      <StatusBadge kind="subscription" value={s.status} />
                    </td>
                    <td className="py-2 pr-4">{formatDate(s.createdAt)}</td>
                    <td className="py-2 text-right">
                      {s.status !== "unsubscribed" ? (
                        <ActionForm
                          action={unsubscribeSubscriber}
                          submitLabel="Désinscrire"
                          variant="ghost"
                          size="sm"
                          inlineSubmit
                          confirmMessage={`Désinscrire ${s.email} ? Elle ne recevra plus aucun courriel marketing.`}
                        >
                          <input type="hidden" name="email" value={s.email} />
                          <input type="hidden" name="locale" value={s.locale} />
                        </ActionForm>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
