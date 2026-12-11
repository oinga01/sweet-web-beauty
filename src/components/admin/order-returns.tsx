import { Link } from "@/i18n/navigation";
import { recordReturn } from "@/server/actions/admin-support";
import type { ReturnRow } from "@/server/admin/data-support";
import { ActionForm } from "./action-form";
import { Field, SelectInput, TextArea } from "./fields";
import { formatDateTime } from "./labels";
import { RETURN_REASON, RETURN_STATUS } from "./support-labels";

export function OrderReturns({
  orderId,
  returns,
  items,
  canRecord,
}: {
  orderId: string;
  returns: ReturnRow[];
  items: { id: string; productName: string; variantName: string; quantity: number }[];
  canRecord: boolean;
}) {
  return (
    <div className="space-y-3 text-sm">
      {returns.length === 0 ? <p className="text-muted-foreground">Aucun retour.</p> : null}
      {returns.map((r) => (
        <p key={r.id}>
          <Link href={{ pathname: "/admin/retours/[id]", params: { id: r.id } }} className="font-medium text-cocoa underline-offset-4 hover:underline">
            {formatDateTime(r.createdAt)}
          </Link>{" "}
          · {RETURN_REASON[r.reason] ?? r.reason} · {r.itemCount} article(s) · {RETURN_STATUS[r.status] ?? r.status}
        </p>
      ))}
      {canRecord ? (
        <details className="rounded-2xl border border-dashed border-rose/50 bg-blush/20">
          <summary className="cursor-pointer px-4 py-3 font-medium text-cocoa">Enregistrer un retour demandé par téléphone ou courriel</summary>
          <div className="px-4 pb-4">
            <ActionForm action={recordReturn} submitLabel="Enregistrer le retour" resetOnSuccess>
              <input type="hidden" name="orderId" value={orderId} />
              <ul className="space-y-2">
                {items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-end gap-3">
                    <input type="hidden" name="itemId" value={item.id} />
                    <span className="min-w-40 flex-1">
                      {item.productName} — {item.variantName}
                    </span>
                    <Field label="Quantité" htmlFor={`rq-${item.id}`}>
                      <SelectInput id={`rq-${item.id}`} name={`quantity:${item.id}`} defaultValue="0" className="w-24">
                        {Array.from({ length: item.quantity + 1 }, (_, n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </SelectInput>
                    </Field>
                  </li>
                ))}
              </ul>
              <Field label="Motif" htmlFor={`return-reason-${orderId}`}>
                <SelectInput id={`return-reason-${orderId}`} name="reason" defaultValue="damaged">
                  {Object.entries(RETURN_REASON).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Précisions" htmlFor={`return-details-${orderId}`}>
                <TextArea id={`return-details-${orderId}`} name="details" rows={2} maxLength={2000} />
              </Field>
            </ActionForm>
          </div>
        </details>
      ) : null}
    </div>
  );
}
