import { randomUUID } from "node:crypto";
import { AlertTriangle, CreditCard } from "lucide-react";
import { formatMoney } from "@/lib/domain/money";
import type { Currency } from "@/lib/domain/types";
import { cancelOrder, refundOrder, retryRefund, verifyPayment } from "@/server/actions/admin-payments";
import type { AdminOrderPayments } from "@/server/admin/data-payments";
import { ActionForm } from "./action-form";
import { Field, TextInput } from "./fields";
import { centsToInput, formatDateTime } from "./labels";

const PAYMENT_STATUS: Record<string, string> = {
  pending: "Page de paiement ouverte",
  succeeded: "Encaissé",
  failed: "Échoué",
  cancelled: "Abandonné / expiré",
  partially_refunded: "Partiellement remboursé",
  refunded: "Remboursé",
};
const REFUND_STATUS: Record<string, string> = { pending: "En cours", succeeded: "Effectué", failed: "Refusé", cancelled: "Annulé" };
const DISPUTE_STATUS: Record<string, string> = { open: "Ouvert", under_review: "En examen", won: "Gagné", lost: "Perdu", closed: "Clos" };

/** Payments, refunds, disputes and cancellation of one order. */
export function OrderPayments({
  orderId,
  currency,
  paymentStatus,
  fulfillmentStatus,
  data,
  paymentsReady,
}: {
  orderId: string;
  currency: Currency;
  paymentStatus: string;
  fulfillmentStatus: string;
  data: AdminOrderPayments;
  paymentsReady: boolean;
}) {
  const money = (cents: number, c: Currency = currency) => formatMoney(cents, c, "fr");
  const cancellable = !data.cancelledAt && ["not_shipped", "preparing"].includes(fulfillmentStatus);
  const canRefund = paymentsReady && data.refundableCents > 0;

  return (
    <div className="space-y-5 text-sm">
      {data.cancelledAt ? (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-amber-950">Commande annulée le {formatDateTime(data.cancelledAt)}.</p>
      ) : null}

      <div>
        <h3 className="mb-2 font-medium text-cocoa">Transactions</h3>
        {data.payments.length === 0 ? (
          <p className="text-muted-foreground">Aucune tentative de paiement.</p>
        ) : (
          <ul className="space-y-2">
            {data.payments.map((p) => (
              <li key={p.id} className="rounded-xl border border-border p-3">
                <p className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{PAYMENT_STATUS[p.status] ?? p.status}</span>
                  <span className="tabular-nums">{money(p.amountCents, p.currency)}</span>
                </p>
                <p className="mt-1 text-xs break-all text-muted-foreground">
                  {formatDateTime(p.succeededAt ?? p.createdAt)}
                  {p.livemode ? "" : " · test"}
                  {p.providerPaymentId ? ` · ${p.providerPaymentId}` : ""}
                  {p.refundedCents ? ` · remboursé ${money(p.refundedCents, p.currency)}` : ""}
                  {p.failureCode ? ` · ${p.failureCode}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
        {paymentsReady && data.hasOpenSession && !["paid", "partially_refunded", "refunded"].includes(paymentStatus) ? (
          <ActionForm action={verifyPayment} submitLabel="Vérifier le paiement auprès de Stripe" variant="outline" size="sm" className="mt-3">
            <input type="hidden" name="orderId" value={orderId} />
          </ActionForm>
        ) : null}
      </div>

      {data.refunds.length ? (
        <div>
          <h3 className="mb-2 font-medium text-cocoa">Remboursements</h3>
          <ul className="space-y-2">
            {data.refunds.map((r) => (
              <li key={r.id} className="rounded-xl border border-border p-3">
                <p className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">{REFUND_STATUS[r.status] ?? r.status}</span>
                  <span className="tabular-nums">−{money(r.amountCents, r.currency)}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatDateTime(r.completedAt ?? r.createdAt)} · {r.reason}
                </p>
                {r.status === "pending" && paymentsReady ? (
                  <ActionForm action={retryRefund} submitLabel="Relancer" variant="ghost" size="sm" className="mt-2">
                    <input type="hidden" name="refundId" value={r.id} />
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {data.disputes.length ? (
        <div className="rounded-xl bg-red-50 p-3 text-red-950">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="size-4" aria-hidden="true" /> Litige bancaire
          </p>
          {data.disputes.map((d) => (
            <p key={d.id} className="mt-1 text-xs">
              {DISPUTE_STATUS[d.status] ?? d.status} · {money(d.amountCents, d.currency)} · {d.reason ?? "motif inconnu"}
              {d.evidenceDueBy ? ` · preuves à fournir avant le ${formatDateTime(d.evidenceDueBy)}` : ""} (à traiter dans le tableau de bord Stripe)
            </p>
          ))}
        </div>
      ) : null}

      {canRefund ? (
        <details className="rounded-2xl border border-border">
          <summary className="cursor-pointer px-4 py-3 font-medium text-cocoa">Rembourser (total ou partiel)</summary>
          <div className="px-4 pb-4">
            <ActionForm action={refundOrder} submitLabel="Rembourser maintenant" resetOnSuccess>
              <input type="hidden" name="orderId" value={orderId} />
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <Field label="Montant" htmlFor={`refund-amount-${orderId}`} hint={`Au plus ${money(data.refundableCents)} (déjà remboursé ou en cours déduit).`}>
                <TextInput id={`refund-amount-${orderId}`} name="amount" inputMode="decimal" required defaultValue={centsToInput(data.refundableCents)} />
              </Field>
              <Field label="Motif (visible dans l'historique)" htmlFor={`refund-reason-${orderId}`}>
                <TextInput id={`refund-reason-${orderId}`} name="reason" required minLength={3} maxLength={500} placeholder="Retour accepté, article endommagé…" />
              </Field>
              <label className="flex items-start gap-2">
                <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-rose-deep" />
                <span>Je confirme ce remboursement. Il est définitif une fois accepté par Stripe.</span>
              </label>
            </ActionForm>
          </div>
        </details>
      ) : (
        <p className="flex gap-2 text-muted-foreground">
          <CreditCard className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {!paymentsReady
            ? "Remboursements indisponibles : Stripe (mode test) et la clé serveur Supabase doivent être configurés."
            : "Rien à rembourser sur cette commande."}
        </p>
      )}

      {cancellable ? (
        <details className="rounded-2xl border border-border">
          <summary className="cursor-pointer px-4 py-3 font-medium text-cocoa">Annuler la commande</summary>
          <div className="px-4 pb-4">
            <ActionForm action={cancelOrder} submitLabel="Annuler la commande" variant="outline">
              <input type="hidden" name="orderId" value={orderId} />
              <Field label="Motif" htmlFor={`cancel-reason-${orderId}`}>
                <TextInput id={`cancel-reason-${orderId}`} name="reason" required minLength={3} maxLength={500} placeholder="Rupture chez le fournisseur…" />
              </Field>
              <label className="flex items-start gap-2">
                <input type="checkbox" name="notify" defaultChecked className="mt-0.5 size-4 accent-rose-deep" />
                <span>Prévenir la cliente par courriel</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-rose-deep" />
                <span>Je confirme l’annulation. Si la commande est payée, remboursez-la ensuite (section ci-dessus).</span>
              </label>
            </ActionForm>
          </div>
        </details>
      ) : null}
    </div>
  );
}
