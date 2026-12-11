import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea, TextInput } from "@/components/admin/fields";
import { centsToInput, formatDateTime } from "@/components/admin/labels";
import { RETURN_NEXT, RETURN_REASON, RETURN_STATUS } from "@/components/admin/support-labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { refundOrder } from "@/server/actions/admin-payments";
import { decideReturn } from "@/server/actions/admin-support";
import { getAdminOrderPayments } from "@/server/admin/data-payments";
import { getReturn } from "@/server/admin/data-support";

export const metadata: Metadata = { title: "Retour" };

export default async function AdminReturnPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const ret = await getReturn(id);
  if (!ret) notFound();
  const payments = await getAdminOrderPayments(ret.orderId);
  const env = getEnv();
  const paymentsReady = env.payments.mode !== "disabled" && env.supabase.serviceConfigured;
  const next = RETURN_NEXT[ret.status] ?? [];
  const money = (cents: number) => formatMoney(cents, ret.currency, "fr");
  const refundSuggestion = Math.min(ret.suggestedRefundCents, payments.refundableCents);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={`Retour · commande ${ret.orderNumber}`}
        intro={`${ret.email} · demandé le ${formatDateTime(ret.createdAt)} · ${RETURN_REASON[ret.reason] ?? ret.reason}`}
        actions={
          <>
            <Link href={{ pathname: "/admin/commandes/[id]", params: { id: ret.orderId } }} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Voir la commande
            </Link>
            <Link href="/admin/retours" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Tous les retours
            </Link>
          </>
        }
      />
      <p className="text-sm">
        Statut : <strong>{RETURN_STATUS[ret.status] ?? ret.status}</strong>
        {ret.decidedAt ? ` · décidé le ${formatDateTime(ret.decidedAt)}` : ""}
      </p>

      <Section id="articles" title="Articles retournés">
        <ul className="space-y-2 text-sm">
          {ret.items.map((item, i) => (
            <li key={`${item.sku}-${i}`} className="flex justify-between gap-3 rounded-xl border border-border p-3">
              <span>
                {item.name} — {item.variant} <span className="text-xs text-muted-foreground">· {item.sku}</span> × {item.quantity}
                {item.isOpened ? <span className="ml-2 text-xs text-amber-800">ouvert</span> : null}
              </span>
              <span className="tabular-nums">{money(item.valueCents)}</span>
            </li>
          ))}
        </ul>
        {ret.details ? <p className="mt-3 rounded-xl bg-cream p-3 text-sm">« {ret.details} »</p> : null}
        {ret.decisionNote ? <p className="mt-3 text-sm text-muted-foreground">Message envoyé : {ret.decisionNote}</p> : null}
      </Section>

      {next.length ? (
        <Section id="decision" title="Décision" description="Chaque changement est envoyé par courriel à la cliente, avec votre message.">
          <ActionForm action={decideReturn} submitLabel="Enregistrer">
            <input type="hidden" name="returnId" value={ret.id} />
            <Field label="Nouveau statut" htmlFor="return-status">
              <SelectInput id="return-status" name="status" defaultValue={next[0]}>
                {next.map((status) => (
                  <option key={status} value={status}>
                    {RETURN_STATUS[status]}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Message à la cliente" htmlFor="return-note" hint="Accepté : adresse et délai de renvoi. Refusé : motif. Produits ouverts : repris seulement en cas de défaut ou de réaction.">
              <TextArea id="return-note" name="note" rows={4} maxLength={2000} />
            </Field>
          </ActionForm>
        </Section>
      ) : null}

      <Section id="remboursement" title="Remboursement">
        {ret.refunds.length ? (
          <ul className="mb-4 space-y-1 text-sm">
            {ret.refunds.map((r) => (
              <li key={r.id}>
                {money(r.amountCents)} · {r.status === "succeeded" ? "effectué" : r.status === "pending" ? "en cours" : "refusé"} · {formatDateTime(r.createdAt)}
              </li>
            ))}
          </ul>
        ) : null}
        {["approved", "received"].includes(ret.status) && paymentsReady && payments.refundableCents > 0 ? (
          <ActionForm action={refundOrder} submitLabel="Rembourser ce retour">
            <input type="hidden" name="orderId" value={ret.orderId} />
            <input type="hidden" name="returnRequestId" value={ret.id} />
            <input type="hidden" name="idempotencyKey" value={randomUUID()} />
            <Field label="Montant" htmlFor="return-refund" hint={`Valeur des articles retournés : ${money(ret.suggestedRefundCents)} (avant taxes) · au plus ${money(payments.refundableCents)}.`}>
              <TextInput id="return-refund" name="amount" inputMode="decimal" required defaultValue={centsToInput(refundSuggestion)} />
            </Field>
            <Field label="Motif" htmlFor="return-refund-reason">
              <TextInput id="return-refund-reason" name="reason" required minLength={3} maxLength={500} defaultValue={`Retour ${RETURN_REASON[ret.reason] ?? ""}`.trim()} />
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-rose-deep" />
              <span>Je confirme ce remboursement. Les taxes payées sur ces articles peuvent être ajoutées au montant.</span>
            </label>
          </ActionForm>
        ) : (
          <p className="text-sm text-muted-foreground">
            {!paymentsReady
              ? "Remboursements indisponibles : Stripe (mode test) et la clé serveur Supabase doivent être configurés."
              : ["approved", "received"].includes(ret.status)
                ? "Rien à rembourser sur cette commande."
                : "Le remboursement est possible une fois le retour accepté ou reçu."}
          </p>
        )}
      </Section>
    </div>
  );
}
