import type { FulfillmentStatus, PaymentStatus, ProcurementStatus } from "./order-status";
import type { Currency } from "./types";

// Sales figures for the admin dashboard. CAD and USD are NEVER added together,
// and sales, margin and net profit are kept distinct (profit is not computed here:
// it depends on expenses the site does not know about).

export interface SalesOrderItem {
  productId: string | null;
  productName: string;
  quantity: number;
  lineTotalCents: number;
  unitCostCents: number | null;
  costCurrency: string | null;
}

export interface SalesOrder {
  id: string;
  currency: Currency;
  placedAt: string;
  paymentStatus: PaymentStatus;
  procurementStatus: ProcurementStatus;
  fulfillmentStatus: FulfillmentStatus;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  refundedCents: number;
  items: SalesOrderItem[];
}

export interface CurrencySummary {
  currency: Currency;
  orders: number;
  /** Merchandise after discounts + shipping, before taxes. */
  salesExTaxCents: number;
  /** Collected on behalf of governments: not revenue. */
  taxCents: number;
  /** Refunds, taxes included. */
  refundedCents: number;
  /** Pre-tax share of the refunds (deducted from the margin). */
  refundedExTaxCents: number;
  /** Total paid by customers minus refunds (taxes included). */
  netCollectedCents: number;
  averageOrderCents: number;
  /** Supplier costs recorded on order lines, in this currency. */
  knownCostCents: number;
  /** Orders with at least one line whose cost is unknown or in another currency. */
  ordersMissingCost: number;
  /** Sales before tax, minus refunds before tax, minus known supplier costs (gross, estimated). */
  estimatedMarginCents: number;
}

export interface SalesSummary {
  byCurrency: CurrencySummary[];
  /** Paid orders still waiting for (or blocked at) the supplier. */
  pendingProcurement: number;
  /** Paid orders not shipped yet. */
  toShip: number;
  topProducts: { key: string; name: string; units: number; salesByCurrency: Partial<Record<Currency, number>> }[];
  daily: { date: string; orders: number; salesByCurrency: Partial<Record<Currency, number>> }[];
}

const COUNTED: PaymentStatus[] = ["paid", "partially_refunded", "refunded"];

export function isCountedSale(order: Pick<SalesOrder, "paymentStatus">): boolean {
  return COUNTED.includes(order.paymentStatus);
}

/** Products after discounts + shipping charged, before tax. */
export function salesExTaxCents(order: Pick<SalesOrder, "subtotalCents" | "discountCents" | "shippingCents">): number {
  return order.subtotalCents - order.discountCents + order.shippingCents;
}

/**
 * Pre-tax share of the refunds. A refund is one amount, taxes included: it is
 * split like the order total (sales before tax / total paid), rounded to the cent.
 */
export function refundedExTaxCents(
  order: Pick<SalesOrder, "subtotalCents" | "discountCents" | "shippingCents" | "totalCents" | "refundedCents">,
): number {
  const sales = salesExTaxCents(order);
  if (order.refundedCents <= 0 || order.totalCents <= 0 || sales <= 0) return 0;
  return Math.min(sales, Math.round((order.refundedCents * sales) / order.totalCents));
}

/** Fully refunded before anything was ordered from the supplier: there is no supplier cost. */
export function refundedBeforeProcurement(order: { paymentStatus: string; procurementStatus: string }): boolean {
  return order.paymentStatus === "refunded" && order.procurementStatus === "not_started";
}

export function summarizeSales(orders: SalesOrder[], options: { now: Date; days?: number }): SalesSummary {
  const days = options.days ?? 30;
  const since = new Date(options.now.getTime() - days * 86_400_000);
  const counted = orders.filter((order) => isCountedSale(order) && new Date(order.placedAt) >= since);

  const byCurrency = new Map<Currency, CurrencySummary>();
  const products = new Map<string, SalesSummary["topProducts"][number]>();
  const daily = new Map<string, SalesSummary["daily"][number]>();

  for (const order of counted) {
    const salesExTax = salesExTaxCents(order);
    const summary =
      byCurrency.get(order.currency) ??
      ({
        currency: order.currency,
        orders: 0,
        salesExTaxCents: 0,
        taxCents: 0,
        refundedCents: 0,
        refundedExTaxCents: 0,
        netCollectedCents: 0,
        averageOrderCents: 0,
        knownCostCents: 0,
        ordersMissingCost: 0,
        estimatedMarginCents: 0,
      } satisfies CurrencySummary);

    summary.orders += 1;
    summary.salesExTaxCents += salesExTax;
    summary.taxCents += order.taxCents;
    summary.refundedCents += order.refundedCents;
    summary.refundedExTaxCents += refundedExTaxCents(order);
    summary.netCollectedCents += order.totalCents - order.refundedCents;

    let missingCost = false;
    // Refunded before anything was bought from the supplier: no cost, and none is missing.
    const noSupplierCost = refundedBeforeProcurement(order);
    for (const item of order.items) {
      if (!noSupplierCost) {
        if (item.unitCostCents === null || item.costCurrency !== order.currency) missingCost = true;
        else summary.knownCostCents += item.unitCostCents * item.quantity;
      }

      const key = item.productId ?? `name:${item.productName}`;
      const product = products.get(key) ?? { key, name: item.productName, units: 0, salesByCurrency: {} };
      product.units += item.quantity;
      product.salesByCurrency[order.currency] = (product.salesByCurrency[order.currency] ?? 0) + item.lineTotalCents;
      products.set(key, product);
    }
    if (missingCost) summary.ordersMissingCost += 1;
    byCurrency.set(order.currency, summary);

    const date = order.placedAt.slice(0, 10);
    const day = daily.get(date) ?? { date, orders: 0, salesByCurrency: {} };
    day.orders += 1;
    day.salesByCurrency[order.currency] = (day.salesByCurrency[order.currency] ?? 0) + salesExTax;
    daily.set(date, day);
  }

  for (const summary of byCurrency.values()) {
    summary.averageOrderCents = summary.orders ? Math.round(summary.salesExTaxCents / summary.orders) : 0;
    summary.estimatedMarginCents = summary.salesExTaxCents - summary.refundedExTaxCents - summary.knownCostCents;
  }

  const paid = orders.filter((order) => order.paymentStatus === "paid" || order.paymentStatus === "partially_refunded");
  return {
    byCurrency: [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    pendingProcurement: paid.filter((o) => ["not_started", "awaiting_supplier", "supplier_issue"].includes(o.procurementStatus)).length,
    toShip: paid.filter((o) => o.fulfillmentStatus === "not_shipped" || o.fulfillmentStatus === "preparing").length,
    topProducts: [...products.values()].sort((a, b) => b.units - a.units).slice(0, 10),
    daily: [...daily.values()].sort((a, b) => b.date.localeCompare(a.date)),
  };
}
