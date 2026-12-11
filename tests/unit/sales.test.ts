import { describe, expect, it } from "vitest";
import { summarizeSales, type SalesOrder } from "@/lib/domain/sales";

const now = new Date("2026-11-18T12:00:00Z");

function order(overrides: Partial<SalesOrder>): SalesOrder {
  return {
    id: "o1",
    currency: "CAD",
    placedAt: "2026-11-17T10:00:00Z",
    paymentStatus: "paid",
    procurementStatus: "not_started",
    fulfillmentStatus: "not_shipped",
    subtotalCents: 6000,
    discountCents: 0,
    shippingCents: 995,
    taxCents: 909,
    totalCents: 7904,
    refundedCents: 0,
    items: [{ productId: "p1", productName: "Sérum", quantity: 2, lineTotalCents: 6000, unitCostCents: 1200, costCurrency: "CAD" }],
    ...overrides,
  };
}

describe("sales summary", () => {
  it("keeps CAD and USD separate and never mixes taxes into sales", () => {
    const summary = summarizeSales(
      [order({}), order({ id: "o2", currency: "USD", subtotalCents: 2500, shippingCents: 995, taxCents: 0, totalCents: 3495, items: [] })],
      { now },
    );
    expect(summary.byCurrency.map((s) => [s.currency, s.salesExTaxCents, s.taxCents])).toEqual([
      ["CAD", 6995, 909],
      ["USD", 3495, 0],
    ]);
  });

  it("estimates gross margin from known supplier costs and flags missing costs", () => {
    const summary = summarizeSales(
      [
        order({}),
        order({
          id: "o2",
          items: [{ productId: "p2", productName: "Crème", quantity: 1, lineTotalCents: 3400, unitCostCents: null, costCurrency: null }],
          subtotalCents: 3400,
          totalCents: 3400 + 995 + 500,
          taxCents: 500,
        }),
      ],
      { now },
    );
    const cad = summary.byCurrency[0]!;
    expect(cad.knownCostCents).toBe(2400);
    expect(cad.ordersMissingCost).toBe(1);
    expect(cad.estimatedMarginCents).toBe(6995 + 4395 - 2400);
  });

  it("ignores unpaid orders and counts refunds", () => {
    const summary = summarizeSales(
      [order({ paymentStatus: "pending" }), order({ id: "o2", paymentStatus: "partially_refunded", refundedCents: 1000 })],
      { now },
    );
    expect(summary.byCurrency[0]).toMatchObject({ orders: 1, refundedCents: 1000, netCollectedCents: 7904 - 1000 });
  });

  it("deducts the pre-tax share of refunds from the margin, and no cost for an order refunded before the supplier", () => {
    const summary = summarizeSales(
      [
        // 10,00 $ refunded (taxes included) on 79,04 $: 8,85 $ before tax.
        order({ paymentStatus: "partially_refunded", refundedCents: 1000 }),
        // Fully refunded before anything was ordered: no supplier cost, none missing.
        order({
          id: "o2",
          paymentStatus: "refunded",
          refundedCents: 7904,
          items: [{ productId: "p2", productName: "Crème", quantity: 1, lineTotalCents: 6000, unitCostCents: null, costCurrency: null }],
        }),
      ],
      { now },
    );
    const cad = summary.byCurrency[0]!;
    expect(cad).toMatchObject({
      salesExTaxCents: 6995 * 2,
      refundedCents: 1000 + 7904,
      refundedExTaxCents: 885 + 6995,
      knownCostCents: 2400,
      ordersMissingCost: 0,
      estimatedMarginCents: 6995 * 2 - (885 + 6995) - 2400,
    });
  });

  it("lists work to do: orders waiting for the supplier or for shipping", () => {
    const summary = summarizeSales(
      [
        order({}),
        order({ id: "o2", procurementStatus: "confirmed", fulfillmentStatus: "shipped" }),
        order({ id: "o3", paymentStatus: "pending" }),
      ],
      { now },
    );
    expect(summary).toMatchObject({ pendingProcurement: 1, toShip: 1 });
  });

  it("limits the period and ranks products by units", () => {
    const summary = summarizeSales(
      [order({}), order({ id: "old", placedAt: "2026-01-01T00:00:00Z" })],
      { now, days: 30 },
    );
    expect(summary.byCurrency[0]!.orders).toBe(1);
    expect(summary.topProducts[0]).toMatchObject({ name: "Sérum", units: 2 });
    expect(summary.daily).toEqual([{ date: "2026-11-17", orders: 1, salesByCurrency: { CAD: 6995 } }]);
  });
});
