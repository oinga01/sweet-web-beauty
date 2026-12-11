import { isCountedSale, refundedBeforeProcurement, refundedExTaxCents, salesExTaxCents, type SalesOrder } from "./sales";
import type { Currency } from "./types";

// Gross margins: sales before tax, minus refunds before tax, minus supplier
// costs. Estimates only: Stripe fees, advertising and other expenses are not
// known by the site. CAD and USD are never added together.

export interface OrderMargin {
  /** Products after discount + shipping charged, before tax. */
  salesCents: number;
  /** Pre-tax share of the refunds. */
  refundedExTaxCents: number;
  /** Sales minus refunds, before tax: the base of the margin. */
  revenueCents: number;
  /** Supplier costs known in the order currency. */
  costCents: number;
  /** A line has no cost, or a cost in another currency: the margin is incomplete. */
  incomplete: boolean;
  marginCents: number;
  /** Margin / revenue, 0–1 (null when there is no revenue). */
  rate: number | null;
}

export function orderMargin(
  order: Pick<SalesOrder, "currency" | "subtotalCents" | "discountCents" | "shippingCents" | "totalCents" | "refundedCents" | "items"> & {
    paymentStatus: string;
    procurementStatus: string;
  },
  purchaseOrders: { totalCostCents: number | null; costCurrency: string | null; cancelled: boolean }[] = [],
): OrderMargin {
  const salesCents = salesExTaxCents(order);
  const refunded = refundedExTaxCents(order);
  const revenueCents = salesCents - refunded;
  const activePos = purchaseOrders.filter((po) => !po.cancelled);
  const posUsable = activePos.length > 0 && activePos.every((po) => po.totalCostCents !== null && po.costCurrency === order.currency);
  let costCents: number;
  let incomplete: boolean;
  if (refundedBeforeProcurement(order)) {
    // Refunded before anything was bought from the supplier: no cost exists.
    costCents = 0;
    incomplete = false;
  } else if (posUsable) {
    // Purchase order totals can include the supplier's shipping fees: more accurate.
    costCents = activePos.reduce((sum, po) => sum + (po.totalCostCents ?? 0), 0);
    incomplete = false;
  } else {
    costCents = 0;
    incomplete = false;
    for (const item of order.items) {
      if (item.unitCostCents === null || item.costCurrency !== order.currency) incomplete = true;
      else costCents += item.unitCostCents * item.quantity;
    }
  }
  const marginCents = revenueCents - costCents;
  return {
    salesCents,
    refundedExTaxCents: refunded,
    revenueCents,
    costCents,
    incomplete,
    marginCents,
    rate: revenueCents > 0 ? marginCents / revenueCents : null,
  };
}

export interface ProductMargin {
  key: string;
  name: string;
  currency: Currency;
  units: number;
  /** Line totals after discounts, before tax (shipping excluded). */
  revenueCents: number;
  costCents: number;
  /** Units sold without a known cost in this currency. */
  unitsWithoutCost: number;
  marginCents: number;
  rate: number | null;
}

export function marginsByProduct(orders: SalesOrder[], options: { now: Date; days: number }): ProductMargin[] {
  const since = options.now.getTime() - options.days * 86_400_000;
  const rows = new Map<string, ProductMargin>();
  for (const order of orders) {
    if (!isCountedSale(order) || new Date(order.placedAt).getTime() < since) continue;
    // The pre-tax share of the refunds is spread over the lines (and shipping) by amount.
    const sales = salesExTaxCents(order);
    const refunded = refundedExTaxCents(order);
    const noSupplierCost = refundedBeforeProcurement(order);
    for (const item of order.items) {
      const key = `${item.productId ?? item.productName}:${order.currency}`;
      const row =
        rows.get(key) ??
        ({ key, name: item.productName, currency: order.currency, units: 0, revenueCents: 0, costCents: 0, unitsWithoutCost: 0, marginCents: 0, rate: null } satisfies ProductMargin);
      row.units += item.quantity;
      row.revenueCents += item.lineTotalCents - (sales > 0 ? Math.round((refunded * item.lineTotalCents) / sales) : 0);
      // Refunded before anything was bought from the supplier: no cost exists.
      if (!noSupplierCost) {
        if (item.unitCostCents !== null && item.costCurrency === order.currency) row.costCents += item.unitCostCents * item.quantity;
        else row.unitsWithoutCost += item.quantity;
      }
      rows.set(key, row);
    }
  }
  return [...rows.values()]
    .map((row) => ({ ...row, marginCents: row.revenueCents - row.costCents, rate: row.revenueCents > 0 ? (row.revenueCents - row.costCents) / row.revenueCents : null }))
    .sort((a, b) => b.revenueCents - a.revenueCents);
}
