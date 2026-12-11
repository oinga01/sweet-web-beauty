import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canEmailRecipient } from "@/lib/email-recipients";
import { getEnv } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import type { EmailLocale, EmailTemplate } from "./copy";
import { CONFIRM_LINK_SECONDS, signLink } from "./links";
import { EmailSendError, sendViaResend } from "./provider";
import { renderEmail, type EmailData, type OrderEmailData, type Overrides, type StoreIdentity } from "./render";

type Row = Record<string, unknown>;
interface OutboxRow {
  id: string;
  dedupe_key: string;
  template: string;
  to_email: string;
  locale: EmailLocale;
  payload: Row;
  attempts: number;
}

export interface QueueResult {
  sent: number;
  cancelled: number;
  failed: number;
  reason?: "not_configured" | "off" | "hourly_cap";
}

const HOURLY_CAP = { restricted: 30, live: 200 } as const;

export async function loadStoreIdentity(client: SupabaseClient, siteUrl: string): Promise<StoreIdentity> {
  const { data } = await client
    .from("store_settings")
    .select("store_name, legal_entity_name, legal_address, support_email, logo_url")
    .eq("id", 1)
    .maybeSingle();
  return {
    name: data?.store_name || "Sweet Web Beauty",
    legalName: data?.legal_entity_name ?? null,
    address: data?.legal_address ?? null,
    supportEmail: data?.support_email ?? null,
    logoUrl: data?.logo_url ?? null,
    siteUrl,
  };
}

export async function loadOverrides(client: SupabaseClient): Promise<Overrides> {
  const { data } = await client.from("email_template_overrides").select("template, locale, subject, heading, intro");
  const overrides: Overrides = {};
  for (const row of data ?? []) {
    overrides[`${row.template as EmailTemplate}:${row.locale as EmailLocale}`] = {
      subject: row.subject ?? undefined,
      heading: row.heading ?? undefined,
      intro: row.intro ?? undefined,
    };
  }
  return overrides;
}

