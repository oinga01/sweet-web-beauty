"use server";

import { z } from "zod";
import { parsePriceToCents } from "@/lib/admin/forms";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";
import { processEmailQueue } from "@/server/email/queue";
import { fulfillCheckoutSession, sendRefundToProvider, type RefundRow } from "@/server/payments/flows";
import { toCurrency } from "@/server/payments/gateway";
import { getPaymentDeps } from "@/server/payments/supabase-store";

const UNAVAILABLE: Record<string, string> = {
  payments_disabled: "Stripe n'est pas configuré (clé de test manquante ou PAYMENTS_MODE=disabled).",
  database_key_missing: "La clé serveur Supabase (SUPABASE_SECRET_KEY) manque dans .env.local.",
};

function refundRow(row: Record<string, unknown>): RefundRow {
  return {
    id: row.id as string,
    orderId: row.order_id as string,
    paymentId: row.payment_id as string,
    amountCents: Number(row.amount_cents),
    currency: toCurrency(row.currency as string) ?? "CAD",
    status: row.status as RefundRow["status"],
    providerRefundId: (row.provider_refund_id as string | null) ?? null,
  };
}

const MESSAGES = {
  succeeded: "Remboursement effectué : la cliente le verra sur son relevé sous 5 à 10 jours ouvrables. Un courriel lui est envoyé.",
  pending: "Remboursement envoyé à Stripe, en attente de confirmation (mise à jour automatique).",
  failed: "Stripe a refusé ce remboursement : rien n'a été remboursé. Détails dans le tableau de bord Stripe.",
};

/**
 * Full or partial refund. The reservation is made AS THE ADMIN (the database
 * checks refunds.manage + MFA and the refundable ceiling), then sent to Stripe
 * with our refund id as idempotency key: a double click never refunds twice.
 */
export async function refundOrder(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const payment = getPaymentDeps();
  if (!payment.ok) return KO(UNAVAILABLE[payment.reason]!);

  const parsed = z
    .object({
      orderId: z.uuid(),
      idempotencyKey: z.uuid(),
      reason: z.string().trim().min(3).max(500),
      confirm: z.literal("on"),
      returnRequestId: z.uuid().nullable(),
    })
    .safeParse({
      returnRequestId: formData.get("returnRequestId") || null,
      orderId: formData.get("orderId"),
      idempotencyKey: formData.get("idempotencyKey"),
      reason: formData.get("reason"),
      confirm: formData.get("confirm"),
    });
  const amount = parsePriceToCents(formData.get("amount"));
  if (!parsed.success || amount === null || Number.isNaN(amount) || amount <= 0) {
    return KO("Indiquez le montant (ex. 12,50), le motif, et cochez la confirmation.");
  }

  const { data: reserved, error } = await ctx.supabase.rpc("request_refund", {
    p_order_id: parsed.data.orderId,
    p_amount_cents: amount,
    p_reason: parsed.data.reason,
    p_idempotency_key: `admin:${parsed.data.idempotencyKey}`,
    p_return_request_id: parsed.data.returnRequestId,
  });
  if (error || !reserved) {
    if (/exceeds the refundable amount/.test(error?.message ?? "")) return KO("Montant supérieur à ce qui reste remboursable sur cette commande.");
    if (/no captured payment/.test(error?.message ?? "")) return KO("Aucun paiement encaissé sur cette commande : rien à rembourser.");
    return KO(friendly(error));
  }
  const refund = refundRow(reserved as Record<string, unknown>);

  const { data: captured } = await ctx.supabase.from("payments").select("provider_payment_id").eq("id", refund.paymentId).maybeSingle();
  if (!captured?.provider_payment_id) return KO("Paiement Stripe introuvable pour ce remboursement.");

  try {
    const result = await sendRefundToProvider(payment.deps, refund, captured.provider_payment_id);
    await processEmailQueue({ limit: 5 }).catch(() => undefined);
    return result === "failed" ? KO(MESSAGES.failed) : OK(MESSAGES[result]);
  } catch {
    return KO("Stripe ne répond pas : le remboursement est réservé mais pas encore envoyé. Utilisez « Relancer » dans un instant.");
  }
}

