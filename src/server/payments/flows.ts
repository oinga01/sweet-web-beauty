import type Stripe from "stripe";
import type { DraftItem, DraftOrder, PaymentPageLine } from "@/lib/domain/order-draft";
import {
  disputeInfo,
  refundInfo,
  sessionInfo,
  type CheckoutSessionInfo,
  type Currency,
  type DisputeInfo,
  type PaymentGateway,
  type RefundInfo,
} from "./gateway";

// Payment flows shared by the checkout, the signed Stripe notifications, the
// confirmation page and the admin. They only talk to interfaces, so the whole
// logic is unit-tested with fakes; every database step is idempotent.

export type MarkPaidResult =
  | "paid"
  | "already_paid"
  | "duplicate_payment"
  | "order_cancelled"
  | "order_not_found"
  | "amount_mismatch"
  | "livemode_mismatch";

export interface OrderSummary {
  id: string;
  orderNumber: string;
  email: string;
  locale: "fr" | "en";
  totalCents: number;
  currency: Currency;
  paymentStatus: string;
  cancelled: boolean;
  livemode: boolean;
}

export interface RefundRow {
  id: string;
  orderId: string;
  paymentId: string;
  amountCents: number;
  currency: Currency;
  status: "pending" | "succeeded" | "failed" | "cancelled";
  providerRefundId: string | null;
}

export interface PaymentStore {
  createOrder(order: DraftOrder, items: DraftItem[]): Promise<{ orderId: string; orderNumber: string; totalCents: number; created: boolean }>;
  replaceableOrders(attemptId: string, keepOrderId: string): Promise<{ orderId: string; openSessionIds: string[] }[]>;
  cancelOrder(orderId: string, reason: string, notify: boolean): Promise<string>;
  orderSummary(orderId: string): Promise<OrderSummary | null>;
  sessionsFor(orderId: string): Promise<{ sessionId: string; status: string }[]>;
  registerSession(orderId: string, sessionId: string, amountCents: number, currency: Currency, livemode: boolean): Promise<void>;
  closeSession(sessionId: string): Promise<void>;
  markPaid(p: { orderId: string; paymentIntentId: string; sessionId: string; amountCents: number; currency: Currency; livemode: boolean }): Promise<MarkPaidResult>;
  markFailed(orderId: string, code: string | null): Promise<void>;
  recordExtraPayment(p: {
    orderId: string;
    paymentIntentId: string;
    sessionId: string;
    amountCents: number;
    currency: Currency;
    livemode: boolean;
    reason: string;
  }): Promise<void>;
  recordEvent(e: { id: string; type: string; livemode: boolean; payload: Record<string, unknown> }): Promise<"new" | "retry" | "duplicate">;
  completeEvent(eventId: string, status: "processed" | "ignored" | "failed", error?: string): Promise<void>;
  orderIdForPaymentIntent(paymentIntentId: string): Promise<string | null>;
  findRefund(by: { id?: string; providerRefundId?: string }): Promise<RefundRow | null>;
  reserveRefund(p: { orderId: string; amountCents: number; reason: string; idempotencyKey: string }): Promise<RefundRow>;
  applyRefundResult(refundId: string, status: "succeeded" | "failed", providerRefundId?: string): Promise<void>;
  upsertDispute(dispute: DisputeInfo): Promise<string>;
}

export interface PaymentDeps {
  gateway: PaymentGateway;
  store: PaymentStore;
  mode: "test" | "live";
}

const PAID = ["paid", "partially_refunded", "refunded"];

// ---------------------------------------------------------------- Checkout

export interface StartCheckoutParams {
  draft: { order: DraftOrder; items: DraftItem[] };
  attemptId: string;
  orderNumberLabel?: string;
  pageLines: PaymentPageLine[];
  discountLabel: string;
  /** May contain {CHECKOUT_SESSION_ID}, replaced by Stripe. */
  successUrl: string;
  cancelUrl: string;
  now: Date;
}

export type StartCheckoutOutcome =
  | { kind: "redirect"; url: string; orderNumber: string }
  | { kind: "already_paid"; sessionId: string | null; orderNumber: string }
  | { kind: "error"; error: "order_cancelled" | "amount_mismatch" | "session_failed" };

