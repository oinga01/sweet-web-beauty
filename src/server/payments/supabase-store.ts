import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { toCurrency } from "./gateway";
import type { PaymentDeps, PaymentStore, RefundRow } from "./flows";
import { getStripeGateway } from "./stripe-gateway";

type Row = Record<string, unknown>;

function toRefund(row: Row): RefundRow {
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

/** Database side of the payment flows, through the trusted server client. */
export function createSupabasePaymentStore(client: SupabaseClient): PaymentStore {
  async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(`${fn} failed: ${error.message}`);
    return data as T;
  }

  return {
    async createOrder(order, items) {
      const rows = await rpc<Row[]>("create_checkout_order", { p_order: order, p_items: items });
      const row = rows[0];
      if (!row) throw new Error("create_checkout_order returned nothing");
      return {
        orderId: row.order_id as string,
        orderNumber: row.order_number as string,
        totalCents: Number(row.total_cents),
        created: Boolean(row.created),
      };
    },

    async replaceableOrders(attemptId, keepOrderId) {
      const { data, error } = await client
        .from("orders")
        .select("id, payments!payments_order_id_fkey ( provider_checkout_id, status )")
        .like("checkout_reference", `${attemptId}:%`)
        .neq("id", keepOrderId)
        .in("payment_status", ["pending", "failed"])
        .is("cancelled_at", null);
      if (error) throw new Error(`replaceable orders: ${error.message}`);
      return (data ?? []).map((row) => ({
        orderId: row.id as string,
        openSessionIds: ((row.payments ?? []) as Row[])
          .filter((p) => p.status === "pending" && p.provider_checkout_id)
          .map((p) => p.provider_checkout_id as string),
      }));
    },

    cancelOrder: (orderId, reason, notify) => rpc<string>("cancel_order", { p_order_id: orderId, p_reason: reason, p_notify: notify }),

    async orderSummary(orderId) {
      const { data, error } = await client
        .from("orders")
        .select("id, order_number, email, locale, total_cents, currency, payment_status, cancelled_at, livemode")
        .eq("id", orderId)
        .maybeSingle();
      if (error) throw new Error(`order summary: ${error.message}`);
      if (!data) return null;
      return {
        id: data.id,
        orderNumber: data.order_number,
        email: data.email,
        locale: data.locale,
        totalCents: Number(data.total_cents),
        currency: toCurrency(data.currency) ?? "CAD",
        paymentStatus: data.payment_status,
        cancelled: data.cancelled_at !== null,
        livemode: data.livemode,
      };
    },

    async sessionsFor(orderId) {
      const { data, error } = await client
        .from("payments")
        .select("provider_checkout_id, status")
        .eq("order_id", orderId)
        .not("provider_checkout_id", "is", null)
        .order("created_at", { ascending: false });
      if (error) throw new Error(`sessions: ${error.message}`);
      return (data ?? []).map((row) => ({ sessionId: row.provider_checkout_id as string, status: row.status as string }));
    },

    registerSession: (orderId, sessionId, amountCents, currency, livemode) =>
      rpc("register_checkout_session", {
        p_order_id: orderId,
        p_session_id: sessionId,
        p_amount_cents: amountCents,
        p_currency: currency,
        p_livemode: livemode,
      }),

    closeSession: (sessionId) => rpc("close_checkout_session", { p_session_id: sessionId }),

    markPaid: (p) =>
      rpc("mark_order_paid", {
        p_order_id: p.orderId,
        p_provider: "stripe",
        p_provider_payment_id: p.paymentIntentId,
        p_provider_checkout_id: p.sessionId,
        p_amount_cents: p.amountCents,
        p_currency: p.currency,
        p_livemode: p.livemode,
      }),

    async markFailed(orderId, code) {
      await rpc("mark_order_payment_failed", { p_order_id: orderId, p_failure_code: code });
    },

    recordExtraPayment: (p) =>
      rpc("record_extra_payment", {
        p_order_id: p.orderId,
        p_provider_payment_id: p.paymentIntentId,
        p_provider_checkout_id: p.sessionId,
        p_amount_cents: p.amountCents,
        p_currency: p.currency,
        p_livemode: p.livemode,
        p_reason: p.reason,
      }),

    recordEvent: (e) =>
      rpc("record_payment_event", {
        p_provider: "stripe",
        p_event_id: e.id,
        p_event_type: e.type,
        p_livemode: e.livemode,
        p_payload: e.payload,
      }),

    async completeEvent(eventId, status, error) {
      await rpc("complete_payment_event", { p_provider: "stripe", p_event_id: eventId, p_status: status, p_error: error ?? null });
    },

    async orderIdForPaymentIntent(paymentIntentId) {
      const { data, error } = await client
        .from("payments")
        .select("order_id")
        .eq("provider", "stripe")
        .eq("provider_payment_id", paymentIntentId)
        .maybeSingle();
      if (error) throw new Error(`payment lookup: ${error.message}`);
      return (data?.order_id as string | undefined) ?? null;
    },

    async findRefund(by) {
      if (!by.id && !by.providerRefundId) return null;
      if (by.id && !/^[0-9a-f-]{36}$/i.test(by.id)) return null;
      let query = client.from("refunds").select("*");
      query = by.id ? query.eq("id", by.id) : query.eq("provider_refund_id", by.providerRefundId!);
      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(`refund lookup: ${error.message}`);
      return data ? toRefund(data) : null;
    },

    async reserveRefund(p) {
      const row = await rpc<Row>("request_refund", {
        p_order_id: p.orderId,
        p_amount_cents: p.amountCents,
        p_reason: p.reason,
        p_idempotency_key: p.idempotencyKey,
        p_return_request_id: null,
      });
      return toRefund(row);
    },

    async applyRefundResult(refundId, status, providerRefundId) {
      await rpc("apply_refund_result", { p_refund_id: refundId, p_status: status, p_provider_refund_id: providerRefundId ?? null });
    },

    upsertDispute: (d) =>
      rpc("upsert_dispute", {
        p_provider_dispute_id: d.id,
        p_provider_payment_id: d.paymentIntentId,
        p_amount_cents: d.amountCents,
        p_currency: d.currency ?? "CAD",
        p_reason: d.reason,
        p_status: d.status,
        p_evidence_due_by: d.evidenceDueBy,
      }),
  };
}

export type PaymentsUnavailable = "payments_disabled" | "database_key_missing";

/** Everything the payment flows need, or why payments cannot run on this installation. */
export function getPaymentDeps(): { ok: true; deps: PaymentDeps } | { ok: false; reason: PaymentsUnavailable } {
  const { payments } = getEnv();
  const gateway = getStripeGateway();
  if (payments.mode === "disabled" || !gateway) return { ok: false, reason: "payments_disabled" };
  const client = getSupabaseServiceClient();
  if (!client) return { ok: false, reason: "database_key_missing" };
  return { ok: true, deps: { gateway, store: createSupabasePaymentStore(client), mode: payments.mode } };
}
