import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import type { ShippingAddress } from "@/lib/domain/address";
import { allocateDiscount, buildOrderDraft, paymentPageLines, paymentPageTotal, promotionEligibility } from "@/lib/domain/order-draft";
import type { Promotion } from "@/lib/domain/promotions";
import type { Quote } from "@/lib/domain/quote";
import {
  fulfillCheckoutSession,
  handleStripeEvent,
  sendRefundToProvider,
  startCheckoutFlow,
  type MarkPaidResult,
  type PaymentDeps,
  type PaymentStore,
  type RefundRow,
} from "@/server/payments/flows";
import type { CheckoutSessionInfo, CreateSessionParams, PaymentGateway, RefundInfo } from "@/server/payments/gateway";

// ---------------------------------------------------------------- Fixtures

const address: ShippingAddress = {
  fullName: "Alice Test",
  line1: "1 rue Test",
  line2: "",
  city: "Ottawa",
  country: "CA",
  region: "ON",
  postalCode: "K1A 0B1",
  phone: "",
};

function quote(overrides: Partial<Quote> = {}): Quote {
  const line = (variantId: string, productId: string, unit: number, quantity: number) => ({
    variantId,
    productId,
    productSlug: productId,
    productName: { fr: `Produit ${productId}`, en: `Product ${productId}` },
    variantName: { fr: "30 ml", en: "30 ml" },
    brandName: "Marque",
    image: null,
    quantity,
    unitPriceCents: unit,
    lineTotalCents: unit * quantity,
    included: true,
    purchasable: true,
    isDemo: false,
    blockers: [],
  });
  return {
    market: "CA",
    currency: "CAD",
    lines: [line("v1", "p1", 3400, 2), line("v2", "p2", 1999, 1)],
    itemCount: 3,
    merchandiseCents: 8799,
    discountCents: 880,
    promotion: { id: "promo", code: "DIX", label: { fr: "10 %", en: "10%" } },
    shippingOptions: [],
    selectedShipping: { rateId: "r1", name: { fr: "Standard", en: "Standard" }, carrier: null, amountCents: 995, isFree: false, transitDays: null },
    tax: { status: "calculated", lines: [{ type: "HST", label: { fr: "TVH", en: "HST" }, ratePpm: 130000, amountCents: 1159 }], totalCents: 1159 },
    totalCents: 8799 - 880 + 995 + 1159,
    totalIsFinal: true,
    deliveryEstimate: null,
    issues: [],
    checkout: { allowed: true, blockers: [] },
    ...overrides,
  } as Quote;
}

const promotion = { id: "promo", scope: "all", targetProductIds: [], targetCategoryIds: [] } as unknown as Promotion;

function draft(reference = "attempt-0000000000000001:abc") {
  return buildOrderDraft({
    quote: quote(),
    promotion,
    categoryIdsOf: () => [],
    skuOf: (variantId) => `SKU-${variantId.toUpperCase()}`,
    email: "Alice@Example.com",
    locale: "fr",
    address,
    userId: null,
    checkoutReference: reference,
    livemode: false,
  });
}

// ---------------------------------------------------------------- Order draft

describe("order draft", () => {
  it("splits a discount exactly, only on eligible lines", () => {
    expect(allocateDiscount([6800, 1999], [true, true], 880)).toEqual([680, 200]);
    expect(allocateDiscount([100, 100, 100], [true, true, true], 100)).toEqual([34, 33, 33]);
    expect(allocateDiscount([6800, 1999], [false, true], 5000)).toEqual([0, 1999]);
    expect(allocateDiscount([500], [true], 0)).toEqual([0]);
  });

  it("follows the promotion scope", () => {
    const byCategory = { ...promotion, scope: "category", targetCategoryIds: ["serums"] } as Promotion;
    expect(promotionEligibility(byCategory, [{ productId: "p1", categoryIds: ["serums"] }, { productId: "p2", categoryIds: [] }])).toEqual([true, false]);
  });

  it("builds a consistent order from the server quote", () => {
    const { order, items } = draft();
    expect(order.email).toBe("alice@example.com");
    expect(order.total_cents).toBe(order.subtotal_cents - order.discount_cents + order.shipping_cents + order.tax_cents);
    expect(items.map((i) => [i.sku, i.line_discount_cents])).toEqual([
      ["SKU-V1", 680],
      ["SKU-V2", 200],
    ]);
  });

  it("refuses a quote that cannot be paid", () => {
    expect(() =>
      buildOrderDraft({
        quote: quote({ checkout: { allowed: false, blockers: ["sales_closed"] } }),
        promotion,
        categoryIdsOf: () => [],
        skuOf: () => "X",
        email: "a@b.co",
        locale: "fr",
        address,
        userId: null,
        checkoutReference: "attempt-0000000000000001:abc",
        livemode: false,
      }),
    ).toThrow(/cannot be paid/);
  });

  it("shows lines on the payment page that add up to the order total", () => {
    const { order, items } = draft();
    const lines = paymentPageLines(order, items, { shipping: "Livraison" });
    expect(lines.map((l) => l.name)).toEqual(["Produit p1 — 30 ml", "Produit p2 — 30 ml", "Livraison — Standard", "TVH (13 %)"]);
    expect(paymentPageTotal(lines, order.discount_cents)).toBe(order.total_cents);
  });
});

