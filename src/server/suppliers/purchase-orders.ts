import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PurchaseOrderDocument } from "./purchase-order-pdf";

type Row = Record<string, unknown>;

export interface LoadedPurchaseOrder {
  id: string;
  status: string;
  orderId: string;
  supplierId: string;
  supplierEmail: string | null;
  deliveryMode: "direct_to_customer" | "via_merchant";
  doc: PurchaseOrderDocument;
}

const join = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && String(p).trim()).join(", ");

/** Everything needed to print or email one purchase order (read as the admin: RLS applies). */
export async function loadPurchaseOrder(client: SupabaseClient, poId: string): Promise<LoadedPurchaseOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(poId)) return null;
  const { data: po, error } = await client
    .from("supplier_purchase_orders")
    .select(
      `id, po_number, created_at, status, delivery_mode, total_cost_cents, cost_currency, notes, order_id, supplier_id,
       suppliers ( name, email, address_line1, address_line2, city, region, postal_code, country ),
       supplier_purchase_order_items ( quantity, unit_cost_cents, order_items ( sku, product_name, variant_name, variant_id ) )`,
    )
    .eq("id", poId)
    .maybeSingle();
  if (error) throw new Error(`purchase order: ${error.message}`);
  if (!po) return null;

  const [{ data: order }, { data: store }] = await Promise.all([
    client.from("orders").select("order_number, shipping_address").eq("id", po.order_id).maybeSingle(),
    client.from("store_settings").select("store_name, legal_entity_name, legal_address, support_email").eq("id", 1).maybeSingle(),
  ]);
  const items = (po.supplier_purchase_order_items ?? []) as Row[];
  const variantIds = items.map((item) => (item.order_items as Row | null)?.variant_id).filter(Boolean) as string[];
  const { data: links } = variantIds.length
    ? await client.from("supplier_products").select("variant_id, supplier_sku").eq("supplier_id", po.supplier_id).in("variant_id", variantIds)
    : { data: [] as Row[] };
  const supplierSku = new Map((links ?? []).map((link) => [link.variant_id as string, (link.supplier_sku as string | null) ?? null]));

  const supplier = po.suppliers as unknown as Row | null;
  const address = (order?.shipping_address ?? {}) as Record<string, string | undefined>;
  const storeName = (store?.store_name as string | undefined) || "Sweet Web Beauty";
  const direct = po.delivery_mode === "direct_to_customer";

  return {
    id: po.id,
    status: po.status,
    orderId: po.order_id,
    supplierId: po.supplier_id,
    supplierEmail: (supplier?.email as string | null) ?? null,
    deliveryMode: po.delivery_mode,
    doc: {
      poNumber: po.po_number,
      createdAt: po.created_at,
      orderReference: order?.order_number ?? "",
      store: {
        name: storeName,
        legalName: (store?.legal_entity_name as string | null) ?? null,
        address: (store?.legal_address as string | null) ?? null,
        email: (store?.support_email as string | null) ?? null,
      },
      supplier: {
        name: (supplier?.name as string) ?? "Fournisseur",
        email: (supplier?.email as string | null) ?? null,
        address: join(
          supplier?.address_line1 as string,
          supplier?.address_line2 as string,
          join(supplier?.city as string, supplier?.region as string, supplier?.postal_code as string),
          supplier?.country as string,
        ),
      },
      deliveryMode: po.delivery_mode,
      shipTo: direct
        ? {
            name: address.fullName ?? "",
            lines: [address.line1, address.line2, join(address.city, address.region, address.postalCode), address.country === "US" ? "États-Unis / United States" : "Canada"].filter(
              (line): line is string => Boolean(line),
            ),
            phone: address.phone || null,
          }
        : { name: storeName, lines: [(store?.legal_address as string | null) ?? "Adresse à compléter dans Paramètres"], phone: null },
      items: items.map((item) => {
        const line = (item.order_items ?? {}) as Row;
        return {
          supplierSku: supplierSku.get(line.variant_id as string) ?? null,
          sku: (line.sku as string) ?? "",
          name: (line.product_name as string) ?? "",
          variant: (line.variant_name as string) ?? "",
          quantity: Number(item.quantity),
          unitCostCents: item.unit_cost_cents === null ? null : Number(item.unit_cost_cents),
        };
      }),
      currency: po.cost_currency,
      totalCostCents: po.total_cost_cents === null ? null : Number(po.total_cost_cents),
      notes: po.notes,
    },
  };
}
