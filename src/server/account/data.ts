import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Currency } from "@/lib/domain/types";

// What a signed-in customer sees about herself. Every query runs with HER
// session: Row Level Security only returns her own rows.

type Row = Record<string, unknown>;

export interface MyOrder {
  id: string;
  orderNumber: string;
  placedAt: string;
  currency: Currency;
  totalCents: number;
  refundedCents: number;
  paymentStatus: string;
  fulfillmentStatus: string;
  cancelled: boolean;
  items: { id: string; name: string; variant: string; quantity: number; lineTotalCents: number }[];
  shipments: { carrier: string | null; trackingNumber: string | null; trackingUrl: string | null; shippedAt: string | null }[];
  returns: { id: string; status: string; reason: string; createdAt: string; decisionNote: string | null }[];
  returnable: boolean;
}

export interface MySupportRequest {
  id: string;
  reference: string;
  subject: string;
  status: string;
  createdAt: string;
  messages: { id: string; author: "customer" | "staff"; body: string; createdAt: string }[];
}

export async function getMyOrders(returnWindowDays: number): Promise<MyOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    .select(
      `id, order_number, placed_at, currency, total_cents, refunded_cents, payment_status, fulfillment_status, cancelled_at, paid_at,
       order_items ( id, product_name, variant_name, quantity, line_total_cents ),
       shipments ( carrier, tracking_number, tracking_url, shipped_at, delivered_at, leg ),
       return_requests ( id, status, reason, created_at, decision_note )`,
    )
    .in("payment_status", ["paid", "partially_refunded", "refunded"])
    .order("placed_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`account orders: ${error.message}`);
  const now = Date.now();
  return (data ?? []).map((o) => {
    const shipments = ((o.shipments ?? []) as Row[]).filter((s) => s.leg !== "supplier_to_merchant");
    const from = shipments
      .map((s) => (s.delivered_at ?? s.shipped_at) as string | null)
      .filter(Boolean)
      .sort()
      .pop();
    const shipped = ["shipped", "in_transit", "delivered", "delivery_exception"].includes(o.fulfillment_status);
    const inWindow = Boolean(from) && now - new Date(from!).getTime() <= returnWindowDays * 86_400_000;
    return {
      id: o.id,
      orderNumber: o.order_number,
      placedAt: o.placed_at,
      currency: o.currency,
      totalCents: Number(o.total_cents),
      refundedCents: Number(o.refunded_cents),
      paymentStatus: o.payment_status,
      fulfillmentStatus: o.fulfillment_status,
      cancelled: o.cancelled_at !== null,
      items: ((o.order_items ?? []) as Row[]).map((i) => ({
        id: i.id as string,
        name: i.product_name as string,
        variant: i.variant_name as string,
        quantity: Number(i.quantity),
        lineTotalCents: Number(i.line_total_cents),
      })),
      shipments: shipments.map((s) => ({
        carrier: (s.carrier as string | null) ?? null,
        trackingNumber: (s.tracking_number as string | null) ?? null,
        trackingUrl: (s.tracking_url as string | null) ?? null,
        shippedAt: (s.shipped_at as string | null) ?? null,
      })),
      returns: ((o.return_requests ?? []) as Row[]).map((r) => ({
        id: r.id as string,
        status: r.status as string,
        reason: r.reason as string,
        createdAt: r.created_at as string,
        decisionNote: (r.decision_note as string | null) ?? null,
      })),
      returnable: shipped && inWindow && o.cancelled_at === null && o.payment_status !== "refunded",
    };
  });
}

export async function getMySupportRequests(): Promise<MySupportRequest[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("support_requests")
    .select("id, reference, subject, status, created_at, support_messages ( id, author, body, created_at )")
    .order("last_message_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`account support: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: r.id,
    reference: r.reference,
    subject: r.subject,
    status: r.status,
    createdAt: r.created_at,
    messages: ((r.support_messages ?? []) as Row[])
      .map((m) => ({ id: m.id as string, author: m.author as "customer" | "staff", body: m.body as string, createdAt: m.created_at as string }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  }));
}

export async function getReturnWindowDays(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("store_settings").select("return_window_days").eq("id", 1).maybeSingle();
  return Number(data?.return_window_days ?? 30);
}
