import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let alice: string;
let productId: string;
let variantId: string;
let supplierId: string;

const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const server = { role: "service_role" as const };
let counter = 0;

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  alice = await createUser(db, "alice@example.com");
  await grantRole(db, admin, "admin");
  await db.query("update public.store_settings set admin_notification_email = 'alertes@example.com' where id = 1");

  const brand = await one(db.query<{ id: string }>("insert into public.brands (slug, name, authorization_status) values ('b', 'B', 'authorized') returning id"));
  productId = (
    await one(
      db.query<{ id: string }>(
        "insert into public.products (slug, brand_id, name_fr, name_en, status, published_at) values ('p1', $1, 'Sérum', 'Serum', 'published', now()) returning id",
        [brand.id],
      ),
    )
  ).id;
  variantId = (
    await one(
      db.query<{ id: string }>(
        "insert into public.product_variants (product_id, sku, name_fr, name_en, availability) values ($1, 'SER-30', '30 ml', '30 ml', 'available') returning id",
        [productId],
      ),
    )
  ).id;
  supplierId = (
    await one(
      db.query<{ id: string }>(
        "insert into public.suppliers (name, country, billing_currency, status, served_countries) values ('Fournisseur A', 'CA', 'CAD', 'active', '{CA}') returning id",
      ),
    )
  ).id;
  const backup = await one(
    db.query<{ id: string }>("insert into public.suppliers (name, country, billing_currency, status) values ('Fournisseur B', 'CA', 'CAD', 'active') returning id"),
  );
  await db.query(
    "insert into public.supplier_products (supplier_id, variant_id, unit_cost_cents, cost_currency, is_preferred) values ($1, $2, 1200, 'CAD', true), ($3, $2, 900, 'CAD', false)",
    [supplierId, variantId, backup.id],
  );
});

function orderPayload(overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    checkout_reference: `attempt-${counter}-0123456789abcdef`,
    user_id: alice,
    email: "Alice@Example.com",
    locale: "fr",
    market: "CA",
    currency: "CAD",
    subtotal_cents: 6800,
    discount_cents: 680,
    shipping_cents: 995,
    tax_cents: 925,
    total_cents: 8040,
    shipping_address: { fullName: "Alice Test", line1: "1 rue Test", city: "Ottawa", region: "ON", postalCode: "K1A 0B1", country: "CA" },
    tax_breakdown: [{ type: "HST", amountCents: 925 }],
    shipping_method: { rateId: "r1", name: { fr: "Standard", en: "Standard" }, amountCents: 995 },
    livemode: false,
    ...overrides,
  };
}

const item = {
  product_id: "",
  variant_id: "",
  product_name: "Sérum",
  variant_name: "30 ml",
  sku: "SER-30",
  brand_name: "B",
  unit_price_cents: 3400,
  quantity: 2,
  line_discount_cents: 680,
};

async function createOrder(overrides: Record<string, unknown> = {}) {
  const payload = orderPayload(overrides);
  const items = [{ ...item, product_id: productId, variant_id: variantId }];
  return as(db, server, async (tx) =>
    (await tx.query<{ order_id: string; order_number: string; total_cents: number; created: boolean }>(
      "select * from public.create_checkout_order($1::jsonb, $2::jsonb)",
      [JSON.stringify(payload), JSON.stringify(items)],
    )).rows[0]!,
  );
}

const call = <T>(sql: string, params: unknown[] = []) => as(db, server, async (tx) => (await tx.query<{ r: T }>(sql, params)).rows[0]!.r);
const markPaid = (orderId: string, pi: string, cs: string, amount = 8040) =>
  call<string>("select public.mark_order_paid($1, 'stripe', $2, $3, $4, 'CAD', false) as r", [orderId, pi, cs, amount]);
const outbox = async (prefix: string) =>
  (await db.query<{ template: string; to_email: string }>("select template, to_email from public.email_outbox where dedupe_key like $1", [`${prefix}%`])).rows;

