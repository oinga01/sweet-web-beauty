import { FileDown } from "lucide-react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, SelectInput, TextArea, TextInput } from "@/components/admin/fields";
import { formatDate, formatDateTime } from "@/components/admin/labels";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { anonymizeCustomer, correctProfile, updatePrivacyStatus, withdrawConsent } from "@/server/actions/admin-privacy";
import { getPrivacyRequest } from "@/server/admin/data-privacy";
import { PRIVACY_KIND, PRIVACY_STATUS } from "@/components/admin/privacy-labels";

export const metadata: Metadata = { title: "Demande sur les données" };

const VERIFICATION: Record<string, string> = { account: "connectée à son compte", email_link: "lien reçu par courriel", staff: "vérifiée par l'équipe" };

export default async function AdminPrivacyRequestPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const request = await getPrivacyRequest(id);
  if (!request) notFound();
  const open = ["received", "in_progress"].includes(request.status);
  const verified = request.verifiedAt !== null;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={`${request.reference} · ${PRIVACY_KIND[request.kind] ?? request.kind}`}
        intro={`${request.email} · reçue le ${formatDateTime(request.createdAt)} · à traiter avant le ${formatDate(request.dueAt)}`}
        actions={
          <Link href="/admin/donnees-personnelles" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Toutes les demandes
          </Link>
        }
      />
      <p className="text-sm">
        Statut : <strong>{PRIVACY_STATUS[request.status] ?? request.status}</strong> ·{" "}
        {verified ? `identité vérifiée (${VERIFICATION[request.verification ?? ""] ?? "vérifiée"})` : "identité NON vérifiée : n'agissez pas avant la vérification"}
      </p>
      {request.details ? <p className="rounded-xl bg-cream p-3 text-sm">« {request.details} »</p> : null}

      {verified ? (
        <Section id="actions" title="Traitement">
          <div className="space-y-6 text-sm">
            {["access", "portability"].includes(request.kind) ? (
              <div>
                <a href={`/api/admin/privacy/${request.id}/export`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <FileDown aria-hidden="true" /> Télécharger la copie des données (JSON)
                </a>
                <p className="mt-2 text-xs text-muted-foreground">Transmettez-la à la personne par un moyen sûr. Chaque téléchargement est journalisé.</p>
              </div>
            ) : null}
            {request.kind === "correction" ? (
              request.profile ? (
                <ActionForm action={correctProfile} submitLabel="Corriger le compte" size="sm">
                  <input type="hidden" name="requestId" value={request.id} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Nom" htmlFor="fix-name">
                      <TextInput id="fix-name" name="fullName" maxLength={200} defaultValue={request.profile.fullName ?? ""} />
                    </Field>
                    <Field label="Téléphone" htmlFor="fix-phone">
                      <TextInput id="fix-phone" name="phone" maxLength={40} defaultValue={request.profile.phone ?? ""} />
                    </Field>
                  </div>
                </ActionForm>
              ) : (
                <p className="text-muted-foreground">Pas de compte client : les commandes passées conservent les coordonnées saisies à l’achat.</p>
              )
            ) : null}
            {["withdraw_consent", "deletion"].includes(request.kind) ? (
              <ActionForm action={withdrawConsent} submitLabel="Retirer tout consentement marketing" size="sm" variant="outline">
                <input type="hidden" name="requestId" value={request.id} />
              </ActionForm>
            ) : null}
            {request.kind === "deletion" && open ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-red-950">
                <p className="font-medium">Supprimer les données (irréversible)</p>
                <p className="mt-1 text-xs">
                  Anonymise le compte, les adresses, les avis, les demandes de support et retours, et efface l’abonnement. Conserve, comme l’exige la loi :
                  les commandes (montants, taxes, province), anonymisées, et les preuves de consentement. Refusé tant qu’une commande, un retour ou un
                  litige est en cours.
                </p>
                <ActionForm action={anonymizeCustomer} submitLabel="Anonymiser définitivement" variant="outline" size="sm" className="mt-3">
                  <input type="hidden" name="requestId" value={request.id} />
                  <Field label={`Tapez l’adresse « ${request.email} » pour confirmer`} htmlFor="confirm-email">
                    <TextInput id="confirm-email" name="confirmEmail" autoComplete="off" required />
                  </Field>
                  <label className="flex items-start gap-2 text-xs">
                    <input type="checkbox" name="acknowledge" required className="mt-0.5 size-4 accent-rose-deep" />
                    <span>Je confirme la suppression ; la personne est prévenue par courriel.</span>
                  </label>
                </ActionForm>
              </div>
            ) : null}
            {open ? (
              <ActionForm action={updatePrivacyStatus} submitLabel="Enregistrer et prévenir la personne" size="sm">
                <input type="hidden" name="requestId" value={request.id} />
                <Field label="Statut" htmlFor="privacy-status">
                  <SelectInput id="privacy-status" name="status" defaultValue={request.status === "received" ? "in_progress" : "completed"}>
                    <option value="in_progress">En cours</option>
                    <option value="completed">Traitée</option>
                    <option value="rejected">Refusée (motif obligatoire)</option>
                  </SelectInput>
                </Field>
                <Field label="Message à la personne" htmlFor="privacy-note">
                  <TextArea id="privacy-note" name="note" rows={3} maxLength={2000} />
                </Field>
              </ActionForm>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section id="journal" title="Journal de traitement" description="Ineffaçable : il prouve le traitement de la demande.">
        <ol className="space-y-2 text-sm">
          {request.log.map((entry) => (
            <li key={entry.id}>
              <span className="text-muted-foreground">{formatDateTime(entry.createdAt)}</span> · {entry.action}
              {entry.note ? ` — ${entry.note}` : ""}
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}