/** Re-sends a refund still pending (network issue): same idempotency key, never a double refund. */
export async function retryRefund(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const payment = getPaymentDeps();
  if (!payment.ok) return KO(UNAVAILABLE[payment.reason]!);
  const id = z.uuid().safeParse(formData.get("refundId"));
  if (!id.success) return KO("Remboursement introuvable.");
  const { data: row } = await ctx.supabase.from("refunds").select("*").eq("id", id.data).maybeSingle();
  if (!row) return DENIED;
  const refund = refundRow(row);
  if (refund.status !== "pending") return OK("Ce remboursement est déjà finalisé.");
  const { data: captured } = await ctx.supabase.from("payments").select("provider_payment_id").eq("id", refund.paymentId).maybeSingle();
  if (!captured?.provider_payment_id) return KO("Paiement Stripe introuvable.");
  try {
    const result = await sendRefundToProvider(payment.deps, refund, captured.provider_payment_id);
    return result === "failed" ? KO(MESSAGES.failed) : OK(MESSAGES[result]);
  } catch {
    return KO("Stripe ne répond toujours pas. Réessayez plus tard.");
  }
}

/** Asks Stripe directly for the state of the order's payment pages (no webhook needed). */
export async function verifyPayment(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const payment = getPaymentDeps();
  if (!payment.ok) return KO(UNAVAILABLE[payment.reason]!);
  const id = z.uuid().safeParse(formData.get("orderId"));
  if (!id.success) return KO("Commande introuvable.");
  const { data: sessions } = await ctx.supabase
    .from("payments")
    .select("provider_checkout_id")
    .eq("order_id", id.data)
    .eq("status", "pending")
    .not("provider_checkout_id", "is", null);
  if (!sessions?.length) return OK("Aucune page de paiement en attente pour cette commande.");
  const results: string[] = [];
  for (const session of sessions) {
    try {
      const info = await payment.deps.gateway.retrieveCheckoutSession(session.provider_checkout_id as string);
      results.push(await fulfillCheckoutSession(payment.deps, info));
    } catch {
      results.push("error");
    }
  }
  await processEmailQueue({ limit: 5 }).catch(() => undefined);
  if (results.includes("paid")) return OK("Paiement confirmé par Stripe : la commande est payée.");
  if (results.includes("error")) return KO("Stripe n'a pas pu être interrogé. Réessayez.");
  if (results.includes("expired")) return OK("La page de paiement a expiré sans paiement.");
  return OK("Pas encore payé selon Stripe.");
}

/** Cancels an order not yet shipped. A paid order is refunded separately (above). */
export async function cancelOrder(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ orderId: z.uuid(), reason: z.string().trim().min(3).max(500), confirm: z.literal("on") })
    .safeParse({ orderId: formData.get("orderId"), reason: formData.get("reason"), confirm: formData.get("confirm") });
  if (!parsed.success) return KO("Indiquez le motif d'annulation et cochez la confirmation.");
  const notify = formData.get("notify") === "on";

  const { data: openSessions } = await ctx.supabase
    .from("payments")
    .select("provider_checkout_id")
    .eq("order_id", parsed.data.orderId)
    .eq("status", "pending")
    .not("provider_checkout_id", "is", null);
  const { data, error } = await ctx.supabase.rpc("cancel_order", {
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
    p_notify: notify,
  });
  if (error) return KO(friendly(error));
  if (data === "already_shipped") return KO("Impossible : la commande est déjà expédiée. Utilisez un retour puis un remboursement.");
  if (data === "already_cancelled") return OK("Cette commande était déjà annulée.");
  if (data !== "cancelled") return KO("Commande introuvable.");

  // Close any payment page still open at Stripe so it can no longer be paid.
  const payment = getPaymentDeps();
  if (payment.ok) {
    for (const session of openSessions ?? []) {
      await payment.deps.gateway.expireCheckoutSession(session.provider_checkout_id as string).catch(() => undefined);
    }
  }
  await processEmailQueue({ limit: 5 }).catch(() => undefined);
  return OK(notify ? "Commande annulée ; la cliente est prévenue par courriel." : "Commande annulée.");
}