export async function startCheckoutFlow(deps: PaymentDeps, p: StartCheckoutParams): Promise<StartCheckoutOutcome> {
  const created = await deps.store.createOrder(p.draft.order, p.draft.items);
  const summary = await deps.store.orderSummary(created.orderId);
  if (!summary || summary.cancelled) return { kind: "error", error: "order_cancelled" };
  if (summary.totalCents !== p.draft.order.total_cents) return { kind: "error", error: "amount_mismatch" };

  const sessions = await deps.store.sessionsFor(created.orderId);
  if (PAID.includes(summary.paymentStatus)) {
    return { kind: "already_paid", sessionId: sessions.find((s) => s.status !== "cancelled")?.sessionId ?? null, orderNumber: summary.orderNumber };
  }

  if (created.created) {
    // The cart changed since the last attempt: the previous unpaid order is replaced.
    for (const old of await deps.store.replaceableOrders(p.attemptId, created.orderId)) {
      await deps.store.cancelOrder(old.orderId, "Panier modifié avant le paiement", false);
      for (const sessionId of old.openSessionIds) await deps.gateway.expireCheckoutSession(sessionId).catch(() => undefined);
    }
  }

  // At most one open payment page per order: reuse it while it is valid.
  for (const session of sessions.filter((s) => s.status === "pending")) {
    const info = await deps.gateway.retrieveCheckoutSession(session.sessionId);
    if (info.status === "open" && info.url && info.amountTotal === summary.totalCents) {
      return { kind: "redirect", url: info.url, orderNumber: summary.orderNumber };
    }
    if (info.status === "complete") {
      await fulfillCheckoutSession(deps, info);
      return { kind: "already_paid", sessionId: info.id, orderNumber: summary.orderNumber };
    }
    if (info.status === "open") await deps.gateway.expireCheckoutSession(info.id).catch(() => undefined);
    await deps.store.closeSession(session.sessionId);
  }

  let session: CheckoutSessionInfo;
  try {
    session = await deps.gateway.createCheckoutSession({
      orderId: created.orderId,
      orderNumber: summary.orderNumber,
      email: p.draft.order.email,
      locale: p.draft.order.locale,
      currency: p.draft.order.currency,
      lines: p.pageLines,
      discountCents: p.draft.order.discount_cents,
      discountLabel: p.discountLabel,
      successUrl: p.successUrl,
      cancelUrl: p.cancelUrl,
      expiresAt: Math.floor(p.now.getTime() / 1000) + 60 * 60,
      idempotencyKey: `checkout:${created.orderId}:${p.now.getTime()}`,
    });
  } catch {
    return { kind: "error", error: "session_failed" };
  }

  // The payment page must charge exactly the order total computed by the server.
  if (session.amountTotal !== summary.totalCents || session.currency !== summary.currency || !session.url) {
    await deps.gateway.expireCheckoutSession(session.id).catch(() => undefined);
    return { kind: "error", error: "amount_mismatch" };
  }
  await deps.store.registerSession(created.orderId, session.id, session.amountTotal, summary.currency, session.livemode);
  return { kind: "redirect", url: session.url, orderNumber: summary.orderNumber };
}

// ---------------------------------------------------------------- Confirmation

export type FulfillResult = MarkPaidResult | "not_paid" | "expired" | "unknown_order";

/**
 * Records a paid session. Called by the signed notification AND by the
 * confirmation page (which asks Stripe directly): both paths are idempotent.
 */
export async function fulfillCheckoutSession(deps: PaymentDeps, session: CheckoutSessionInfo): Promise<FulfillResult> {
  if (!session.orderId) return "unknown_order";
  if (session.paymentStatus !== "paid") {
    if (session.status === "expired") {
      await deps.store.closeSession(session.id);
      return "expired";
    }
    return "not_paid";
  }
  if (!session.paymentIntentId || session.amountTotal === null || !session.currency) return "unknown_order";

  const result = await deps.store.markPaid({
    orderId: session.orderId,
    paymentIntentId: session.paymentIntentId,
    sessionId: session.id,
    amountCents: session.amountTotal,
    currency: session.currency,
    livemode: session.livemode,
  });

  if (result === "duplicate_payment" || result === "order_cancelled") {
    // Money must never be kept twice: the extra payment is refunded at once.
    const refund = await deps.gateway.createRefund({
      paymentIntentId: session.paymentIntentId,
      amountCents: session.amountTotal,
      idempotencyKey: `extra-payment:${session.paymentIntentId}`,
      metadata: { order_id: session.orderId, kind: "extra_payment", reason: result },
    });
    if (refund.status === "failed" || refund.status === "canceled") {
      throw new Error(`Automatic refund of ${session.paymentIntentId} failed`);
    }
    await deps.store.recordExtraPayment({
      orderId: session.orderId,
      paymentIntentId: session.paymentIntentId,
      sessionId: session.id,
      amountCents: session.amountTotal,
      currency: session.currency,
      livemode: session.livemode,
      reason: result === "duplicate_payment" ? "double paiement" : "commande annulée",
    });
  }
  return result;
}

// ---------------------------------------------------------------- Refunds

/** Stripe answered and the answer is final (invalid request, card error): no point retrying. */
function isDefinitiveProviderError(error: unknown): boolean {
  const type = (error as { type?: string } | null)?.type;
  return type === "StripeInvalidRequestError" || type === "StripeCardError" || type === "StripePermissionError";
}

/**
 * Sends a reserved refund to Stripe. The idempotency key is our refund id: a
 * retry, a double click or a crash never refunds twice.
 */