describe("order creation by the server", () => {
  it("creates the order and its lines atomically, with the supplier cost snapshot", async () => {
    const order = await createOrder();
    expect(order.created).toBe(true);
    expect(order.order_number).toMatch(/^SWB-\d{7}$/);
    const row = await one(db.query<{ email: string; payment_status: string; total_cents: number }>("select email, payment_status, total_cents from public.orders where id = $1", [order.order_id]));
    expect(row).toEqual({ email: "alice@example.com", payment_status: "pending", total_cents: 8040 });
    const line = await one(
      db.query<{ line_total_cents: number; supplier_id: string; unit_cost_cents: number }>(
        "select line_total_cents, supplier_id, unit_cost_cents from public.order_items where order_id = $1",
        [order.order_id],
      ),
    );
    // The preferred supplier wins over a cheaper backup.
    expect(line).toEqual({ line_total_cents: 6120, supplier_id: supplierId, unit_cost_cents: 1200 });
  });

  it("never creates two orders for the same checkout attempt", async () => {
    const payload = orderPayload();
    const items = JSON.stringify([{ ...item, product_id: productId, variant_id: variantId }]);
    const run = () =>
      as(db, server, async (tx) =>
        (await tx.query<{ order_id: string; created: boolean }>("select * from public.create_checkout_order($1::jsonb, $2::jsonb)", [JSON.stringify(payload), items])).rows[0]!,
      );
    const first = await run();
    const second = await run();
    expect(second).toEqual({ ...first, created: false });
  });

  it("refuses lines that do not add up to the order totals", async () => {
    await expect(createOrder({ subtotal_cents: 6900, total_cents: 8140 })).rejects.toThrow(/do not match/);
  });

  it("is reserved to the server", async () => {
    for (const actor of [{ role: "anon" as const }, { role: "authenticated" as const, sub: alice, aal: "aal2" as const }]) {
      await expect(
        as(db, actor, (tx) => tx.query("select * from public.create_checkout_order('{}'::jsonb, '[]'::jsonb)")),
      ).rejects.toThrow(/permission denied/);
      await expect(as(db, actor, (tx) => tx.query("select public.close_checkout_session('cs_x')"))).rejects.toThrow(/permission denied/);
    }
  });
});

describe("payment confirmation", () => {
  it("keeps one open session, confirms once, and flags a second payment", async () => {
    const order = await createOrder();
    await call("select public.register_checkout_session($1, 'cs_a', 8040, 'CAD', false) as r", [order.order_id]);
    await call("select public.register_checkout_session($1, 'cs_b', 8040, 'CAD', false) as r", [order.order_id]);
    const sessions = (await db.query<{ provider_checkout_id: string; status: string }>(
      "select provider_checkout_id, status from public.payments where order_id = $1 order by provider_checkout_id",
      [order.order_id],
    )).rows;
    expect(sessions).toEqual([
      { provider_checkout_id: "cs_a", status: "cancelled" },
      { provider_checkout_id: "cs_b", status: "pending" },
    ]);

    expect(await markPaid(order.order_id, "pi_b", "cs_b", 100)).toBe("amount_mismatch");
    expect(await markPaid(order.order_id, "pi_b", "cs_b")).toBe("paid");
    expect(await markPaid(order.order_id, "pi_b", "cs_b")).toBe("already_paid");
    expect(await markPaid(order.order_id, "pi_other", "cs_a")).toBe("duplicate_payment");

    const paid = await one(db.query<{ provider_payment_id: string; status: string }>(
      "select provider_payment_id, status from public.payments where provider_checkout_id = 'cs_b'",
    ));
    expect(paid).toEqual({ provider_payment_id: "pi_b", status: "succeeded" });
    expect(await outbox(`order_confirmation:${order.order_id}`)).toEqual([{ template: "order_confirmation", to_email: "alice@example.com" }]);
    expect(await outbox(`admin_new_order:${order.order_id}`)).toEqual([{ template: "admin_new_order", to_email: "alertes@example.com" }]);

    await call("select public.record_extra_payment($1, 'pi_other', 'cs_a', 8040, 'CAD', false, 'double paiement') as r", [order.order_id]);
    const extra = await one(db.query<{ status: string; refunded_cents: number }>("select status, refunded_cents from public.payments where provider_payment_id = 'pi_other'"));
    expect(extra).toEqual({ status: "refunded", refunded_cents: 8040 });
    expect(await outbox("admin_extra_payment:pi_other")).toHaveLength(1);
    const order2 = await one(db.query<{ payment_status: string; refunded_cents: number }>("select payment_status, refunded_cents from public.orders where id = $1", [order.order_id]));
    expect(order2).toEqual({ payment_status: "paid", refunded_cents: 0 });
  });

  it("never accepts a payment for a cancelled order", async () => {
    const order = await createOrder();
    expect(await call<string>("select public.cancel_order($1, 'Panier modifié avant paiement', false) as r", [order.order_id])).toBe("cancelled");
    expect(await markPaid(order.order_id, "pi_late", "cs_late")).toBe("order_cancelled");
    expect(await outbox(`order_cancelled:${order.order_id}`)).toHaveLength(0);
  });
});

