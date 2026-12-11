import { describe, expect, it } from "vitest";
import { marginsByProduct, orderMargin } from "@/lib/domain/margins";
import type { SalesOrder } from "@/lib/domain/sales";
import { pdfSafe, purchaseOrderPdf, type PurchaseOrderDocument } from "@/server/suppliers/purchase-order-pdf";

const order = (overrides: Partial<SalesOrder> = {}): SalesOrder => ({
  id: "o1",
  currency: "CAD",
  placedAt: "2026-11-18T12:00:00Z",
  paymentStatus: "paid",
  procurementStatus: "not_started",
  fulfillmentStatus: "not_shipped",
  subtotalCents: 10000,
  discountCents: 1000,
  shippingCents: 995,
  taxCents: 1300,
  totalCents: 11295,
  refundedCents: 0,
  items: [
    { productId: "p1", productName: "Sérum", quantity: 2, lineTotalCents: 6000, unitCostCents: 1200, costCurrency: "CAD" },
    { productId: "p2", productName: "Crème", quantity: 1, lineTotalCents: 3000, unitCostCents: null, costCurrency: null },
  ],
  ...overrides,
});

describe("margins", () => {
  it("computes an order margin before tax, and says when it is incomplete", () => {
    const margin = orderMargin(order());
    expect(margin).toMatchObject({ revenueCents: 9995, costCents: 2400, incomplete: true, marginCents: 7595 });
  });

  it("prefers purchase order totals when they are complete and in the order currency", () => {
    const margin = orderMargin(order(), [
      { totalCostCents: 3500, costCurrency: "CAD", cancelled: false },
      { totalCostCents: 999, costCurrency: "USD", cancelled: true },
    ]);
    expect(margin).toMatchObject({ costCents: 3500, incomplete: false, marginCents: 6495 });
    expect(orderMargin(order(), [{ totalCostCents: 3500, costCurrency: "USD", cancelled: false }]).incomplete).toBe(true);
  });

  it("deducts refunds before tax from the order margin", () => {
    // 20,00 $ refunded on 112,95 $ paid (99,95 $ before tax): 17,70 $ before tax.
    const partial = orderMargin(order({ paymentStatus: "partially_refunded", refundedCents: 2000 }), [
      { totalCostCents: 3500, costCurrency: "CAD", cancelled: false },
    ]);
    expect(partial).toMatchObject({ salesCents: 9995, refundedExTaxCents: 1770, revenueCents: 8225, costCents: 3500, marginCents: 4725 });

    // Fully refunded before the supplier was asked for anything: nothing earned, nothing spent.
    const full = orderMargin(order({ paymentStatus: "refunded", refundedCents: 11295 }));
    expect(full).toMatchObject({ revenueCents: 0, costCents: 0, incomplete: false, marginCents: 0, rate: null });
  });

  it("spreads refunds over the product lines", () => {
    const rows = marginsByProduct([order({ paymentStatus: "refunded", refundedCents: 11295 })], { now: new Date("2026-11-19T12:00:00Z"), days: 30 });
    expect(rows.map((r) => [r.name, r.units, r.revenueCents, r.costCents, r.unitsWithoutCost])).toEqual([
      ["Sérum", 2, 0, 0, 0],
      ["Crème", 1, 0, 0, 0],
    ]);
  });

  it("groups product margins per currency and ignores unpaid or old orders", () => {
    const now = new Date("2026-11-19T12:00:00Z");
    const rows = marginsByProduct(
      [
        order(),
        order({ id: "o2", currency: "USD", items: [{ productId: "p1", productName: "Sérum", quantity: 1, lineTotalCents: 2500, unitCostCents: 900, costCurrency: "USD" }] }),
        order({ id: "o3", paymentStatus: "pending" }),
        order({ id: "o4", placedAt: "2025-01-01T00:00:00Z" }),
      ],
      { now, days: 30 },
    );
    expect(rows.map((r) => [r.name, r.currency, r.units, r.revenueCents, r.costCents, r.unitsWithoutCost])).toEqual([
      ["Sérum", "CAD", 2, 6000, 2400, 0],
      ["Crème", "CAD", 1, 3000, 0, 1],
      ["Sérum", "USD", 1, 2500, 900, 0],
    ]);
  });
});

describe("purchase order PDF", () => {
  const doc: PurchaseOrderDocument = {
    poNumber: "PO-0001001",
    createdAt: "2026-11-19T12:00:00Z",
    orderReference: "SWB-0001004",
    store: { name: "Sweet Web Beauty", legalName: "Sweet Web Beauty inc.", address: "123, rue Exemple, Ottawa", email: "aide@example.com" },
    supplier: { name: "Fournisseur Test", email: "commandes@example.com", address: "1 rue du Fournisseur, Montréal" },
    deliveryMode: "direct_to_customer",
    shipTo: { name: "Camille Exemple", lines: ["10 rue Cliente", "Ottawa ON K1A 0B1", "Canada"], phone: null },
    items: [
      { supplierSku: "A-1", sku: "SER-30", name: "Sérum éclat → nouvelle formule ≥ 2026", variant: "30 ml", quantity: 2, unitCostCents: 1200 },
      { supplierSku: null, sku: "CRE-50", name: "Crème", variant: "50 ml", quantity: 1, unitCostCents: null },
    ],
    currency: "CAD",
    totalCostCents: null,
    notes: "Emballage cadeau, merci 🎁",
  };

  it("produces a valid PDF even with characters the standard fonts cannot draw", async () => {
    const bytes = await purchaseOrderPdf(doc);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(1500);
  });

  it("maps typographic characters and replaces the rest", () => {
    expect(pdfSafe("Sérum → ≥ 2 ’ 🎁")).toBe("Sérum -> >= 2 ’ ?");
  });
});