// ---------------------------------------------------------------- Fakes

class FakeGateway implements PaymentGateway {
  sessions = new Map<string, CheckoutSessionInfo>();
  created: CreateSessionParams[] = [];
  refunds: { paymentIntentId: string; amountCents: number; idempotencyKey: string }[] = [];
  expired: string[] = [];
  refundStatus: RefundInfo["status"] = "succeeded";
  amountOffset = 0;

  async createCheckoutSession(params: CreateSessionParams) {
    this.created.push(params);
    const id = `cs_test_${this.created.length}`;
    const total = params.lines.reduce((s, l) => s + l.unitAmountCents * l.quantity, 0) - params.discountCents + this.amountOffset;
    const info: CheckoutSessionInfo = {
      id,
      url: `https://checkout.stripe.com/${id}`,
      status: "open",
      paymentStatus: "unpaid",
      paymentIntentId: null,
      amountTotal: total,
      currency: params.currency,
      livemode: false,
      orderId: params.orderId,
    };
    this.sessions.set(id, info);
    return info;
  }
  async retrieveCheckoutSession(id: string) {
    const session = this.sessions.get(id);
    if (!session) throw new Error("not found");
    return session;
  }
  async expireCheckoutSession(id: string) {
    this.expired.push(id);
    const session = this.sessions.get(id);
    if (session) session.status = "expired";
  }
  async createRefund(params: { paymentIntentId: string; amountCents: number; idempotencyKey: string; metadata: Record<string, string> }) {
    this.refunds.push(params);
    return { id: `re_${this.refunds.length}`, status: this.refundStatus, amountCents: params.amountCents, paymentIntentId: params.paymentIntentId, refundId: params.metadata.refund_id ?? null, kind: params.metadata.kind ?? null };
  }
  constructEvent(): Stripe.Event {
    throw new Error("not used");
  }
}

class FakeStore implements PaymentStore {
  orders = new Map<string, { id: string; number: string; total: number; status: string; cancelled: boolean; reference: string }>();
  sessions: { orderId: string; sessionId: string; status: string }[] = [];
  events = new Map<string, string>();
  refunds = new Map<string, RefundRow>();
  calls: string[] = [];
  markPaidResult: MarkPaidResult | null = null;

