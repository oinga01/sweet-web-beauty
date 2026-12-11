import { FileDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import {
  addPurchaseOrderShipment,
  generatePurchaseOrders,
  reportDeliveryIssue,
  resolveDeliveryIssue,
  sendPurchaseOrder,
  setPurchaseOrderStatus,
  updatePurchaseOrderDraft,
} from "@/server/actions/admin-purchase-orders";
import type { AdminDeliveryIssue, AdminPurchaseOrder } from "@/server/admin/data-purchase-orders";
import { ActionForm } from "./action-form";
import { Field, SelectInput, TextArea, TextInput } from "./fields";
import { formatDateTime, PO_STATUS } from "./labels";

const ISSUE_KINDS: Record<string, string> = {
  lost: "Colis perdu",
  damaged: "Colis endommagé",
  delayed: "Retard important",
  wrong_address: "Adresse erronée",
  wrong_item: "Mauvais article",
  returned_to_sender: "Retourné à l'expéditeur",
  customs: "Blocage en douane",
  other: "Autre",
};

const cost = (cents: number | null, currency: string | null) =>
  cents === null ? "coût inconnu" : `${(cents / 100).toFixed(2).replace(".", ",")} ${currency ?? ""}`.trim();

function PurchaseOrderCard({ po, supplierEmails }: { po: AdminPurchaseOrder; supplierEmails: boolean }) {
  const canSend = po.status === "draft" || po.status === "problem";
  const canShip = ["sent", "confirmed", "problem"].includes(po.status);
  return (
    <details className="rounded-2xl border border-border bg-white" open={po.status === "draft"}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3">
        <span className="font-medium text-cocoa">
          {po.poNumber} · {po.supplierName}
        </span>
        <span className="text-xs text-muted-foreground">
          {PO_STATUS[po.status] ?? po.status} · {cost(po.totalCostCents, po.costCurrency)}
        </span>
      </summary>
      <div className="space-y-4 border-t border-border px-4 py-4 text-sm">
        <ul className="space-y-1">
          {po.items.map((item, i) => (
            <li key={`${item.sku}-${i}`} className="flex justify-between gap-3">
              <span>
                {item.name} — {item.variant} <span className="text-xs text-muted-foreground">· {item.sku}</span> × {item.quantity}
              </span>
              <span className="shrink-0 text-muted-foreground">{cost(item.unitCostCents, po.costCurrency)}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          {po.deliveryMode === "direct_to_customer" ? "Expédition directe du fournisseur à la cliente" : "Expédition du fournisseur vers vous"}
          {po.sentAt ? ` · envoyé le ${formatDateTime(po.sentAt)}` : ""}
          {po.confirmedAt ? ` · confirmé le ${formatDateTime(po.confirmedAt)}` : ""}
          {po.supplierReference ? ` · réf. fournisseur ${po.supplierReference}` : ""}
        </p>
        {po.shipments.map((s, i) => (
          <p key={i} className="text-xs">
            Envoi : {s.carrier ?? "—"} · {s.trackingNumber ?? "—"} {s.shippedAt ? `· ${formatDateTime(s.shippedAt)}` : ""}
          </p>
        ))}

        <a href={`/api/admin/purchase-orders/${po.id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <FileDown aria-hidden="true" /> Bon de commande (PDF)
        </a>

        {po.status === "draft" ? (
          <ActionForm action={updatePurchaseOrderDraft} submitLabel="Enregistrer le brouillon" size="sm" variant="outline">
            <input type="hidden" name="poId" value={po.id} />
            <Field label="Livraison" htmlFor={`po-mode-${po.id}`}>
              <SelectInput id={`po-mode-${po.id}`} name="deliveryMode" defaultValue={po.deliveryMode}>
                <option value="direct_to_customer">Directement à la cliente (dropshipping)</option>
                <option value="via_merchant">Vers moi, je réexpédie</option>
              </SelectInput>
            </Field>
            <Field label="Note pour le fournisseur" htmlFor={`po-notes-${po.id}`}>
              <TextArea id={`po-notes-${po.id}`} name="notes" defaultValue={po.notes ?? ""} rows={2} maxLength={1000} />
            </Field>
          </ActionForm>
        ) : null}

        {canSend ? (
          <div className="space-y-3 rounded-xl bg-cream p-3">
            <p className="font-medium text-cocoa">Transmettre au fournisseur</p>
            <ActionForm action={sendPurchaseOrder} submitLabel="Envoyer par courriel" size="sm">
              <input type="hidden" name="poId" value={po.id} />
              <label className="flex items-start gap-2">
                <input type="checkbox" name="authorize" required className="mt-0.5 size-4 shrink-0 accent-rose-deep" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  J’autorise l’envoi de ce bon de commande réel à {po.supplierEmail ?? "ce fournisseur (adresse manquante)"}.
                  {supplierEmails ? "" : " (Envoi automatique désactivé : SUPPLIER_EMAILS=off.)"}
                </span>
              </label>
            </ActionForm>
            <ActionForm action={setPurchaseOrderStatus} submitLabel="Marquer comme envoyé (je l’ai transmis moi-même)" size="sm" variant="ghost">
              <input type="hidden" name="poId" value={po.id} />
              <input type="hidden" name="status" value="sent" />
            </ActionForm>
          </div>
        ) : null}

        {["sent", "problem", "confirmed"].includes(po.status) ? (
          <ActionForm action={setPurchaseOrderStatus} submitLabel="Enregistrer" size="sm" variant="outline" inlineSubmit>
            <input type="hidden" name="poId" value={po.id} />
            <Field label="Nouveau statut" htmlFor={`po-status-${po.id}`}>
              <SelectInput id={`po-status-${po.id}`} name="status" defaultValue={po.status === "sent" ? "confirmed" : po.status}>
                {po.status !== "confirmed" ? <option value="confirmed">Confirmé par le fournisseur</option> : null}
                <option value="problem">Problème</option>
                <option value="cancelled">Annuler ce bon</option>
              </SelectInput>
            </Field>
            <Field label="Réf. fournisseur" htmlFor={`po-ref-${po.id}`}>
              <TextInput id={`po-ref-${po.id}`} name="supplierReference" maxLength={120} defaultValue={po.supplierReference ?? ""} />
            </Field>
            <Field label="Note" htmlFor={`po-note-${po.id}`} className="min-w-56 flex-1">
              <TextInput id={`po-note-${po.id}`} name="note" maxLength={2000} placeholder="Obligatoire pour un problème" />
            </Field>
          </ActionForm>
        ) : null}

        {canShip ? (
          <ActionForm action={addPurchaseOrderShipment} submitLabel="Enregistrer l’envoi" size="sm" inlineSubmit>
            <input type="hidden" name="poId" value={po.id} />
            <Field label="Transporteur" htmlFor={`po-carrier-${po.id}`}>
              <TextInput id={`po-carrier-${po.id}`} name="carrier" required maxLength={100} placeholder="Postes Canada" />
            </Field>
            <Field label="N° de suivi" htmlFor={`po-track-${po.id}`}>
              <TextInput id={`po-track-${po.id}`} name="trackingNumber" required maxLength={100} />
            </Field>
            <Field label="Lien de suivi (https)" htmlFor={`po-url-${po.id}`} className="min-w-56 flex-1">
              <TextInput id={`po-url-${po.id}`} name="trackingUrl" type="url" maxLength={2048} placeholder="https://" />
            </Field>
          </ActionForm>
        ) : null}
      </div>
    </details>
  );
}

export function OrderPurchaseOrders({
  orderId,
  paid,
  purchaseOrders,
  supplierEmails,
}: {
  orderId: string;
  paid: boolean;
  purchaseOrders: AdminPurchaseOrder[];
  supplierEmails: boolean;
}) {
  return (
    <div className="space-y-3">
      {purchaseOrders.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun bon de commande pour l’instant.</p>
      ) : (
        purchaseOrders.map((po) => <PurchaseOrderCard key={po.id} po={po} supplierEmails={supplierEmails} />)
      )}
      {paid ? (
        <ActionForm action={generatePurchaseOrders} submitLabel="Préparer les bons de commande" variant="outline" size="sm">
          <input type="hidden" name="orderId" value={orderId} />
        </ActionForm>
      ) : (
        <p className="text-xs text-muted-foreground">Les bons de commande se préparent une fois la commande payée.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Un bon par fournisseur. Rien n’est transmis sans votre action ; le fournisseur ne reçoit que le nom, l’adresse et, si besoin, le téléphone de la cliente.{" "}
        <Link href="/admin/bons-de-commande" className="underline underline-offset-4">
          Tous les bons de commande
        </Link>
      </p>
    </div>
  );
}

export function OrderDeliveryIssues({ orderId, issues }: { orderId: string; issues: AdminDeliveryIssue[] }) {
  return (
    <div className="space-y-3 text-sm">
      {issues.map((issue) => (
        <div key={issue.id} className={issue.status === "open" ? "rounded-xl bg-red-50 p-3 text-red-950" : "rounded-xl border border-border p-3"}>
          <p className="font-medium">
            {ISSUE_KINDS[issue.kind] ?? issue.kind} · {issue.status === "open" ? "à traiter" : `résolu le ${formatDateTime(issue.resolvedAt ?? issue.createdAt)}`}
          </p>
          <p className="mt-1">{issue.description}</p>
          {issue.resolution ? <p className="mt-1 text-muted-foreground">Solution : {issue.resolution}</p> : null}
          {issue.status === "open" ? (
            <ActionForm action={resolveDeliveryIssue} submitLabel="Marquer résolu" size="sm" variant="outline" inlineSubmit className="mt-2">
              <input type="hidden" name="issueId" value={issue.id} />
              <Field label="Solution" htmlFor={`issue-${issue.id}`} className="min-w-56 flex-1">
                <TextInput id={`issue-${issue.id}`} name="resolution" required maxLength={2000} placeholder="Renvoi par le fournisseur, remboursement…" />
              </Field>
            </ActionForm>
          ) : null}
        </div>
      ))}
      <details className="rounded-2xl border border-dashed border-rose/50 bg-blush/20">
        <summary className="cursor-pointer px-4 py-3 font-medium text-cocoa">Signaler un problème de livraison</summary>
        <div className="px-4 pb-4">
          <ActionForm action={reportDeliveryIssue} submitLabel="Enregistrer le problème" resetOnSuccess>
            <input type="hidden" name="orderId" value={orderId} />
            <Field label="Type" htmlFor={`issue-kind-${orderId}`}>
              <SelectInput id={`issue-kind-${orderId}`} name="kind" defaultValue="delayed">
                {Object.entries(ISSUE_KINDS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Description" htmlFor={`issue-desc-${orderId}`}>
              <TextArea id={`issue-desc-${orderId}`} name="description" required minLength={3} maxLength={2000} rows={2} />
            </Field>
          </ActionForm>
        </div>
      </details>
    </div>
  );
}
