import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea, TextInput } from "@/components/admin/fields";
import { centsToInput, formatDateTime, historyNote, historyStatusLabel, labelOf, StatusBadge } from "@/components/admin/labels";
import { OrderPayments } from "@/components/admin/order-payments";
import { OrderDeliveryIssues, OrderPurchaseOrders } from "@/components/admin/order-purchase-orders";
import { OrderReturns } from "@/components/admin/order-returns";
import { getOrderReturns } from "@/server/admin/data-support";
import { orderMargin } from "@/lib/domain/margins";
import { getOrderDeliveryIssues, getOrderPurchaseOrders } from "@/server/admin/data-purchase-orders";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import { FULFILLMENT_TRANSITIONS, PROCUREMENT_TRANSITIONS } from "@/lib/domain/order-status";
import type { Locale } from "@/lib/domain/types";
import { addOrderNote, addShipment, recordItemCost, updateOrderStatus } from "@/server/actions/admin";
import { getAdminOrder } from "@/server/admin/data";
import { getAdminOrderPayments } from "@/server/admin/data-payments";
import { getEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Commande" };

const HISTORY_KIND: Record<string, string> = { payment: "Paiement", procurement: "Fournisseur", fulfillment: "Livraison", note: "Note" };
const ACTOR: Record<string, string> = { system: "système", admin: "administration", customer: "cliente", webhook: "prestataire de paiement" };

export default async function AdminOrderPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const order = await getAdminOrder(id);
  if (!order) notFound();
  const [payments, purchaseOrders, deliveryIssues, returns] = await Promise.all([
    getAdminOrderPayments(order.id),
    getOrderPurchaseOrders(order.id),
    getOrderDeliveryIssues(order.id),
    getOrderReturns(order.id),
  ]);
  const margin = orderMargin(
    {
      currency: order.currency,
      subtotalCents: order.subtotalCents,
      discountCents: order.discountCents,
      shippingCents: order.shippingCents,
      totalCents: order.totalCents,
      refundedCents: order.refundedCents,
      paymentStatus: order.paymentStatus,
      procurementStatus: order.procurementStatus,
      items: order.items.map((i) => ({ productId: null, productName: i.productName, quantity: i.quantity, lineTotalCents: i.lineTotalCents, unitCostCents: i.unitCostCents, costCurrency: i.costCurrency })),
    },
    purchaseOrders.map((po) => ({ totalCostCents: po.totalCostCents, costCurrency: po.costCurrency, cancelled: po.status === "cancelled" })),
  );
  const env = getEnv();
  const paymentsReady = env.payments.mode !== "disabled" && env.supabase.serviceConfigured;

  const money = (cents: number) => formatMoney(cents, order.currency, "fr");
  const paid = order.paymentStatus === "paid" || order.paymentStatus === "partially_refunded";
  const nextProcurement = PROCUREMENT_TRANSITIONS[order.procurementStatus as keyof typeof PROCUREMENT_TRANSITIONS] ?? [];
  const nextFulfillment = FULFILLMENT_TRANSITIONS[order.fulfillmentStatus as keyof typeof FULFILLMENT_TRANSITIONS] ?? [];
  const address = order.shippingAddress;
  const remainingToShip = order.items.some((i) => i.quantity > i.shippedQuantity);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={`Commande ${order.orderNumber}`}
        intro={`Passée le ${formatDateTime(order.placedAt)} · ${order.market === "CA" ? "Canada" : "États-Unis"} · ${order.currency}${order.livemode ? "" : " · commande de test"}`}
        actions={
          <Link href="/admin/commandes" className="text-sm text-rose-deep underline-offset-4 hover:underline">
            ← Toutes les commandes
          </Link>
        }
      />
      <div className="flex flex-wrap gap-2">
        <StatusBadge kind="payment" value={order.paymentStatus} />
        <StatusBadge kind="procurement" value={order.procurementStatus} />
        <StatusBadge kind="fulfillment" value={order.fulfillmentStatus} />
        {payments.cancelledAt ? (
          <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-900 ring-1 ring-red-200">Annulée</span>
        ) : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Section id="items" title="Articles" description="Prix figés au moment de la commande. Saisissez le coût réel payé au fournisseur pour suivre votre marge.">
            <ul className="divide-y divide-border">
              {order.items.map((item) => (
                <li key={item.id} className="grid gap-3 py-4 md:grid-cols-[1fr_auto] md:items-end">
                  <div>
                    <p className="font-medium text-cocoa">{item.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.variantName} · {item.sku} · {item.quantity} × {money(item.unitPriceCents)} = {money(item.lineTotalCents)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Expédié : {item.shippedQuantity} / {item.quantity}
                    </p>
                  </div>
                  <ActionForm action={recordItemCost} submitLabel="Enregistrer" size="sm" variant="outline" inlineSubmit>
                    <input type="hidden" name="itemId" value={item.id} />
                    <input type="hidden" name="currency" value={order.currency} />
                    <label htmlFor={`cost-${item.id}`} className="text-xs text-muted-foreground">
                      Coût unitaire ({order.currency})
                      <TextInput
                        id={`cost-${item.id}`}
                        name="unitCost"
                        defaultValue={item.costCurrency === order.currency ? centsToInput(item.unitCostCents) : ""}
                        inputMode="decimal"
                        placeholder="12,50"
                        className="mt-1 w-28 text-right"
                      />
                    </label>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Section>

          <Section
            id="bons-de-commande"
            title="Fournisseurs et expédition directe"
            description="Préparez un bon de commande par fournisseur, vérifiez-le, puis transmettez-le. Le fournisseur expédie directement à la cliente."
          >
            <OrderPurchaseOrders
              orderId={order.id}
              paid={paid && !payments.cancelledAt}
              purchaseOrders={purchaseOrders}
              supplierEmails={env.email.supplierEmails}
            />
          </Section>

          <Section id="retours" title="Retours" description="Retours demandés par la cliente depuis son compte, ou enregistrés ici. Le remboursement se fait depuis la page du retour.">
            <OrderReturns
              orderId={order.id}
              returns={returns}
              items={order.items.map((i) => ({ id: i.id, productName: i.productName, variantName: i.variantName, quantity: i.quantity }))}
              canRecord={paid && !payments.cancelledAt}
            />
          </Section>

          <Section id="problemes-livraison" title="Problèmes de livraison" description="Colis perdu, endommagé, en retard… La commande passe en « Exception de livraison » le temps de régler le problème.">
            <OrderDeliveryIssues orderId={order.id} issues={deliveryIssues} />
          </Section>

          <Section id="procurement" title="Approvisionnement" description="Commande au fournisseur. Uniquement après le paiement confirmé.">
            <p className="mb-3 text-sm">
              Statut actuel : <StatusBadge kind="procurement" value={order.procurementStatus} />
            </p>
            {!paid ? (
              <p className="text-sm text-muted-foreground">Disponible dès que le paiement est confirmé.</p>
            ) : nextProcurement.length ? (
              <ActionForm action={updateOrderStatus} submitLabel="Changer le statut" inlineSubmit>
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="kind" value="procurement" />
                <input type="hidden" name="from" value={order.procurementStatus} />
                <label htmlFor="procurement-to" className="sr-only">
                  Nouveau statut fournisseur
                </label>
                <SelectInput id="procurement-to" name="to" defaultValue={nextProcurement[0]} className="w-64">
                  {nextProcurement.map((s) => (
                    <option key={s} value={s}>
                      {labelOf("procurement", s)}
                    </option>
                  ))}
                </SelectInput>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted-foreground">Aucune étape suivante.</p>
            )}
          </Section>

          <Section id="fulfillment" title="Livraison" description="Ajoutez le numéro de suivi transmis par le fournisseur : la commande passe alors à « Expédié ».">
            <p className="mb-3 text-sm">
              Statut actuel : <StatusBadge kind="fulfillment" value={order.fulfillmentStatus} />
            </p>
            {order.shipments.length ? (
              <ul className="mb-5 space-y-2 text-sm">
                {order.shipments.map((s) => (
                  <li key={s.id} className="rounded-xl bg-cream px-3 py-2">
                    {s.carrier ?? "Transporteur"} · {s.trackingNumber ?? "sans numéro"}
                    {s.trackingUrl ? (
                      <>
                        {" · "}
                        <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className="text-rose-deep underline">
                          suivre
                        </a>
                      </>
                    ) : null}
                    {s.shippedAt ? <span className="text-xs text-muted-foreground"> · {formatDateTime(s.shippedAt)}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {paid && remainingToShip ? (
              <ActionForm action={addShipment} submitLabel="Enregistrer l’expédition" resetOnSuccess>
                <input type="hidden" name="orderId" value={order.id} />
                <div className="grid gap-3 md:grid-cols-3">
                  <Field label="Transporteur" htmlFor="ship-carrier">
                    <TextInput id="ship-carrier" name="carrier" required maxLength={100} placeholder="Postes Canada, UPS…" />
                  </Field>
                  <Field label="Numéro de suivi" htmlFor="ship-number">
                    <TextInput id="ship-number" name="trackingNumber" required maxLength={100} />
                  </Field>
                  <Field label="Lien de suivi (facultatif)" htmlFor="ship-url">
                    <TextInput id="ship-url" name="trackingUrl" type="url" placeholder="https://…" maxLength={2048} />
                  </Field>
                </div>
              </ActionForm>
            ) : null}
            {paid && nextFulfillment.length ? (
              <ActionForm action={updateOrderStatus} submitLabel="Changer le statut" variant="outline" inlineSubmit className="mt-4">
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="kind" value="fulfillment" />
                <input type="hidden" name="from" value={order.fulfillmentStatus} />
                <label htmlFor="fulfillment-to" className="sr-only">
                  Nouveau statut de livraison
                </label>
                <SelectInput id="fulfillment-to" name="to" defaultValue={nextFulfillment[0]} className="w-64">
                  {nextFulfillment.map((s) => (
                    <option key={s} value={s}>
                      {labelOf("fulfillment", s)}
                    </option>
                  ))}
                </SelectInput>
              </ActionForm>
            ) : null}
          </Section>

          <Section id="history" title="Historique" description="Chaque changement est enregistré automatiquement.">
            {order.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun évènement pour l’instant.</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {order.history.map((h) => (
                  <li key={h.id} className="flex flex-wrap gap-x-2 border-l-2 border-blush pl-3">
                    <span className="text-xs text-muted-foreground">{formatDateTime(h.createdAt)}</span>
                    <span className="font-medium">{HISTORY_KIND[h.kind] ?? h.kind}</span>
                    {h.toStatus ? (
                      <span>
                        {h.fromStatus ? `${historyStatusLabel(h.kind, h.fromStatus)} → ` : ""}
                        {historyStatusLabel(h.kind, h.toStatus)}
                      </span>
                    ) : null}
                    {h.note ? <span className="text-muted-foreground">« {historyNote(h.note)} »</span> : null}
                    <span className="text-xs text-muted-foreground">({ACTOR[h.actorKind] ?? h.actorKind})</span>
                  </li>
                ))}
              </ol>
            )}
            <ActionForm action={addOrderNote} submitLabel="Ajouter la note" variant="outline" resetOnSuccess className="mt-5">
              <input type="hidden" name="orderId" value={order.id} />
              <Field label="Note interne (invisible pour la cliente)" htmlFor="order-note">
                <TextArea id="order-note" name="note" rows={2} maxLength={2000} required />
              </Field>
            </ActionForm>
          </Section>
        </div>

        <div className="space-y-6">
          <Section id="totals" title="Montants">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt>Sous-total</dt>
                <dd className="tabular-nums">{money(order.subtotalCents)}</dd>
              </div>
              {order.discountCents ? (
                <div className="flex justify-between">
                  <dt>Réduction{order.promotionCode ? ` (${order.promotionCode})` : ""}</dt>
                  <dd className="tabular-nums">−{money(order.discountCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between">
                <dt>Livraison</dt>
                <dd className="tabular-nums">{money(order.shippingCents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Taxes</dt>
                <dd className="tabular-nums">{money(order.taxCents)}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-medium">
                <dt>Total payé</dt>
                <dd className="tabular-nums">{money(order.totalCents)}</dd>
              </div>
              {order.refundedCents ? (
                <div className="flex justify-between text-rose-deep">
                  <dt>Remboursé</dt>
                  <dd className="tabular-nums">−{money(order.refundedCents)}</dd>
                </div>
              ) : null}
            </dl>
            <dl className="mt-4 space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt>Ventes hors taxes</dt>
                <dd className="tabular-nums">{money(margin.salesCents)}</dd>
              </div>
              {margin.refundedExTaxCents ? (
                <div className="flex justify-between">
                  <dt>Remboursements (part hors taxes)</dt>
                  <dd className="tabular-nums">−{money(margin.refundedExTaxCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between">
                <dt>Coûts fournisseurs</dt>
                <dd className="tabular-nums">−{money(margin.costCents)}</dd>
              </div>
              <div className="flex justify-between font-medium">
                <dt>Marge brute estimée</dt>
                <dd className="tabular-nums">
                  {money(margin.marginCents)}
                  {margin.rate !== null ? ` (${Math.round(margin.rate * 100)} %)` : ""}
                </dd>
              </div>
              <p className="text-xs text-muted-foreground">
                {margin.incomplete
                  ? "Incomplète : un coût fournisseur manque ou est dans une autre devise."
                  : "Remboursements déduits. Avant frais Stripe et autres dépenses."}
              </p>
            </dl>
          </Section>

          <Section id="customer" title="Cliente et livraison">
            <p className="text-sm">{order.email}</p>
            <address className="mt-3 text-sm leading-relaxed text-muted-foreground not-italic">
              {[address.fullName, address.line1, address.line2, [address.city, address.region, address.postalCode].filter(Boolean).join(" "), address.country]
                .filter(Boolean)
                .map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
            </address>
            {order.customerNote ? <p className="mt-3 rounded-xl bg-cream p-3 text-sm">« {order.customerNote} »</p> : null}
            <p className="mt-3 text-xs text-muted-foreground">
              Ne transmettez au fournisseur que le nom et l’adresse de livraison nécessaires à l’expédition.
            </p>
          </Section>

          <Section id="paiements" title="Paiements et remboursements" description="Stripe en mode test. La base empêche de rembourser deux fois ou plus que le montant payé.">
            <OrderPayments
              orderId={order.id}
              currency={order.currency}
              paymentStatus={order.paymentStatus}
              fulfillmentStatus={order.fulfillmentStatus}
              data={payments}
              paymentsReady={paymentsReady}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}