async function loadOrder(client: SupabaseClient, orderId: unknown, locale: EmailLocale, siteUrl: string): Promise<OrderEmailData | null> {
  if (typeof orderId !== "string" || !/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const { data } = await client
    .from("orders")
    .select(
      "id, order_number, currency, livemode, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents, refunded_cents, tax_breakdown, shipping_address, order_items ( product_name, variant_name, quantity, line_total_cents )",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (!data) return null;
  const taxes = (data.tax_breakdown ?? []) as { label?: { fr?: string; en?: string } | string; type?: string; amountCents?: number }[];
  return {
    orderNumber: data.order_number,
    currency: data.currency,
    test: !data.livemode,
    items: ((data.order_items ?? []) as Row[]).map((item) => ({
      name: item.product_name as string,
      variant: item.variant_name as string,
      quantity: Number(item.quantity),
      totalCents: Number(item.line_total_cents),
    })),
    subtotalCents: Number(data.subtotal_cents),
    discountCents: Number(data.discount_cents),
    shippingCents: Number(data.shipping_cents),
    taxLines: taxes
      .filter((tax) => Number(tax.amountCents) > 0)
      .map((tax) => ({
        label: typeof tax.label === "string" ? tax.label : (tax.label?.[locale] ?? tax.type ?? "Taxe"),
        amountCents: Number(tax.amountCents),
      })),
    totalCents: Number(data.total_cents),
    refundedCents: Number(data.refunded_cents),
    shippingAddress: (data.shipping_address ?? null) as OrderEmailData["shippingAddress"],
    adminUrl: `${siteUrl}/fr/admin/commandes/${data.id}`,
  };
}

function linkSecret(): string | null {
  const env = getEnv();
  return env.email.linkSecret ?? null;
}

export function newsletterLinks(
  subscriberId: string,
  locale: EmailLocale,
  now = Date.now(),
): { confirmUrl: string; unsubscribeUrl: string; oneClickUrl: string } | null {
  const secret = linkSecret();
  if (!secret) return null;
  const { siteUrl } = getEnv();
  const confirm = signLink(secret, "newsletter_confirm", subscriberId, Math.floor(now / 1000) + CONFIRM_LINK_SECONDS);
  const unsubscribe = signLink(secret, "newsletter_unsubscribe", subscriberId);
  const confirmPath = locale === "fr" ? "/fr/infolettre/confirmation" : "/en/newsletter/confirm";
  const unsubscribePath = locale === "fr" ? "/fr/infolettre/desinscription" : "/en/newsletter/unsubscribe";
  return {
    confirmUrl: `${siteUrl}${confirmPath}?${new URLSearchParams(confirm as Record<string, string>).toString()}`,
    unsubscribeUrl: `${siteUrl}${unsubscribePath}?${new URLSearchParams(unsubscribe as Record<string, string>).toString()}`,
    oneClickUrl: `${siteUrl}/api/newsletter/unsubscribe?${new URLSearchParams(unsubscribe as Record<string, string>).toString()}`,
  };
}

/** Rebuilds what an email needs from the database. null = nothing to send anymore. */
async function templateData(client: SupabaseClient, row: OutboxRow, siteUrl: string): Promise<EmailData | null> {
  const p = row.payload ?? {};
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  switch (row.template) {
    case "newsletter_confirmation": {
      const id = text(p.subscriber_id);
      if (!id) return null;
      const { data } = await client.from("newsletter_subscribers").select("id, status").eq("id", id).maybeSingle();
      if (!data || data.status !== "pending") return null;
      const links = newsletterLinks(id, row.locale);
      return links ? { template: "newsletter_confirmation", confirmUrl: links.confirmUrl, unsubscribeUrl: links.unsubscribeUrl } : null;
    }
    case "order_confirmation":
    case "admin_new_order": {
      const order = await loadOrder(client, p.order_id, row.locale, siteUrl);
      return order ? { template: row.template, order } : null;
    }
    case "order_shipped": {
      const order = await loadOrder(client, p.order_id, row.locale, siteUrl);
      const { data: shipment } = await client.from("shipments").select("carrier, tracking_number, tracking_url").eq("id", text(p.shipment_id) ?? "").maybeSingle();
      if (!order || !shipment?.tracking_number) return null;
      return { template: "order_shipped", order, carrier: shipment.carrier, trackingNumber: shipment.tracking_number, trackingUrl: shipment.tracking_url };
    }
    case "order_cancelled": {
      const order = await loadOrder(client, p.order_id, row.locale, siteUrl);
      return order ? { template: "order_cancelled", order, reason: text(p.reason) } : null;
    }
    case "refund_processed": {
      const order = await loadOrder(client, p.order_id, row.locale, siteUrl);
      return order ? { template: "refund_processed", order, amountCents: Number(p.amount_cents) } : null;
    }
    case "admin_refund_failed":
    case "admin_extra_payment": {
      const order = await loadOrder(client, p.order_id, "fr", siteUrl);
      return order ? { template: row.template, order, amountCents: Number(p.amount_cents), reason: text(p.reason) } : null;
    }
    case "admin_dispute": {
      const order = await loadOrder(client, p.order_id, "fr", siteUrl);
      return order ? { template: "admin_dispute", order, amountCents: Number(p.amount_cents), reason: text(p.reason) ?? "", evidenceDueBy: text(p.evidence_due_by) } : null;
    }
    case "support_received":
      return { template: "support_received", reference: text(p.reference) ?? "", message: text(p.message) ?? "" };
    case "support_reply":
      return { template: "support_reply", reference: text(p.reference) ?? "", reply: text(p.reply) ?? "" };
    case "admin_support_urgent":
      return {
        template: "admin_support_urgent",
        reference: text(p.reference) ?? "",
        subject: text(p.subject) ?? "",
        excerpt: text(p.excerpt) ?? "",
        adminUrl: `${siteUrl}/fr/admin/${p.kind === "return" ? "retours" : "support"}/${text(p.request_id) ?? ""}`,
      };
    case "return_update": {
      const order = await loadOrder(client, p.order_id, row.locale, siteUrl);
      return order ? { template: "return_update", order, status: text(p.status) ?? "requested", note: text(p.note) } : null;
    }
    case "privacy_update": {
      const status = text(p.status) ?? "received";
      const requestId = text(p.request_id);
      let verifyUrl: string | null = null;
      if (status === "verifying" && requestId) {
        // The person proves she owns the address by clicking (link valid 7 days).
        const secret = linkSecret();
        if (!secret) return null;
        const link = signLink(secret, "privacy_verify", requestId, Math.floor(Date.now() / 1000) + CONFIRM_LINK_SECONDS);
        const path = row.locale === "fr" ? "/fr/demande-donnees-personnelles/verification" : "/en/privacy-request/verify";
        verifyUrl = `${siteUrl}${path}?${new URLSearchParams(link as Record<string, string>).toString()}`;
      }
      return { template: "privacy_update", kind: text(p.kind) ?? "access", status, note: text(p.note), reference: text(p.reference) ?? undefined, verifyUrl };
    }
    case "admin_privacy_request":
      return {
        template: "admin_privacy_request",
        reference: text(p.reference) ?? "",
        kind: text(p.kind) ?? "access",
        dueAt: text(p.due_at),
        adminUrl: `${siteUrl}/fr/admin/donnees-personnelles/${text(p.request_id) ?? ""}`,
      };
    default:
      return null;
  }
}

/**
 * Sends a small batch of queued emails. Outside production only the addresses
 * listed in EMAIL_ALLOWED_RECIPIENTS can receive anything; an hourly cap makes
 * any bulk sending impossible.
 */
export async function processEmailQueue(options: { limit?: number } = {}): Promise<QueueResult> {
  const env = getEnv();
  const result: QueueResult = { sent: 0, cancelled: 0, failed: 0 };
  if (env.email.mode === "off") return { ...result, reason: "off" };
  const client = getSupabaseServiceClient();
  if (!client || !env.email.configured || !env.email.apiKey || !env.email.from) return { ...result, reason: "not_configured" };

  const mode = env.email.mode === "live" ? "live" : "restricted";
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await client.from("email_outbox").select("id", { count: "exact", head: true }).eq("status", "sent").gte("sent_at", hourAgo);
  const room = HOURLY_CAP[mode] - (count ?? 0);
  if (room <= 0) return { ...result, reason: "hourly_cap" };

  const { data: claimed, error } = await client.rpc("claim_email_batch", { p_limit: Math.min(options.limit ?? 10, room, 50) });
  if (error || !claimed?.length) return result;

  const [store, overrides] = await Promise.all([loadStoreIdentity(client, env.siteUrl), loadOverrides(client)]);
  const complete = (id: string, status: "sent" | "retry" | "failed" | "cancelled", message?: string) =>
    client.rpc("complete_email", { p_id: id, p_status: status, p_error: message ?? null });

  for (const row of claimed as OutboxRow[]) {
    const to = row.to_email.toLowerCase();
    if (!canEmailRecipient(env.email, to)) {
      await complete(row.id, "cancelled", "destinataire non autorisé hors production (EMAIL_ALLOWED_RECIPIENTS)");
      result.cancelled += 1;
      continue;
    }
    if (mode === "live" && row.template.startsWith("newsletter") && !store.address) {
      await complete(row.id, "cancelled", "adresse postale de l'entreprise manquante (LCAP / CAN-SPAM)");
      result.cancelled += 1;
      continue;
    }

    let data: EmailData | null;
    try {
      data = await templateData(client, row, env.siteUrl);
    } catch (error) {
      await complete(row.id, "retry", `données : ${error instanceof Error ? error.message : "erreur"}`);
      result.failed += 1;
      continue;
    }
    if (!data) {
      await complete(row.id, "cancelled", "plus rien à envoyer (données absentes ou déjà traitées)");
      result.cancelled += 1;
      continue;
    }

    const rendered = renderEmail(data, { locale: row.locale, store, overrides });
    if (data.template === "newsletter_confirmation" && typeof row.payload?.subscriber_id === "string") {
      // One-click unsubscribe (RFC 8058) points to the API, which accepts POST.
      const oneClick = newsletterLinks(row.payload.subscriber_id, row.locale)?.oneClickUrl;
      if (oneClick) rendered.headers = { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
    }
    try {
      await sendViaResend(
        env.email.apiKey,
        {
          from: env.email.from,
          to,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          replyTo: env.email.replyTo ?? store.supportEmail ?? undefined,
          headers: rendered.headers,
        },
        `outbox:${row.id}`,
      );
      await complete(row.id, "sent");
      result.sent += 1;
    } catch (error) {
      const retryable = error instanceof EmailSendError ? error.retryable : true;
      await complete(row.id, retryable ? "retry" : "failed", error instanceof Error ? error.message : "erreur");
      result.failed += 1;
    }
  }
  return result;
}
