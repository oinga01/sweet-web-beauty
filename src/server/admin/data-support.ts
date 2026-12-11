import "server-only";
import type { Currency } from "@/lib/domain/types";
import { adminPageClient } from "./guard";

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

type Row = Record<string, unknown>;

export interface SupportRow {
  id: string;
  reference: string;
  name: string;
  email: string;
  subject: string;
  category: string;
  priority: "normal" | "urgent";
  status: string;
  lastMessageAt: string;
  orderId: string | null;
}

export async function listSupportRequests(filter: { status?: string; urgent?: boolean }): Promise<SupportRow[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("support_requests")
    .select("id, reference, name, email, subject, category, priority, status, last_message_at, order_id")
    .order("last_message_at", { ascending: false })
    .limit(300);
  if (filter.status === "active") query = query.in("status", ["open", "pending"]);
  else if (filter.status) query = query.eq("status", filter.status);
  if (filter.urgent) query = query.eq("priority", "urgent");
  const { data, error } = await query;
  if (error) fail("support", error);
  return (data ?? []).map((r) => ({
    id: r.id,
    reference: r.reference,
    name: r.name,
    email: r.email,
    subject: r.subject,
    category: r.category,
    priority: r.priority,
    status: r.status,
    lastMessageAt: r.last_message_at,
    orderId: r.order_id,
  }));
}

export interface SupportDetail extends SupportRow {
  locale: string;
  createdAt: string;
  userId: string | null;
  orderNumber: string | null;
  messages: { id: string; author: "customer" | "staff"; body: string; internal: boolean; createdAt: string }[];
}

export async function getSupportRequest(id: string): Promise<SupportDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("support_requests")
    .select("*, support_messages ( id, author, body, internal, created_at ), orders ( order_number )")
    .eq("id", id)
    .maybeSingle();
  if (error) fail("support request", error);
  if (!data) return null;
  return {
    id: data.id,
    reference: data.reference,
    name: data.name,
    email: data.email,
    subject: data.subject,
    category: data.category,
    priority: data.priority,
    status: data.status,
    lastMessageAt: data.last_message_at,
    orderId: data.order_id,
    locale: data.locale,
    createdAt: data.created_at,
    userId: data.user_id,
    orderNumber: (data.orders as { order_number: string } | null)?.order_number ?? null,
    messages: ((data.support_messages ?? []) as Row[])
      .map((m) => ({
        id: m.id as string,
        author: m.author as "customer" | "staff",
        body: m.body as string,
        internal: Boolean(m.internal),
        createdAt: m.created_at as string,
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

export interface ReturnRow {
  id: string;
  status: string;
  reason: string;
  email: string;
  createdAt: string;
  orderId: string;
  orderNumber: string;
  itemCount: number;
}

export async function listReturns(status?: string): Promise<ReturnRow[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("return_requests")
    .select("id, status, reason, email, created_at, order_id, orders ( order_number ), return_request_items ( quantity )")
    .order("created_at", { ascending: false })
    .limit(300);
  if (status === "active") query = query.in("status", ["requested", "under_review", "approved", "received"]);
  else if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) fail("returns", error);
  return (data ?? []).map((r) => ({
    id: r.id,
    status: r.status,
    reason: r.reason,
    email: r.email,
    createdAt: r.created_at,
    orderId: r.order_id,
    orderNumber: (r.orders as unknown as { order_number: string } | null)?.order_number ?? "—",
    itemCount: ((r.return_request_items ?? []) as Row[]).reduce((sum, i) => sum + Number(i.quantity), 0),
  }));
}

export interface ReturnDetail extends ReturnRow {
  details: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  currency: Currency;
  items: { name: string; variant: string; sku: string; quantity: number; isOpened: boolean | null; valueCents: number }[];
  refunds: { id: string; amountCents: number; status: string; createdAt: string }[];
  /** Price paid for the returned units (after discount, before tax). */
  suggestedRefundCents: number;
}

export async function getReturn(id: string): Promise<ReturnDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("return_requests")
    .select(
      `id, status, reason, email, details, decision_note, decided_at, created_at, order_id,
       orders ( order_number, currency ),
       return_request_items ( quantity, is_opened, order_items ( product_name, variant_name, sku, quantity, line_total_cents ) ),
       refunds ( id, amount_cents, status, created_at )`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) fail("return", error);
  if (!data) return null;
  const order = data.orders as unknown as { order_number: string; currency: Currency } | null;
  const items = ((data.return_request_items ?? []) as Row[]).map((i) => {
    const line = (i.order_items ?? {}) as Row;
    const unit = Number(line.line_total_cents) / Math.max(1, Number(line.quantity));
    return {
      name: (line.product_name as string) ?? "",
      variant: (line.variant_name as string) ?? "",
      sku: (line.sku as string) ?? "",
      quantity: Number(i.quantity),
      isOpened: (i.is_opened as boolean | null) ?? null,
      valueCents: Math.round(unit * Number(i.quantity)),
    };
  });
  return {
    id: data.id,
    status: data.status,
    reason: data.reason,
    email: data.email,
    createdAt: data.created_at,
    orderId: data.order_id,
    orderNumber: order?.order_number ?? "—",
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    details: data.details,
    decisionNote: data.decision_note,
    decidedAt: data.decided_at,
    currency: order?.currency ?? "CAD",
    items,
    refunds: ((data.refunds ?? []) as Row[]).map((r) => ({
      id: r.id as string,
      amountCents: Number(r.amount_cents),
      status: r.status as string,
      createdAt: r.created_at as string,
    })),
    suggestedRefundCents: items.reduce((sum, i) => sum + i.valueCents, 0),
  };
}

export async function getOrderReturns(orderId: string): Promise<ReturnRow[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("return_requests")
    .select("id, status, reason, email, created_at, order_id, return_request_items ( quantity )")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });
  if (error) fail("order returns", error);
  return (data ?? []).map((r) => ({
    id: r.id,
    status: r.status,
    reason: r.reason,
    email: r.email,
    createdAt: r.created_at,
    orderId: r.order_id,
    orderNumber: "",
    itemCount: ((r.return_request_items ?? []) as Row[]).reduce((sum, i) => sum + Number(i.quantity), 0),
  }));
}
