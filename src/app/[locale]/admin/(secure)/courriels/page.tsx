import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { AdminPageHeader } from "@/components/admin/admin-shell";
import { Field, Section, TextArea, TextInput } from "@/components/admin/fields";
import { formatDateTime } from "@/components/admin/labels";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { requeueEmail, saveEmailTemplate, sendQueuedEmails } from "@/server/actions/admin-emails";
import { adminPageClient } from "@/server/admin/guard";
import { ADMIN_TEMPLATES, COPY, CUSTOMER_TEMPLATES, TEMPLATE_NAMES, type EmailTemplate } from "@/server/email/copy";
import { renderEmail, sampleData, type Overrides, type StoreIdentity } from "@/server/email/render";
import { maskEmail } from "@/server/payments/confirmation";

export const metadata: Metadata = { title: "Courriels" };

const STATUS: Record<string, string> = { pending: "En attente", sending: "Envoi…", sent: "Envoyé", failed: "Échec", cancelled: "Non envoyé" };
const MODE: Record<string, string> = {
  off: "Désactivé : aucun courriel ne part.",
  restricted: "Test : seules les adresses de EMAIL_ALLOWED_RECIPIENTS reçoivent des courriels.",
  live: "Réel : les clientes reçoivent leurs courriels.",
};