describe("cancellation", () => {
  it("is allowed to the server and MFA staff only, notifies the customer, and never after shipping", async () => {
    const order = await createOrder();
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) => tx.query("select public.cancel_order($1, 'Je change d’avis', true)", [order.order_id])),
    ).rejects.toThrow(/not allowed/);
    const byAdmin = await as(db, { role: "authenticated", sub: admin, aal: "aal2" }, async (tx) =>
      (await tx.query<{ r: string }>("select public.cancel_order($1, 'Rupture chez le fournisseur', true) as r", [order.order_id])).rows[0]!.r,
    );
    expect(byAdmin).toBe("cancelled");
    expect(await outbox(`order_cancelled:${order.order_id}`)).toEqual([{ template: "order_cancelled", to_email: "alice@example.com" }]);
    expect(await call<string>("select public.cancel_order($1, 'Encore', true) as r", [order.order_id])).toBe("already_cancelled");

    const shipped = await createOrder();
    await markPaid(shipped.order_id, `pi_${shipped.order_id}`, `cs_${shipped.order_id}`);
    await db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [shipped.order_id]);
    expect(await call<string>("select public.cancel_order($1, 'Trop tard', true) as r", [shipped.order_id])).toBe("already_shipped");
  });
});

describe("refunds and disputes", () => {
  it("emails the customer when a refund succeeds and alerts the owner when it fails", async () => {
    const order = await createOrder();
    await markPaid(order.order_id, `pi_${order.order_id}`, `cs_${order.order_id}`);
    const reserve = (amount: number, key: string) =>
      as(db, server, async (tx) =>
        (await tx.query<{ id: string }>("select (public.request_refund($1, $2, 'Retour accepté', $3)).id", [order.order_id, amount, key])).rows[0]!.id,
      );
    const ok = await reserve(2000, `refund-ok-${order.order_id}`);
    await call("select (public.apply_refund_result($1, 'succeeded', 're_ok')).id as r", [ok]);
    expect(await outbox(`refund_processed:${ok}`)).toEqual([{ template: "refund_processed", to_email: "alice@example.com" }]);
    const status = await one(db.query<{ payment_status: string; refunded_cents: number }>("select payment_status, refunded_cents from public.orders where id = $1", [order.order_id]));
    expect(status).toEqual({ payment_status: "partially_refunded", refunded_cents: 2000 });

    const ko = await reserve(1000, `refund-ko-${order.order_id}`);
    await call("select (public.apply_refund_result($1, 'failed')).id as r", [ko]);
    expect(await outbox(`admin_refund_failed:${ko}`)).toEqual([{ template: "admin_refund_failed", to_email: "alertes@example.com" }]);
    // Still capped: 8040 paid, 2000 refunded, the failed 1000 is released.
    await expect(reserve(6041, `refund-too-much-${order.order_id}`)).rejects.toThrow(/exceeds/);
    expect(await reserve(6040, `refund-rest-${order.order_id}`)).toBeTruthy();
  });

  it("records disputes once and alerts the owner", async () => {
    const order = await createOrder();
    const pi = `pi_${order.order_id}`;
    await markPaid(order.order_id, pi, `cs_${order.order_id}`);
    const dispute = (status: string) =>
      call<string>("select public.upsert_dispute('dp_1', $1, 8040, 'CAD', 'fraudulent', $2::public.dispute_status, now() + interval '7 days') as r", [pi, status]);
    expect(await dispute("open")).toBe("created");
    expect(await dispute("under_review")).toBe("updated");
    expect(await call<string>("select public.upsert_dispute('dp_2', 'pi_unknown', 1, 'CAD', 'x', 'open', null) as r")).toBe("payment_not_found");
    expect(await outbox("admin_dispute:dp_1")).toHaveLength(1);
  });

  it("writes payment changes to the audit log", async () => {
    const rows = await db.query<{ n: string }>("select count(*) as n from public.audit_logs where entity_type = 'payments'");
    expect(Number(rows.rows[0]!.n)).toBeGreaterThan(0);
  });
});
