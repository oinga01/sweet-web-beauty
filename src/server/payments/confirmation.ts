import "server-only";
import { processEmailQueue } from "@/server/email/queue";
import { fulfillCheckoutSession } from "./flows";
import type { Currency } from "./gateway";
import { getPaymentDeps } from "./supabase-store";

export type CheckoutReturn =
  | { kind: "paid"; orderNumber: string; maskedEmail: string; totalCents: number; currency: Currency; test: boolean }
  | { kind: "pending"; orderNumber: string }
  | { kind: "unknown" };

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;
const PAID = ["paid", "partially_refunded", "refunded"];

/** "alice@example.com" → "a•••e@example.com": enough to recognise it, not to read it. */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  if (!domain) return "•••";
  const visible = name.length <= 2 ? name.slice(0, 1) : `${name.slice(0, 1)}•••${name.slice(-1)}`;
  return `${visible}@${domain}`;
}

/**
 * Return from Stripe. The session is read from Stripe with the secret key (the
 * browser cannot fake it) and recorded idempotently, so the order is confirmed
 * even before — or without — the webhook.
 */
export async function confirmCheckoutReturn(sessionId: string | null): Promise<CheckoutReturn> {
  if (!sessionId || !SESSION_ID.test(sessionId)) return { kind: "unknown" };
  const payment = getPaymentDeps();
  if (!payment.ok) return { kind: "unknown" };

  let session;
  try {
    session = await payment.deps.gateway.retrieveCheckoutSession(sessionId);
  } catch {
    return { kind: "unknown" };
  }
  if (!session.orderId) return { kind: "unknown" };
  if (session.paymentStatus === "paid") {
    await fulfillCheckoutSession(payment.deps, session).catch((error) =>
      console.error("[checkout return] fulfillment failed", error instanceof Error ? error.message : error),
    );
    await processEmailQueue({ limit: 5 }).catch(() => undefined);
  }

  const order = await payment.deps.store.orderSummary(session.orderId);
  if (!order) return { kind: "unknown" };
  if (PAID.includes(order.paymentStatus)) {
    return {
      kind: "paid",
      orderNumber: order.orderNumber,
      maskedEmail: maskEmail(order.email),
      totalCents: order.totalCents,
      currency: order.currency,
      test: !order.livemode,
    };
  }
  return { kind: "pending", orderNumber: order.orderNumber };
}