export async function sendRefundToProvider(
  deps: PaymentDeps,
  refund: RefundRow,
  paymentIntentId: string,
): Promise<"succeeded" | "pending" | "failed"> {
  if (refund.status !== "pending") return refund.status === "succeeded" ? "succeeded" : "failed";
  let info: RefundInfo;
  try {
    info = await deps.gateway.createRefund({
      paymentIntentId,
      amountCents: refund.amountCents,
      idempotencyKey: `refund:${refund.id}`,
      metadata: { refund_id: refund.id, order_id: refund.orderId },
    });
  } catch (error) {
    if (isDefinitiveProviderError(error)) {
      await deps.store.applyRefundResult(refund.id, "failed");
      return "failed";
    }
    throw error;
  }
  if (info.status === "succeeded") {
    await deps.store.applyRefundResult(refund.id, "succeeded", info.id);
    return "succeeded";
  }
  if (info.status === "failed" || info.status === "canceled") {
    await deps.store.applyRefundResult(refund.id, "failed", info.id);
    return "failed";
  }
  return "pending";
}

/** Applies a refund reported by Stripe (ours, or one made from the Stripe dashboard). */
export async function syncRefund(deps: PaymentDeps, info: RefundInfo): Promise<"processed" | "ignored"> {
  if (info.kind === "extra_payment") return "ignored";
  let refund = info.refundId ? await deps.store.findRefund({ id: info.refundId }) : null;
  refund ??= await deps.store.findRefund({ providerRefundId: info.id });
  if (!refund) {
    if (info.status !== "succeeded" && info.status !== "pending") return "ignored";
    const orderId = info.paymentIntentId ? await deps.store.orderIdForPaymentIntent(info.paymentIntentId) : null;
    if (!orderId) return "ignored";
    refund = await deps.store.reserveRefund({
      orderId,
      amountCents: info.amountCents,
      reason: "Remboursement effectué depuis le tableau de bord Stripe",
      idempotencyKey: `stripe:${info.id}`,
    });
  }
  if (refund.status !== "pending") return "processed";
  if (info.status === "succeeded") await deps.store.applyRefundResult(refund.id, "succeeded", info.id);
  else if (info.status === "failed" || info.status === "canceled") await deps.store.applyRefundResult(refund.id, "failed", info.id);
  return "processed";
}

// ---------------------------------------------------------------- Notifications

/** What is kept of an event: identifiers and amounts, never customer details. */
function eventPayload(event: Stripe.Event): Record<string, unknown> {
  const object = event.data.object as unknown as Record<string, unknown>;
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  return {
    object: object.object,
    id: object.id,
    status: object.status ?? null,
    amount: object.amount ?? object.amount_total ?? null,
    currency: object.currency ?? null,
    order_id: metadata.order_id ?? null,
    created: event.created,
  };
}

export async function handleStripeEvent(deps: PaymentDeps, event: Stripe.Event): Promise<"processed" | "ignored" | "duplicate"> {
  const seen = await deps.store.recordEvent({ id: event.id, type: event.type, livemode: event.livemode, payload: eventPayload(event) });
  if (seen === "duplicate") return "duplicate";

  // A real-money event is never processed by a test installation (and vice versa).
  if (event.livemode !== (deps.mode === "live")) {
    await deps.store.completeEvent(event.id, "ignored", "livemode mismatch");
    return "ignored";
  }

  try {
    let outcome: "processed" | "ignored" = "processed";
    let note: string | undefined;
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const result = await fulfillCheckoutSession(deps, sessionInfo(event.data.object as Stripe.Checkout.Session));
        if (result === "not_paid" || result === "unknown_order") outcome = "ignored";
        if (result === "amount_mismatch" || result === "livemode_mismatch") note = result;
        break;
      }
      case "checkout.session.async_payment_failed": {
        const info = sessionInfo(event.data.object as Stripe.Checkout.Session);
        if (info.orderId) await deps.store.markFailed(info.orderId, "async_payment_failed");
        break;
      }
      case "checkout.session.expired":
        await deps.store.closeSession((event.data.object as Stripe.Checkout.Session).id);
        break;
      case "payment_intent.payment_failed": {
        const intent = event.data.object as Stripe.PaymentIntent;
        const orderId = intent.metadata?.order_id;
        const error = intent.last_payment_error;
        if (orderId) await deps.store.markFailed(orderId, error?.decline_code ?? error?.code ?? "payment_failed");
        else outcome = "ignored";
        break;
      }
      case "refund.created":
      case "refund.updated":
      case "refund.failed":
        outcome = await syncRefund(deps, refundInfo(event.data.object as Stripe.Refund));
        break;
      case "charge.dispute.created":
      case "charge.dispute.updated":
      case "charge.dispute.closed": {
        const result = await deps.store.upsertDispute(disputeInfo(event.data.object as Stripe.Dispute));
        if (result === "payment_not_found") outcome = "ignored";
        break;
      }
      default:
        outcome = "ignored";
    }
    await deps.store.completeEvent(event.id, outcome, note);
    return outcome;
  } catch (error) {
    await deps.store.completeEvent(event.id, "failed", error instanceof Error ? error.message.slice(0, 500) : "error");
    throw error;
  }
}