  async createOrder(order: { checkout_reference: string; total_cents: number }) {
    const existing = [...this.orders.values()].find((o) => o.reference === order.checkout_reference);
    if (existing) return { orderId: existing.id, orderNumber: existing.number, totalCents: existing.total, created: false };
    const id = `order-${this.orders.size + 1}`;
    this.orders.set(id, { id, number: `SWB-000000${this.orders.size + 1}`, total: order.total_cents, status: "pending", cancelled: false, reference: order.checkout_reference });
    return { orderId: id, orderNumber: this.orders.get(id)!.number, totalCents: order.total_cents, created: true };
  }
  async replaceableOrders(attemptId: string, keep: string) {
    return [...this.orders.values()]
      .filter((o) => o.reference.startsWith(`${attemptId}:`) && o.id !== keep && !o.cancelled && o.status === "pending")
      .map((o) => ({ orderId: o.id, openSessionIds: this.sessions.filter((s) => s.orderId === o.id && s.status === "pending").map((s) => s.sessionId) }));
  }
  async cancelOrder(orderId: string) {
    this.orders.get(orderId)!.cancelled = true;
    this.calls.push(`cancel:${orderId}`);
    return "cancelled";
  }
  async orderSummary(orderId: string) {
    const o = this.orders.get(orderId);
    return o ? { id: o.id, orderNumber: o.number, email: "alice@example.com", locale: "fr" as const, totalCents: o.total, currency: "CAD" as const, paymentStatus: o.status, cancelled: o.cancelled, livemode: false } : null;
  }
  async sessionsFor(orderId: string) {
    return this.sessions.filter((s) => s.orderId === orderId).map((s) => ({ sessionId: s.sessionId, status: s.status }));
  }
  async registerSession(orderId: string, sessionId: string) {
    for (const s of this.sessions) if (s.orderId === orderId && s.status === "pending") s.status = "cancelled";
    this.sessions.push({ orderId, sessionId, status: "pending" });
  }
  async closeSession(sessionId: string) {
    this.calls.push(`close:${sessionId}`);
    for (const s of this.sessions) if (s.sessionId === sessionId && s.status === "pending") s.status = "cancelled";
  }
  async markPaid(p: { orderId: string; paymentIntentId: string }) {
    this.calls.push(`markPaid:${p.orderId}:${p.paymentIntentId}`);
    if (this.markPaidResult) return this.markPaidResult;
    const o = this.orders.get(p.orderId);
    if (!o) return "order_not_found";
    if (o.status === "paid") return "already_paid";
    o.status = "paid";
    return "paid";
  }
  async markFailed(orderId: string, code: string | null) {
    this.calls.push(`failed:${orderId}:${code}`);
  }
  async recordExtraPayment(p: { paymentIntentId: string; reason: string }) {
    this.calls.push(`extra:${p.paymentIntentId}:${p.reason}`);
  }
  async recordEvent(e: { id: string }) {
    const status = this.events.get(e.id);
    if (status === "processed" || status === "ignored") return "duplicate" as const;
    this.events.set(e.id, "received");
    return status ? ("retry" as const) : ("new" as const);
  }
  async completeEvent(eventId: string, status: "processed" | "ignored" | "failed") {
    this.events.set(eventId, status);
  }
  async orderIdForPaymentIntent(pi: string) {
    return pi === "pi_known" ? "order-1" : null;
  }
  async findRefund(by: { id?: string; providerRefundId?: string }) {
    return [...this.refunds.values()].find((r) => r.id === by.id || (by.providerRefundId && r.providerRefundId === by.providerRefundId)) ?? null;
  }
  async reserveRefund(p: { orderId: string; amountCents: number; idempotencyKey: string }) {
    const refund: RefundRow = { id: `refund-${this.refunds.size + 1}`, orderId: p.orderId, paymentId: "pay", amountCents: p.amountCents, currency: "CAD", status: "pending", providerRefundId: null };
    this.refunds.set(refund.id, refund);
    this.calls.push(`reserve:${p.idempotencyKey}`);
    return refund;
  }
  async applyRefundResult(refundId: string, status: "succeeded" | "failed", providerRefundId?: string) {
    const refund = this.refunds.get(refundId)!;
    refund.status = status;
    refund.providerRefundId = providerRefundId ?? refund.providerRefundId;
    this.calls.push(`refund:${refundId}:${status}`);
  }
  async upsertDispute() {
    this.calls.push("dispute");
    return "created";
  }
}

function setup() {
  const gateway = new FakeGateway();
  const store = new FakeStore();
  const deps: PaymentDeps = { gateway, store, mode: "test" };
  return { gateway, store, deps };
}

function checkoutParams(d = draft()) {
  return {
    draft: d,
    attemptId: "attempt-0000000000000001",
    pageLines: paymentPageLines(d.order, d.items, { shipping: "Livraison" }),
    discountLabel: "10 %",
    successUrl: "https://example.test/ok?session_id={CHECKOUT_SESSION_ID}",
    cancelUrl: "https://example.test/annule",
    now: new Date("2026-11-19T12:00:00Z"),
  };
}

const paidSession = (orderId: string, pi = "pi_1", id = "cs_test_1"): CheckoutSessionInfo => ({
  id,
  url: null,
  status: "complete",
  paymentStatus: "paid",
  paymentIntentId: pi,
  amountTotal: draft().order.total_cents,
  currency: "CAD",
  livemode: false,
  orderId,
});

