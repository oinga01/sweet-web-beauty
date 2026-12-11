import "server-only";
import type { Currency } from "@/lib/domain/types";
import { adminPageClient } from "./guard";

// Admin reads for payments, refunds and disputes (RLS: orders.manage /
// refunds.manage + MFA session).

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

export interface AdminPayment {
  id: string;
  providerPaymentId: string | null;
  providerCheckoutId: string | null;
  status: string;
  amountCents: number;
  refundedCents: number;
  currency: Currency;
  livemode: boolean;
  failureCode: string | null;
  succeededAt: string | null;
  createdAt: string;
}

export interface AdminRefund {
  id: string;
  amountCents: number;
  currency: Currency;
  reason: string;
  status: string;
  providerRefundId: string | null;
  returnRequestId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AdminDispute {
  id: string;
  amountCents: number;
  currency: Currency;
  reason: string | null;
  status: string;
  evidenceDueBy: string | null;
  createdAt: string;
}

export interface AdminOrderPayments {
  cancelledAt: string | null;
  payments: AdminPayment[];
  refunds: AdminRefund[];
  disputes: AdminDispute[];
  /** What can still be refunded on the captured payment (pending refunds included). */
  refundableCents: number;
  hasOpenSession: boolean;
}

const toPayment = (p: Record<string, unknown>): AdminPayment => ({
  id: p.id as string,
  providerPaymentId: (p.provider_payment_id as string | null) ?? null,
  providerCheckoutId: (p.provider_checkout_id as string | null) ?? null,
  status: p.status as string,
  amountCents: Number(p.amount_cents),
  refundedCents: Number(p.refunded_cents),
  currency: p.currency as Currency,
  livemode: Boolean(p.livemode),
  failureCode: (p.failure_code as string | null) ?? null,
  succeededAt: (p.succeeded_at as string | null) ?? null,
  createdAt: p.created_at as string,
});

const toRefund = (r: Record<string, unknown>): AdminRefund => ({
  id: r.id as string,
  amountCents: Number(r.amount_cents),
  currency: r.currency as Currency,
  reason: r.reason as string,
  status: r.status as string,
  providerRefundId: (r.provider_refund_id as string | null) ?? null,
  returnRequestId: (r.return_request_id as string | null) ?? null,
  createdAt: r.created_at as string,
  completedAt: (r.completed_at as string | null) ?? null,
});

export async function getAdminOrderPayments(orderId: string): Promise<AdminOrderPayments> {
  const { supabase } = await adminPageClient();
  const [order, payments, refunds, disputes] = await Promise.all([
    supabase.from("orders").select("cancelled_at").eq("id", orderId).maybeSingle(),
    supabase.from("payments").select("*").eq("order_id", orderId).order("created_at"),
    supabase.from("refunds").select("*").eq("order_id", orderId).order("created_at"),
    supabase.from("disputes").select("*").eq("order_id", orderId).order("created_at"),
  ]);
  if (order.error) fail("order", order.error);
  if (payments.error) fail("payments", payments.error);
  if (refunds.error) fail("refunds", refunds.error);
  if (disputes.error) fail("disputes", disputes.error);

  const paymentRows = (payments.data ?? []).map(toPayment);
  const refundRows = (refunds.data ?? []).map(toRefund);
  // Same rule as the database: the first captured payment is the one refunded.
  const captured = paymentRows.find((p) => p.status === "succeeded" || p.status === "partially_refunded");
  const committed = captured
    ? refundRows.filter((r) => r.status === "pending" || r.status === "succeeded").reduce((sum, r) => sum + r.amountCents, 0)
    : 0;

  return {
    cancelledAt: order.data?.cancelled_at ?? null,
    payments: paymentRows,
    refunds: refundRows,
    disputes: (disputes.data ?? []).map((d) => ({
      id: d.id,
      amountCents: Number(d.amount_cents),
      currency: d.currency,
      reason: d.reason,
      status: d.status,
      evidenceDueBy: d.evidence_due_by,
      createdAt: d.created_at,
    })),
    refundableCents: captured ? Math.max(0, captured.amountCents - committed) : 0,
    hasOpenSession: paymentRows.some((p) => p.status === "pending" && p.providerCheckoutId),
  };
}

export interface TransactionRow {
  kind: "payment" | "refund";
  id: string;
  orderId: string;
  orderNumber: string;
  status: string;
  amountCents: number;
  currency: Currency;
  livemode: boolean;
  reference: string | null;
  label: string | null;
  createdAt: string;
}

export async function listTransactions(view: "paiements" | "remboursements", status?: string): Promise<TransactionRow[]> {
  const { supabase } = await adminPageClient();
  if (view === "remboursements") {
    let query = supabase
      .from("refunds")
      .select("id, order_id, status, amount_cents, currency, reason, provider_refund_id, created_at, orders ( order_number, livemode )")
      .order("created_at", { ascending: false })
      .limit(500);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) fail("refunds", error);
    return (data ?? []).map((r) => {
      const order = r.orders as unknown as { order_number: string; livemode: boolean } | null;
      return {
        kind: "refund",
        id: r.id,
        orderId: r.order_id,
        orderNumber: order?.order_number ?? "—",
        status: r.status,
        amountCents: Number(r.amount_cents),
        currency: r.currency,
        livemode: Boolean(order?.livemode),
        reference: r.provider_refund_id,
        label: r.reason,
        createdAt: r.created_at,
      };
    });
  }
  let query = supabase
    .from("payments")
    .select("id, order_id, status, amount_cents, refunded_cents, currency, livemode, provider_payment_id, failure_code, created_at, orders!payments_order_id_fkey ( order_number )")
    .order("created_at", { ascending: false })
    .limit(500);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) fail("payments", error);
  return (data ?? []).map((p) => ({
    kind: "payment",
    id: p.id,
    orderId: p.order_id,
    orderNumber: (p.orders as unknown as { order_number: string } | null)?.order_number ?? "—",
    status: p.status,
    amountCents: Number(p.amount_cents),
    currency: p.currency,
    livemode: p.livemode,
    reference: p.provider_payment_id,
    label: p.failure_code,
    createdAt: p.created_at,
  }));
}
