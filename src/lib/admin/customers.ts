import { createHash } from "node:crypto";
import type { Currency } from "@/lib/domain/types";

// Customers = registered accounts + guest buyers (identified by email). A guest
// whose email matches an account is merged into that account.

export interface CustomerOrderInput {
  id: string;
  orderNumber: string;
  email: string;
  userId: string | null;
  currency: Currency;
  totalCents: number;
  refundedCents: number;
  paymentStatus: string;
  placedAt: string;
  shippingName: string | null;
}

export interface CustomerProfileInput {
  id: string;
  email: string | null;
  fullName: string | null;
  createdAt: string;
}

export interface CustomerSummary {
  /** Opaque identifier used in admin URLs (never the email itself). */
  key: string;
  email: string;
  name: string | null;
  registered: boolean;
  userId: string | null;
  orders: number;
  paidOrders: number;
  spentByCurrency: Partial<Record<Currency, number>>;
  lastOrderAt: string | null;
  createdAt: string | null;
}

const PAID = ["paid", "partially_refunded", "refunded"];

/** Stable key: account id for registered customers, hashed email for guests. */
export function customerKey(email: string, userId: string | null): string {
  return userId ? `u-${userId}` : `g-${createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32)}`;
}

export function aggregateCustomers(orders: CustomerOrderInput[], profiles: CustomerProfileInput[]): CustomerSummary[] {
  const byKey = new Map<string, CustomerSummary>();
  const accountByEmail = new Map<string, string>();

  for (const profile of profiles) {
    const email = (profile.email ?? "").toLowerCase();
    const key = customerKey(email, profile.id);
    if (email) accountByEmail.set(email, profile.id);
    byKey.set(key, {
      key,
      email,
      name: profile.fullName,
      registered: true,
      userId: profile.id,
      orders: 0,
      paidOrders: 0,
      spentByCurrency: {},
      lastOrderAt: null,
      createdAt: profile.createdAt,
    });
  }

  for (const order of orders) {
    const email = order.email.toLowerCase();
    const userId = order.userId ?? accountByEmail.get(email) ?? null;
    const key = customerKey(email, userId);
    const customer =
      byKey.get(key) ??
      ({
        key,
        email,
        name: order.shippingName,
        registered: false,
        userId: null,
        orders: 0,
        paidOrders: 0,
        spentByCurrency: {},
        lastOrderAt: null,
        createdAt: null,
      } satisfies CustomerSummary);
    customer.orders += 1;
    customer.name ??= order.shippingName;
    if (PAID.includes(order.paymentStatus)) {
      customer.paidOrders += 1;
      customer.spentByCurrency[order.currency] = (customer.spentByCurrency[order.currency] ?? 0) + order.totalCents - order.refundedCents;
    }
    if (!customer.lastOrderAt || order.placedAt > customer.lastOrderAt) customer.lastOrderAt = order.placedAt;
    byKey.set(key, customer);
  }

  return [...byKey.values()].sort(
    (a, b) => (b.lastOrderAt ?? b.createdAt ?? "").localeCompare(a.lastOrderAt ?? a.createdAt ?? "") || a.email.localeCompare(b.email),
  );
}
