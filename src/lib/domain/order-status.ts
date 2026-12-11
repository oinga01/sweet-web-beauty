// Order status machines. The database enforces the same rules with the trigger
// `private.enforce_order_update_rules`; tests/unit/order-status.test.ts checks
// that both lists stay identical.

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "partially_refunded", "refunded"] as const;
export const PROCUREMENT_STATUSES = ["not_started", "awaiting_supplier", "ordered", "confirmed", "supplier_issue"] as const;
export const FULFILLMENT_STATUSES = [
  "not_shipped",
  "preparing",
  "shipped",
  "in_transit",
  "delivered",
  "delivery_exception",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type ProcurementStatus = (typeof PROCUREMENT_STATUSES)[number];
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

export type StatusKind = "payment" | "procurement" | "fulfillment";

type TransitionMap<S extends string> = Record<S, readonly S[]>;

export const PAYMENT_TRANSITIONS: TransitionMap<PaymentStatus> = {
  pending: ["paid", "failed"],
  failed: ["pending", "paid"],
  paid: ["partially_refunded", "refunded"],
  partially_refunded: ["refunded"],
  refunded: [],
};

export const PROCUREMENT_TRANSITIONS: TransitionMap<ProcurementStatus> = {
  not_started: ["awaiting_supplier", "ordered", "supplier_issue"],
  awaiting_supplier: ["ordered", "supplier_issue"],
  ordered: ["confirmed", "supplier_issue"],
  confirmed: ["supplier_issue"],
  supplier_issue: ["awaiting_supplier", "ordered", "confirmed"],
};

export const FULFILLMENT_TRANSITIONS: TransitionMap<FulfillmentStatus> = {
  not_shipped: ["preparing", "shipped"],
  preparing: ["shipped"],
  shipped: ["in_transit", "delivered", "delivery_exception"],
  in_transit: ["delivered", "delivery_exception"],
  delivered: [],
  delivery_exception: ["in_transit", "delivered"],
};

const TRANSITIONS: Record<StatusKind, Record<string, readonly string[]>> = {
  payment: PAYMENT_TRANSITIONS,
  procurement: PROCUREMENT_TRANSITIONS,
  fulfillment: FULFILLMENT_TRANSITIONS,
};

export function canTransition(kind: StatusKind, from: string, to: string): boolean {
  if (from === to) return true;
  return TRANSITIONS[kind][from]?.includes(to) ?? false;
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly kind: StatusKind,
    readonly from: string,
    readonly to: string,
  ) {
    super(`invalid ${kind} status transition: ${from} -> ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export interface OrderStatuses {
  payment: PaymentStatus;
  procurement: ProcurementStatus;
  fulfillment: FulfillmentStatus;
}

const PAID: readonly PaymentStatus[] = ["paid", "partially_refunded"];

/** Validates a requested status change with the same business rules as the database. */
export function assertStatusChange(current: OrderStatuses, kind: StatusKind, to: string): void {
  const from = current[kind];
  if (!canTransition(kind, from, to)) throw new InvalidTransitionError(kind, from, to);
  if (kind === "procurement" && from !== to && !PAID.includes(current.payment)) {
    throw new InvalidTransitionError(kind, from, to);
  }
  if (kind === "fulfillment" && from !== to && (current.payment === "pending" || current.payment === "failed")) {
    throw new InvalidTransitionError(kind, from, to);
  }
}

/** Every allowed (kind, from, to) triple, for parity checks with SQL. */
export function listTransitions(): [StatusKind, string, string][] {
  return (Object.keys(TRANSITIONS) as StatusKind[]).flatMap((kind) =>
    Object.entries(TRANSITIONS[kind]).flatMap(([from, targets]) =>
      targets.map((to) => [kind, from, to] as [StatusKind, string, string]),
    ),
  );
}