// ---------------------------------------------------------------- Checkout

describe("checkout flow", () => {
  it("creates one order and one payment page, and reuses it on a second click", async () => {
    const { gateway, store, deps } = setup();
    const first = await startCheckoutFlow(deps, checkoutParams());
    const second = await startCheckoutFlow(deps, checkoutParams());
    expect(first).toEqual({ kind: "redirect", url: "https://checkout.stripe.com/cs_test_1", orderNumber: "SWB-0000001" });
    expect(second).toEqual(first);
    expect(store.orders.size).toBe(1);
    expect(gateway.created).toHaveLength(1);
    expect(gateway.created[0]!.discountCents).toBe(880);
  });

  it("replaces the unpaid order when the cart changed, and closes its payment page", async () => {
    const { gateway, store, deps } = setup();
    await startCheckoutFlow(deps, checkoutParams());
    await startCheckoutFlow(deps, checkoutParams(draft("attempt-0000000000000001:changed")));
    expect(store.calls).toContain("cancel:order-1");
    expect(gateway.expired).toContain("cs_test_1");
    expect(gateway.created).toHaveLength(2);
  });

  it("never sends the customer to a page that would charge another amount", async () => {
    const { gateway, store, deps } = setup();
    gateway.amountOffset = 1;
    expect(await startCheckoutFlow(deps, checkoutParams())).toEqual({ kind: "error", error: "amount_mismatch" });
    expect(gateway.expired).toEqual(["cs_test_1"]);
    expect(store.sessions).toHaveLength(0);
  });

  it("does not open a new payment page for an order already paid", async () => {
    const { gateway, store, deps } = setup();
    await startCheckoutFlow(deps, checkoutParams());
    store.orders.get("order-1")!.status = "paid";
    const again = await startCheckoutFlow(deps, checkoutParams());
    expect(again.kind).toBe("already_paid");
    expect(gateway.created).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- Confirmation and double payments

describe("payment confirmation", () => {
  it("confirms a paid session once, whichever path arrives first", async () => {
    const { store, deps } = setup();
    await store.createOrder(draft().order);
    expect(await fulfillCheckoutSession(deps, paidSession("order-1"))).toBe("paid");
    expect(await fulfillCheckoutSession(deps, paidSession("order-1"))).toBe("already_paid");
  });

  it("refunds a second payment for the same order at once", async () => {
    const { gateway, store, deps } = setup();
    await store.createOrder(draft().order);
    store.markPaidResult = "duplicate_payment";
    expect(await fulfillCheckoutSession(deps, paidSession("order-1", "pi_2", "cs_test_2"))).toBe("duplicate_payment");
    expect(gateway.refunds).toEqual([expect.objectContaining({ paymentIntentId: "pi_2", idempotencyKey: "extra-payment:pi_2" })]);
    expect(store.calls).toContain("extra:pi_2:double paiement");
  });

  it("closes an expired, unpaid session", async () => {
    const { store, deps } = setup();
    const expired = { ...paidSession("order-1"), status: "expired" as const, paymentStatus: "unpaid" as const };
    expect(await fulfillCheckoutSession(deps, expired)).toBe("expired");
    expect(store.calls).toContain("close:cs_test_1");
  });
});

// ---------------------------------------------------------------- Refunds

describe("refunds", () => {
  const reserved = (): RefundRow => ({ id: "refund-1", orderId: "order-1", paymentId: "pay", amountCents: 1000, currency: "CAD", status: "pending", providerRefundId: null });

  it("uses our refund id as idempotency key and applies Stripe's answer", async () => {
    const { gateway, store, deps } = setup();
    store.refunds.set("refund-1", reserved());
    expect(await sendRefundToProvider(deps, reserved(), "pi_1")).toBe("succeeded");
    expect(gateway.refunds[0]!.idempotencyKey).toBe("refund:refund-1");
    expect(store.refunds.get("refund-1")!.status).toBe("succeeded");
  });

  it("keeps a refund pending when Stripe is unreachable, and fails it when Stripe refuses", async () => {
    const { gateway, store, deps } = setup();
    store.refunds.set("refund-1", reserved());
    gateway.createRefund = async () => {
      throw Object.assign(new Error("network"), { type: "StripeConnectionError" });
    };
    await expect(sendRefundToProvider(deps, reserved(), "pi_1")).rejects.toThrow("network");
    expect(store.refunds.get("refund-1")!.status).toBe("pending");
    gateway.createRefund = async () => {
      throw Object.assign(new Error("charge already refunded"), { type: "StripeInvalidRequestError" });
    };
    expect(await sendRefundToProvider(deps, reserved(), "pi_1")).toBe("failed");
    expect(store.refunds.get("refund-1")!.status).toBe("failed");
  });
});

// ---------------------------------------------------------------- Notifications

const event = (type: string, object: Record<string, unknown>, extra: Partial<Stripe.Event> = {}) =>
  ({ id: `evt_${type}_${JSON.stringify(object).length}`, type, livemode: false, created: 1, data: { object }, ...extra }) as unknown as Stripe.Event;

describe("Stripe notifications", () => {
  it("processes each event once", async () => {
    const { store, deps } = setup();
    await store.createOrder(draft().order);
    const completed = event("checkout.session.completed", {
      object: "checkout.session",
      id: "cs_test_1",
      status: "complete",
      payment_status: "paid",
      payment_intent: "pi_1",
      amount_total: draft().order.total_cents,
      currency: "cad",
      livemode: false,
      metadata: { order_id: "order-1" },
    });
    expect(await handleStripeEvent(deps, completed)).toBe("processed");
    expect(await handleStripeEvent(deps, completed)).toBe("duplicate");
    expect(store.calls.filter((c) => c.startsWith("markPaid"))).toHaveLength(1);
  });

  it("ignores a real-money event on a test installation", async () => {
    const { store, deps } = setup();
    const live = event("checkout.session.completed", { object: "checkout.session", id: "cs_live_1", metadata: {} }, { livemode: true });
    expect(await handleStripeEvent(deps, live)).toBe("ignored");
    expect(store.calls).toHaveLength(0);
  });

  it("records refused payments, refunds made from the Stripe dashboard and disputes", async () => {
    const { store, deps } = setup();
    await handleStripeEvent(deps, event("payment_intent.payment_failed", { object: "payment_intent", id: "pi_x", metadata: { order_id: "order-9" }, last_payment_error: { decline_code: "insufficient_funds" } }));
    expect(store.calls).toContain("failed:order-9:insufficient_funds");

    await handleStripeEvent(deps, event("refund.updated", { object: "refund", id: "re_dash", status: "succeeded", amount: 500, payment_intent: "pi_known", metadata: {} }));
    expect(store.calls).toContain("reserve:stripe:re_dash");
    expect([...store.refunds.values()][0]!.status).toBe("succeeded");

    await handleStripeEvent(deps, event("charge.dispute.created", { object: "dispute", id: "dp_1", amount: 500, currency: "cad", status: "needs_response", reason: "fraudulent", payment_intent: "pi_known" }));
    expect(store.calls).toContain("dispute");
  });

  it("marks an event failed and lets Stripe retry when processing breaks", async () => {
    const { store, deps } = setup();
    store.markPaid = async () => {
      throw new Error("database down");
    };
    const completed = event("checkout.session.completed", { object: "checkout.session", id: "cs_test_9", status: "complete", payment_status: "paid", payment_intent: "pi_9", amount_total: 100, currency: "cad", livemode: false, metadata: { order_id: "order-1" } });
    await expect(handleStripeEvent(deps, completed)).rejects.toThrow("database down");
    expect(store.events.get(completed.id)).toBe("failed");
  });
});

// ---------------------------------------------------------------- Signatures (real Stripe library, offline)

describe("webhook signatures", () => {
  const stripe = new Stripe("sk_test_not_a_real_key");
  const secret = "whsec_test_secret";
  const payload = JSON.stringify({ id: "evt_1", object: "event", type: "checkout.session.completed", data: { object: {} } });

  it("accepts a correctly signed notification", () => {
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect(stripe.webhooks.constructEvent(payload, header, secret).id).toBe("evt_1");
  });

  it("rejects a modified body, a wrong secret or an old signature", () => {
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect(() => stripe.webhooks.constructEvent(payload.replace("evt_1", "evt_2"), header, secret)).toThrow();
    expect(() => stripe.webhooks.constructEvent(payload, header, "whsec_other")).toThrow();
    const old = stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp: Math.floor(Date.now() / 1000) - 3600 });
    expect(() => stripe.webhooks.constructEvent(payload, old, secret)).toThrow();
  });
});
