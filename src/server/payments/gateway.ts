import type Stripe from "stripe";

// Everything the store needs from a payment provider. The rest of the code only
// sees this interface: tests use a fake, production uses Stripe.

export type Currency = "CAD" | "USD";

export interface CheckoutSessionInfo {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  paymentStatus: "paid" | "unpaid" | "no_payment_required";
  paymentIntentId: string | null;
  amountTotal: number | null;
  currency: Currency | null;
  livemode: boolean;
  orderId: string | null;
}

export interface RefundInfo {
  id: string;
  status: "pending" | "requires_action" | "succeeded" | "failed" | "canceled";
  amountCents: number;
  paymentIntentId: string | null;
  /** Our refund id when the refund was created by the store. */
  refundId: string | null;
  /** "extra_payment" for automatic refunds of double payments. */
  kind: string | null;
}

export interface DisputeInfo {
  id: string;
  paymentIntentId: string | null;
  amountCents: number;
  currency: Currency | null;
  reason: string;
  status: "open" | "under_review" | "won" | "lost" | "closed";
  evidenceDueBy: string | null;
}

export interface CreateSessionParams {
  orderId: string;
  orderNumber: string;
  email: string;
  locale: "fr" | "en";
  currency: Currency;
  lines: { name: string; unitAmountCents: number; quantity: number }[];
  discountCents: number;
  discountLabel: string;
  successUrl: string;
  cancelUrl: string;
  /** Unix seconds; Stripe accepts 30 minutes to 24 hours. */
  expiresAt: number;
  idempotencyKey: string;
}

export interface PaymentGateway {
  createCheckoutSession(params: CreateSessionParams): Promise<CheckoutSessionInfo>;
  retrieveCheckoutSession(sessionId: string): Promise<CheckoutSessionInfo>;
  expireCheckoutSession(sessionId: string): Promise<void>;
  createRefund(params: {
    paymentIntentId: string;
    amountCents: number;
    idempotencyKey: string;
    metadata: Record<string, string>;
  }): Promise<RefundInfo>;
  /** Verifies the signature and returns the event, or throws. */
  constructEvent(rawBody: string, signature: string): Stripe.Event;
}

export function toCurrency(value: string | null | undefined): Currency | null {
  const upper = (value ?? "").toUpperCase();
  return upper === "CAD" || upper === "USD" ? upper : null;
}

export function sessionInfo(session: Stripe.Checkout.Session): CheckoutSessionInfo {
  const intent = session.payment_intent;
  return {
    id: session.id,
    url: session.url ?? null,
    status: (session.status ?? "open") as CheckoutSessionInfo["status"],
    paymentStatus: session.payment_status as CheckoutSessionInfo["paymentStatus"],
    paymentIntentId: typeof intent === "string" ? intent : (intent?.id ?? null),
    amountTotal: session.amount_total ?? null,
    currency: toCurrency(session.currency),
    livemode: session.livemode,
    orderId: session.metadata?.order_id ?? session.client_reference_id ?? null,
  };
}

export function refundInfo(refund: Stripe.Refund): RefundInfo {
  const intent = refund.payment_intent;
  return {
    id: refund.id,
    status: (refund.status ?? "pending") as RefundInfo["status"],
    amountCents: refund.amount,
    paymentIntentId: typeof intent === "string" ? intent : (intent?.id ?? null),
    refundId: refund.metadata?.refund_id ?? null,
    kind: refund.metadata?.kind ?? null,
  };
}

const DISPUTE_STATUS: Record<string, DisputeInfo["status"]> = {
  warning_needs_response: "open",
  needs_response: "open",
  warning_under_review: "under_review",
  under_review: "under_review",
  won: "won",
  lost: "lost",
  warning_closed: "closed",
};

export function disputeInfo(dispute: Stripe.Dispute): DisputeInfo {
  const intent = dispute.payment_intent;
  return {
    id: dispute.id,
    paymentIntentId: typeof intent === "string" ? intent : (intent?.id ?? null),
    amountCents: dispute.amount,
    currency: toCurrency(dispute.currency),
    reason: dispute.reason ?? "unknown",
    status: DISPUTE_STATUS[dispute.status] ?? "open",
    evidenceDueBy: dispute.evidence_details?.due_by ? new Date(dispute.evidence_details.due_by * 1000).toISOString() : null,
  };
}
