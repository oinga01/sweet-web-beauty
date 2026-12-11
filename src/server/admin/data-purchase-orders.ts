import "server-only";
import { adminPageClient } from "./guard";

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

export interface AdminPurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  deliveryMode: "direct_to_customer" | "via_merchant";
  supplierId: string;
  supplierName: string;
  supplierEmail: string | null;
  supplierReference: string | null;
  totalCostCents: number | null;
  costCurrency: string | null;
  notes: string | null;
  createdAt: string;
  sentAt: string | null;
  confirmedAt: string | null;
  items: { name: string; variant: string; sku: string; quantity: number; unitCostCents: number | null }[];
  shipments: { carrier: string | null; trackingNumber: string | null; leg: string; shippedAt: string | null }[];
}

export interface AdminDeliveryIssue {
  id: string;
  kind: string;
  description: string;
  status: "open" | "resolved";
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

type Row = Record<string, unknown>;

export async function getOrderPurchaseOrders(orderId: string): Promise<AdminPurchaseOrder[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("supplier_purchase_orders")
    .select(
      `id, po_number, status, delivery_mode, supplier_id, supplier_reference, total_cost_cents, cost_currency, notes, created_at, sent_at, confirmed_at,
       suppliers ( name, email ),
       supplier_purchase_order_items ( quantity, unit_cost_cents, order_items ( product_name, variant_name, sku ) ),
       shipments ( carrier, tracking_number, leg, shipped_at )`,
    )
    .eq("order_id", orderId)
    .order("created_at");
  if (error) fail("purchase orders", error);
  return (data ?? []).map((po) => {
    const supplier = po.suppliers as unknown as { name: string; email: string | null } | null;
    return {
      id: po.id,
      poNumber: po.po_number,
      status: po.status,
      deliveryMode: po.delivery_mode,
      supplierId: po.supplier_id,
      supplierName: supplier?.name ?? "—",
      supplierEmail: supplier?.email ?? null,
      supplierReference: po.supplier_reference,
      totalCostCents: po.total_cost_cents === null ? null : Number(po.total_cost_cents),
      costCurrency: po.cost_currency,
      notes: po.notes,
      createdAt: po.created_at,
      sentAt: po.sent_at,
      confirmedAt: po.confirmed_at,
      items: ((po.supplier_purchase_order_items ?? []) as Row[]).map((item) => {
        const line = (item.order_items ?? {}) as Row;
        return {
          name: (line.product_name as string) ?? "",
          variant: (line.variant_name as string) ?? "",
          sku: (line.sku as string) ?? "",
          quantity: Number(item.quantity),
          unitCostCents: item.unit_cost_cents === null ? null : Number(item.unit_cost_cents),
        };
      }),
      shipments: ((po.shipments ?? []) as Row[]).map((s) => ({
        carrier: (s.carrier as string | null) ?? null,
        trackingNumber: (s.tracking_number as string | null) ?? null,
        leg: s.leg as string,
        shippedAt: (s.shipped_at as string | null) ?? null,
      })),
    };
  });
}

export async function getOrderDeliveryIssues(orderId: string): Promise<AdminDeliveryIssue[]> {
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase
    .from("delivery_issues")
    .select("id, kind, description, status, resolution, created_at, resolved_at")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });
  if (error) fail("delivery issues", error);
  return (data ?? []).map((i) => ({
    id: i.id,
    kind: i.kind,
    description: i.description,
    status: i.status,
    resolution: i.resolution,
    createdAt: i.created_at,
    resolvedAt: i.resolved_at,
  }));
}

export interface PurchaseOrderRow {
  id: string;
  poNumber: string;
  status: string;
  supplierName: string;
  orderId: string;
  orderNumber: string;
  totalCostCents: number | null;
  costCurrency: string | null;
  createdAt: string;
  sentAt: string | null;
}

export async function listPurchaseOrders(status?: string): Promise<PurchaseOrderRow[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("supplier_purchase_orders")
    .select("id, po_number, status, total_cost_cents, cost_currency, created_at, sent_at, order_id, suppliers ( name ), orders!supplier_purchase_orders_order_id_fkey ( order_number )")
    .order("created_at", { ascending: false })
    .limit(500);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  if (error) fail("purchase orders", error);
  return (data ?? []).map((po) => ({
    id: po.id,
    poNumber: po.po_number,
    status: po.status,
    supplierName: (po.suppliers as unknown as { name: string } | null)?.name ?? "—",
    orderId: po.order_id,
    orderNumber: (po.orders as unknown as { order_number: string } | null)?.order_number ?? "—",
    totalCostCents: po.total_cost_cents === null ? null : Number(po.total_cost_cents),
    costCurrency: po.cost_currency,
    createdAt: po.created_at,
    sentAt: po.sent_at,
  }));
}
