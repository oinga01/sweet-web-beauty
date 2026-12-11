import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea } from "@/components/admin/fields";
import { formatDateTime } from "@/components/admin/labels";
import { SUPPORT_CATEGORY, SUPPORT_STATUS } from "@/components/admin/support-labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { replySupport } from "@/server/actions/admin-support";
import { getSupportRequest } from "@/server/admin/data-support";

export const metadata: Metadata = { title: "Demande client" };

export default async function AdminSupportRequestPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const request = await getSupportRequest(id);
  if (!request) notFound();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={`${request.reference} · ${request.subject}`}
        intro={`${request.name} · ${request.email} · ${SUPPORT_CATEGORY[request.category] ?? request.category} · reçue le ${formatDateTime(request.createdAt)} · ${request.locale === "en" ? "anglais" : "français"}`}
        actions={
          <Link href="/admin/support" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Toutes les demandes
          </Link>
        }
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{SUPPORT_STATUS[request.status] ?? request.status}</span>
        {request.priority === "urgent" ? <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-900">Urgent</span> : null}
        {request.orderId && request.orderNumber ? (
          <Link href={{ pathname: "/admin/commandes/[id]", params: { id: request.orderId } }} className="text-rose-deep underline underline-offset-4">
            Commande {request.orderNumber}
          </Link>
        ) : null}
      </div>

      <Section id="echanges" title="Échanges" description="Les notes internes ne sont jamais visibles par la cliente.">
        <ol className="space-y-3 text-sm">
          {request.messages.map((m) => (
            <li
              key={m.id}
              className={m.internal ? "rounded-xl border border-dashed border-amber-300 bg-amber-50 p-3" : m.author === "staff" ? "rounded-xl bg-blush/40 p-3" : "rounded-xl bg-cream p-3"}
            >
              <p className="text-xs font-medium text-muted-foreground">
                {m.internal ? "Note interne" : m.author === "staff" ? "Sweet Web Beauty" : request.name} · {formatDateTime(m.createdAt)}
              </p>
              <p className="mt-1 whitespace-pre-line">{m.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="repondre" title="Répondre" description="La réponse est envoyée par courriel à la cliente et apparaît dans son espace client.">
        <ActionForm action={replySupport} submitLabel="Envoyer" resetOnSuccess>
          <input type="hidden" name="requestId" value={request.id} />
          <Field label="Message" htmlFor="support-body">
            <TextArea id="support-body" name="body" rows={6} maxLength={5000} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="internal" className="size-4 accent-rose-deep" /> Note interne (non envoyée à la cliente)
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Statut après envoi" htmlFor="support-status">
              <SelectInput id="support-status" name="status" defaultValue={request.status === "open" ? "pending" : request.status}>
                {Object.entries(SUPPORT_STATUS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Priorité" htmlFor="support-priority">
              <SelectInput id="support-priority" name="priority" defaultValue={request.priority}>
                <option value="normal">Normale</option>
                <option value="urgent">Urgente</option>
              </SelectInput>
            </Field>
          </div>
        </ActionForm>
      </Section>
    </div>
  );
}