export default async function AdminEmailsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { supabase } = await adminPageClient();
  const env = getEnv();
  const [{ data: storeRow }, { data: overrideRows }, { data: outbox }] = await Promise.all([
    supabase.from("store_settings").select("store_name, legal_entity_name, legal_address, support_email, logo_url").eq("id", 1).maybeSingle(),
    supabase.from("email_template_overrides").select("template, locale, subject, heading, intro"),
    supabase
      .from("email_outbox")
      .select("id, template, to_email, status, attempts, last_error, created_at, sent_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const store: StoreIdentity = {
    name: storeRow?.store_name || "Sweet Web Beauty",
    legalName: storeRow?.legal_entity_name ?? null,
    address: storeRow?.legal_address ?? null,
    supportEmail: storeRow?.support_email ?? null,
    logoUrl: storeRow?.logo_url ?? null,
    siteUrl: env.siteUrl,
  };
  const overrides: Overrides = {};
  for (const row of overrideRows ?? []) {
    overrides[`${row.template as EmailTemplate}:${row.locale as "fr" | "en"}`] = {
      subject: row.subject ?? undefined,
      heading: row.heading ?? undefined,
      intro: row.intro ?? undefined,
    };
  }
  const templates: EmailTemplate[] = [...CUSTOMER_TEMPLATES, ...ADMIN_TEMPLATES, "supplier_purchase_order"];
  const missing = [!store.legalName && "raison sociale", !store.address && "adresse postale", !store.supportEmail && "courriel du service client"].filter(Boolean);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Courriels"
        intro="Courriels automatiques : commandes, expéditions, remboursements, infolettre, alertes. Ils partent par petits lots, jamais en masse ; vous pouvez ajuster leurs textes ici."
      />

      <Section id="etat" title="État de l’envoi">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-cocoa uppercase">Mode</dt>
            <dd>{MODE[env.email.mode]}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-cocoa uppercase">Resend</dt>
            <dd>
              {env.email.configured ? "Configuré" : "Non configuré (RESEND_API_KEY, EMAIL_FROM)"}
              {env.supabase.serviceConfigured ? "" : " · clé serveur Supabase manquante"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-cocoa uppercase">Expéditeur</dt>
            <dd>{env.email.from ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-cocoa uppercase">Destinataires autorisés (test)</dt>
            <dd>{env.email.mode === "restricted" ? `${env.email.allowedRecipients.length} adresse(s)` : "—"}</dd>
          </div>
        </dl>
        {missing.length ? (
          <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
            À compléter dans Paramètres avant tout envoi réel (LCAP / CAN-SPAM : identification de l’expéditeur) : {missing.join(", ")}.
          </p>
        ) : null}
        <ActionForm action={sendQueuedEmails} submitLabel="Envoyer maintenant les courriels en attente" variant="outline" size="sm" className="mt-4" />
      </Section>

      <Section
        id="modeles"
        title="Modèles"
        description="Aperçu avec des données d’exemple. Laissez un champ vide pour garder le texte par défaut. Variables possibles : {orderNumber}, {amount}, {storeName}."
      >
        <ul className="space-y-3">
          {templates.map((template) => {
            const languages = template.startsWith("admin_") || template === "supplier_purchase_order" ? (["fr"] as const) : (["fr", "en"] as const);
            return (
              <li key={template}>
                <details className="rounded-2xl border border-border bg-white">
                  <summary className="cursor-pointer px-4 py-3 font-medium text-cocoa">{TEMPLATE_NAMES[template]}</summary>
                  <div className="grid gap-5 border-t border-border p-4 xl:grid-cols-2">
                    {languages.map((language) => {
                      const preview = renderEmail(sampleData(template, env.siteUrl), { locale: language, store, overrides });
                      const current = overrides[`${template}:${language}`] ?? {};
                      const defaults = COPY[language][template];
                      return (
                        <div key={language} className="space-y-3">
                          <p className="text-xs font-semibold tracking-wide text-cocoa uppercase">{language === "fr" ? "Français" : "Anglais"}</p>
                          <p className="text-sm">
                            <span className="text-muted-foreground">Objet : </span>
                            {preview.subject}
                          </p>
                          <iframe
                            title={`Aperçu ${TEMPLATE_NAMES[template]} (${language})`}
                            srcDoc={preview.html}
                            sandbox=""
                            className="h-96 w-full rounded-xl border border-border bg-cream"
                          />
                          <ActionForm action={saveEmailTemplate} submitLabel="Enregistrer" size="sm">
                            <input type="hidden" name="template" value={template} />
                            <input type="hidden" name="locale" value={language} />
                            <Field label="Objet" htmlFor={`${template}-${language}-subject`}>
                              <TextInput id={`${template}-${language}-subject`} name="subject" defaultValue={current.subject ?? ""} placeholder={defaults.subject} maxLength={200} />
                            </Field>
                            <Field label="Titre" htmlFor={`${template}-${language}-heading`}>
                              <TextInput id={`${template}-${language}-heading`} name="heading" defaultValue={current.heading ?? ""} placeholder={defaults.heading} maxLength={200} />
                            </Field>
                            <Field label="Introduction" htmlFor={`${template}-${language}-intro`}>
                              <TextArea id={`${template}-${language}-intro`} name="intro" defaultValue={current.intro ?? ""} placeholder={defaults.intro} rows={3} maxLength={2000} />
                            </Field>
                          </ActionForm>
                        </div>
                      );
                    })}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="file" title="Derniers courriels" description="Le contenu des courriels n’est pas conservé ; seules la destination et l’issue de l’envoi le sont.">
        {(outbox ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun courriel pour l’instant.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Courriel</th>
                  <th className="py-2 pr-4 font-medium">Destinataire</th>
                  <th className="py-2 pr-4 font-medium">Statut</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {(outbox ?? []).map((row) => (
                  <tr key={row.id} className="border-b border-border/60 align-top last:border-0">
                    <td className="py-2 pr-4 whitespace-nowrap">{formatDateTime(row.sent_at ?? row.created_at)}</td>
                    <td className="py-2 pr-4">{TEMPLATE_NAMES[row.template as EmailTemplate] ?? row.template}</td>
                    <td className="py-2 pr-4">{maskEmail(row.to_email)}</td>
                    <td className="py-2 pr-4">
                      {STATUS[row.status] ?? row.status}
                      {row.attempts > 1 ? <span className="text-xs text-muted-foreground"> · {row.attempts} essais</span> : null}
                      {row.last_error ? <p className="text-xs text-muted-foreground">{row.last_error}</p> : null}
                    </td>
                    <td className="py-2 text-right">
                      {row.status === "failed" || row.status === "cancelled" ? (
                        <ActionForm action={requeueEmail} submitLabel="Renvoyer" variant="ghost" size="sm" inlineSubmit>
                          <input type="hidden" name="emailId" value={row.id} />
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
