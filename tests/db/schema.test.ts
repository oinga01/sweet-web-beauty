import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let alice: string; // customer
let bob: string; // customer
let owner: string; // admin
let publishedProductId: string;
let draftProductId: string;
let demoProductId: string;
let sunscreenProductId: string;
let variantId: string;

async function one<T>(promise: Promise<{ rows: T[] }>): Promise<T> {
  const { rows } = await promise;
  if (rows.length !== 1) throw new Error(`expected one row, got ${rows.length}`);
  return rows[0]!;
}

async function createOrder(userId: string | null, email: string): Promise<{ id: string; order_number: string }> {
  const order = await one(
    db.query<{ id: string; order_number: string }>(
      `insert into public.orders (user_id, email, locale, market, currency, subtotal_cents, shipping_cents, tax_cents, total_cents, shipping_address)
       values ($1, $2, 'fr', 'CA', 'CAD', 3200, 800, 520, 4520, '{"city":"Ottawa"}') returning id, order_number`,
      [userId, email],
    ),
  );
  await db.query(
    `insert into public.order_items (order_id, product_id, variant_id, product_name, variant_name, sku, unit_price_cents, quantity, line_subtotal_cents, line_total_cents)
     values ($1, $2, $3, 'Sérum éclat', '30 ml', 'SWB-SER-30', 3200, 1, 3200, 3200)`,
    [order.id, publishedProductId, variantId],
  );
  return order;
}

beforeAll(async () => {
  db = await createTestDb();
  alice = await createUser(db, "alice@example.com");
  bob = await createUser(db, "bob@example.com");
  owner = await createUser(db, "owner@example.com");
  await grantRole(db, owner, "admin");

  const brand = await one(
    db.query<{ id: string }>(
      "insert into public.brands (slug, name, authorization_status) values ('swb', 'Sweet Web Beauty', 'private_label') returning id",
    ),
  );
  const serums = await one(
    db.query<{ id: string }>("insert into public.categories (slug, name_fr, name_en) values ('serums', 'Sérums', 'Serums') returning id"),
  );
  const sun = await one(
    db.query<{ id: string }>(
      "insert into public.categories (slug, name_fr, name_en, requires_special_review) values ('soins-solaires', 'Soins solaires', 'Sun care', true) returning id",
    ),
  );
  const insertProduct = (slug: string, category: string, status: string, isDemo: boolean) =>
    one(
      db.query<{ id: string }>(
        `insert into public.products (slug, brand_id, primary_category_id, name_fr, name_en, status, is_demo, published_at)
         values ($1, $2, $3, $1, $1, $4::public.publication_status, $5,
                 case when $4::text = 'published' then now() end) returning id`,
        [slug, brand.id, category, status, isDemo],
      ),
    );
  publishedProductId = (await insertProduct("serum-eclat", serums.id, "published", false)).id;
  draftProductId = (await insertProduct("serum-brouillon", serums.id, "draft", false)).id;
  demoProductId = (await insertProduct("serum-demo", serums.id, "published", true)).id;
  sunscreenProductId = (await insertProduct("ecran-solaire", sun.id, "published", false)).id;

  variantId = (
    await one(
      db.query<{ id: string }>(
        `insert into public.product_variants (product_id, sku, name_fr, name_en, size_value, size_unit, weight_grams, availability)
         values ($1, 'SWB-SER-30', '30 ml', '30 ml', 30, 'ml', 120, 'available') returning id`,
        [publishedProductId],
      ),
    )
  ).id;
  await db.query(
    "insert into public.product_prices (variant_id, market, currency, amount_cents) values ($1, 'CA', 'CAD', 3200), ($1, 'US', 'USD', 2600)",
    [variantId],
  );
});

describe("schema integrity", () => {
  it("enables row level security on every public table", async () => {
    const { rows } = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("rejects a price whose currency does not match the market", async () => {
    await expect(
      db.query("update public.product_prices set currency = 'USD' where variant_id = $1 and market = 'CA'", [variantId]),
    ).rejects.toThrow(/product_prices_currency_matches_market/);
  });

  it("rejects an order whose total is inconsistent", async () => {
    await expect(
      db.query(
        `insert into public.orders (email, locale, market, currency, subtotal_cents, total_cents, shipping_address)
         values ('x@example.com', 'fr', 'CA', 'CAD', 1000, 999, '{}')`,
      ),
    ).rejects.toThrow(/orders_total_consistent/);
  });

  it("rejects an invalid Canadian postal code", async () => {
    await expect(
      db.query(
        `insert into public.addresses (user_id, full_name, line1, city, region_code, postal_code, country)
         values ($1, 'Alice', '1 rue', 'Ottawa', 'ON', 'D1A 1A1', 'CA')`,
        [alice],
      ),
    ).rejects.toThrow(/addresses_postal_code_format/);
  });

  it("gives every order a unique, sequential number", async () => {
    const a = await createOrder(alice, "alice@example.com");
    const b = await createOrder(bob, "bob@example.com");
    expect(a.order_number).toMatch(/^SWB-\d{7}$/);
    expect(a.order_number).not.toBe(b.order_number);
  });
});

describe("row level security", () => {
  it("lets visitors read published products only", async () => {
    const slugs = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ slug: string }>("select slug from public.products order by slug")).rows.map((r) => r.slug),
    );
    expect(slugs).toContain("serum-eclat");
    expect(slugs).not.toContain("serum-brouillon");
    expect(draftProductId).toBeTruthy();
  });

  it("lets visitors read tax rates but never change them", async () => {
    const rates = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query("select tax_type from public.tax_settings where region_code = 'ON'")).rows,
    );
    expect(rates).toEqual([{ tax_type: "HST" }]);
    await expect(
      as(db, { role: "anon" }, (tx) => tx.query("update public.tax_settings set is_collected = true")),
    ).rejects.toThrow(/permission denied/);
    const changed = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) =>
      tx.query("update public.tax_settings set is_collected = true"),
    );
    expect(changed.affectedRows).toBe(0);
  });

  it("denies visitors any access to suppliers, orders and audit logs", async () => {
    for (const table of ["suppliers", "orders", "audit_logs", "promotions"]) {
      await expect(
        as(db, { role: "anon" }, (tx) => tx.query(`select * from public.${table}`)),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("never shows a customer another customer's order", async () => {
    await createOrder(bob, "bob@example.com");
    const visible = await as(db, { role: "authenticated", sub: alice }, async (tx) =>
      (await tx.query<{ user_id: string }>("select user_id from public.orders")).rows,
    );
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.every((o) => o.user_id === alice)).toBe(true);

    const items = await as(db, { role: "authenticated", sub: alice }, async (tx) =>
      (await tx.query<{ order_id: string }>(
        "select oi.order_id from public.order_items oi join public.orders o on o.id = oi.order_id where o.user_id <> $1",
        [alice],
      )).rows,
    );
    expect(items).toEqual([]);
  });

  it("forbids customers from changing payment status, even on their own order", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await expect(
      as(db, { role: "authenticated", sub: alice }, (tx) =>
        tx.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("ignores procurement updates from non-staff users", async () => {
    const order = await createOrder(alice, "alice@example.com");
    const result = await as(db, { role: "authenticated", sub: alice }, (tx) =>
      tx.query("update public.orders set procurement_status = 'ordered' where id = $1", [order.id]),
    );
    expect(result.affectedRows).toBe(0);
  });

  it("prevents users from granting themselves a role", async () => {
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) =>
        tx.query("insert into public.user_roles (user_id, role_id) select $1, id from public.roles where key = 'admin'", [alice]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("requires MFA (aal2) for admin access", async () => {
    await db.query(
      "insert into public.suppliers (name, country, billing_currency, served_countries) values ('Fournisseur A', 'CA', 'CAD', '{CA,US}')",
    );
    const withoutMfa = await as(db, { role: "authenticated", sub: owner, aal: "aal1" }, async (tx) =>
      (await tx.query("select id from public.suppliers")).rows.length,
    );
    const withMfa = await as(db, { role: "authenticated", sub: owner, aal: "aal2" }, async (tx) =>
      (await tx.query("select id from public.suppliers")).rows.length,
    );
    expect(withoutMfa).toBe(0);
    expect(withMfa).toBe(1);
  });

  it("does not let a regular customer read suppliers even with MFA", async () => {
    const count = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, async (tx) =>
      (await tx.query("select id from public.suppliers")).rows.length,
    );
    expect(count).toBe(0);
  });

  it("keeps payment functions out of reach of customers", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await expect(
      as(db, { role: "authenticated", sub: alice }, (tx) =>
        tx.query("select public.mark_order_paid($1, 'stripe', 'pi_x', 'cs_x', 4520, 'CAD', false)", [order.id]),
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("order status rules", () => {
  it("allows pending -> paid and records history", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    const history = await db.query<{ kind: string; to_status: string }>(
      "select kind, to_status from public.order_status_history where order_id = $1",
      [order.id],
    );
    expect(history.rows).toEqual([{ kind: "payment", to_status: "paid" }]);
  });

  it("rejects an illegal payment transition (paid -> pending)", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    await expect(
      db.query("update public.orders set payment_status = 'pending' where id = $1", [order.id]),
    ).rejects.toThrow(/invalid payment status transition/);
  });

  it("refuses procurement and shipping before payment", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await expect(
      db.query("update public.orders set procurement_status = 'ordered' where id = $1", [order.id]),
    ).rejects.toThrow(/paid order/);
    await expect(
      db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [order.id]),
    ).rejects.toThrow(/paid order/);
  });

  it("rejects skipping fulfillment steps (not_shipped -> delivered)", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    await expect(
      db.query("update public.orders set fulfillment_status = 'delivered' where id = $1", [order.id]),
    ).rejects.toThrow(/invalid fulfillment status transition/);
  });

  it("freezes amounts once the order is paid", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    await expect(
      db.query(
        "update public.orders set subtotal_cents = 100, total_cents = 1420 where id = $1",
        [order.id],
      ),
    ).rejects.toThrow(/frozen/);
  });

  it("lets staff with MFA move procurement forward on a paid order", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    const result = await as(db, { role: "authenticated", sub: owner, aal: "aal2" }, (tx) =>
      tx.query("update public.orders set procurement_status = 'awaiting_supplier' where id = $1", [order.id]),
    );
    expect(result.affectedRows).toBe(1);
  });

  it("lets an MFA admin record supplier costs but never change prices", async () => {
    const order = await createOrder(alice, "alice@example.com");
    const item = await one(db.query<{ id: string }>("select id from public.order_items where order_id = $1", [order.id]));
    const updated = await as(db, { role: "authenticated", sub: owner, aal: "aal2" }, (tx) =>
      tx.query("update public.order_items set unit_cost_cents = 1200, cost_currency = 'CAD' where id = $1", [item.id]),
    );
    expect(updated.affectedRows).toBe(1);
    await expect(
      as(db, { role: "authenticated", sub: owner, aal: "aal2" }, (tx) =>
        tx.query("update public.order_items set unit_price_cents = 1 where id = $1", [item.id]),
      ),
    ).rejects.toThrow(/permission denied/);
    const byCustomer = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) =>
      tx.query("update public.order_items set unit_cost_cents = 1 where id = $1", [item.id]),
    );
    expect(byCustomer.affectedRows).toBe(0);
  });

  it("never ships more units than ordered", async () => {
    const order = await createOrder(alice, "alice@example.com");
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    const item = await one(db.query<{ id: string }>("select id from public.order_items where order_id = $1", [order.id]));
    const shipment = await one(
      db.query<{ id: string }>("insert into public.shipments (order_id) values ($1) returning id", [order.id]),
    );
    await db.query("insert into public.shipment_items (shipment_id, order_item_id, quantity) values ($1, $2, 1)", [shipment.id, item.id]);
    const second = await one(
      db.query<{ id: string }>("insert into public.shipments (order_id) values ($1) returning id", [order.id]),
    );
    await expect(
      db.query("insert into public.shipment_items (shipment_id, order_item_id, quantity) values ($1, $2, 1)", [second.id, item.id]),
    ).rejects.toThrow(/exceed ordered quantity/);
  });
});

describe("payments and webhooks", () => {
  it("records each provider event once (duplicate webhooks are detected)", async () => {
    const first = await as(db, { role: "service_role" }, async (tx) =>
      (await tx.query<{ r: string }>("select public.record_payment_event('stripe', 'evt_1', 'checkout.session.completed', false, '{}') as r")).rows[0]!.r,
    );
    const retry = await as(db, { role: "service_role" }, async (tx) =>
      (await tx.query<{ r: string }>("select public.record_payment_event('stripe', 'evt_1', 'checkout.session.completed', false, '{}') as r")).rows[0]!.r,
    );
    await as(db, { role: "service_role" }, (tx) =>
      tx.query("select public.complete_payment_event('stripe', 'evt_1', 'processed')"),
    );
    const duplicate = await as(db, { role: "service_role" }, async (tx) =>
      (await tx.query<{ r: string }>("select public.record_payment_event('stripe', 'evt_1', 'checkout.session.completed', false, '{}') as r")).rows[0]!.r,
    );
    expect([first, retry, duplicate]).toEqual(["new", "retry", "duplicate"]);
  });

  it("marks an order paid only when amount and currency match, exactly once", async () => {
    const order = await createOrder(alice, "alice@example.com");
    const call = (amount: number, currency: string) =>
      as(db, { role: "service_role" }, async (tx) =>
        (await tx.query<{ r: string }>(
          "select public.mark_order_paid($1, 'stripe', $4, $5, $2, $3::public.currency_code, false) as r",
          [order.id, amount, currency, `pi_${order.id}`, `cs_${order.id}`],
        )).rows[0]!.r,
      );

    expect(await call(100, "CAD")).toBe("amount_mismatch");
    expect(await call(4520, "USD")).toBe("amount_mismatch");
    expect(await call(4520, "CAD")).toBe("paid");
    expect(await call(4520, "CAD")).toBe("already_paid");

    const status = await one(db.query<{ payment_status: string }>("select payment_status from public.orders where id = $1", [order.id]));
    expect(status.payment_status).toBe("paid");
    const payments = await db.query("select id from public.payments where order_id = $1", [order.id]);
    expect(payments.rows).toHaveLength(1);
    const emails = await db.query("select id from public.email_outbox where dedupe_key = $1", [`order_confirmation:${order.id}`]);
    expect(emails.rows).toHaveLength(1);
  });

  it("refuses a live payment for a test order", async () => {
    const order = await createOrder(alice, "alice@example.com");
    const result = await as(db, { role: "service_role" }, async (tx) =>
      (await tx.query<{ r: string }>(
        "select public.mark_order_paid($1, 'stripe', 'pi_live', 'cs_live', 4520, 'CAD', true) as r",
        [order.id],
      )).rows[0]!.r,
    );
    expect(result).toBe("livemode_mismatch");
  });
});

describe("refunds", () => {
  async function paidOrder() {
    const order = await createOrder(alice, "alice@example.com");
    await as(db, { role: "service_role" }, (tx) =>
      tx.query("select public.mark_order_paid($1, 'stripe', $2, $3, 4520, 'CAD', false)", [
        order.id,
        `pi_${order.id}`,
        `cs_${order.id}`,
      ]),
    );
    return order;
  }
  const request = (orderId: string, amount: number, key: string) =>
    as(db, { role: "service_role" }, async (tx) =>
      (await tx.query<{ id: string; amount_cents: number }>(
        "select (r).id, (r).amount_cents from (select public.request_refund($1, $2, 'test', $3) as r) s",
        [orderId, amount, key],
      )).rows[0]!,
    );
  const apply = (refundId: string) =>
    as(db, { role: "service_role" }, (tx) =>
      tx.query("select public.apply_refund_result($1, 'succeeded', $2)", [refundId, `re_${refundId}`]),
    );

  it("supports partial then full refund, never exceeding the amount paid", async () => {
    const order = await paidOrder();
    const partial = await request(order.id, 1520, "refund-key-partial-1");
    await apply(partial.id);
    let status = await one(db.query<{ payment_status: string; refunded_cents: number }>(
      "select payment_status, refunded_cents from public.orders where id = $1", [order.id]));
    expect(status).toEqual({ payment_status: "partially_refunded", refunded_cents: 1520 });

    await expect(request(order.id, 3001, "refund-key-too-much")).rejects.toThrow(/exceeds the refundable amount/);

    const rest = await request(order.id, 3000, "refund-key-rest-1");
    await apply(rest.id);
    status = await one(db.query<{ payment_status: string; refunded_cents: number }>(
      "select payment_status, refunded_cents from public.orders where id = $1", [order.id]));
    expect(status).toEqual({ payment_status: "refunded", refunded_cents: 4520 });
  });

  it("never executes the same refund twice (idempotency key)", async () => {
    const order = await paidOrder();
    const a = await request(order.id, 1000, "refund-key-same-1");
    const b = await request(order.id, 1000, "refund-key-same-1");
    expect(b.id).toBe(a.id);
    await expect(request(order.id, 2000, "refund-key-same-1")).rejects.toThrow(/different parameters/);
    await apply(a.id);
    await apply(a.id); // applying the same result twice is harmless
    const status = await one(db.query<{ refunded_cents: number }>("select refunded_cents from public.orders where id = $1", [order.id]));
    expect(status.refunded_cents).toBe(1000);
  });

  it("rejects refunds requested by a customer", async () => {
    const order = await paidOrder();
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) =>
        tx.query("select public.request_refund($1, 100, 'x', 'refund-key-customer')", [order.id]),
      ),
    ).rejects.toThrow(/not allowed/);
  });
});

describe("compliance and reviews", () => {
  it("never approves a demo product for sale", async () => {
    await expect(
      db.query("insert into public.product_market_approvals (product_id, market, status) values ($1, 'CA', 'approved')", [demoProductId]),
    ).rejects.toThrow(/demo products/);
  });

  it("requires a special review before approving a sensitive product", async () => {
    await expect(
      db.query("insert into public.product_market_approvals (product_id, market, status) values ($1, 'CA', 'approved')", [sunscreenProductId]),
    ).rejects.toThrow(/special regulatory review/);
    await db.query("update public.products set special_review_completed_at = now() where id = $1", [sunscreenProductId]);
    await db.query("insert into public.product_market_approvals (product_id, market, status) values ($1, 'CA', 'approved')", [sunscreenProductId]);
  });

  it("only accepts reviews for delivered purchases, always pending first", async () => {
    const order = await createOrder(alice, "alice@example.com");
    const item = await one(db.query<{ id: string }>("select id from public.order_items where order_id = $1", [order.id]));
    const insertReview = () =>
      as(db, { role: "authenticated", sub: alice }, (tx) =>
        tx.query(
          "insert into public.reviews (product_id, user_id, order_item_id, rating, body, locale) values ($1, $2, $3, 5, 'Texture agréable.', 'fr')",
          [publishedProductId, alice, item.id],
        ),
      );
    await expect(insertReview()).rejects.toThrow(/delivered purchases/);

    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    await db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [order.id]);
    await db.query("update public.orders set fulfillment_status = 'delivered' where id = $1", [order.id]);
    await insertReview();
    const review = await one(db.query<{ status: string }>("select status from public.reviews where order_item_id = $1", [item.id]));
    expect(review.status).toBe("pending");
  });
});

describe("audit and popularity", () => {
  it("writes an audit entry on price changes and keeps the log append-only", async () => {
    await db.query("update public.product_prices set amount_cents = 3400 where variant_id = $1 and market = 'CA'", [variantId]);
    const log = await db.query<{ action: string }>(
      "select action from public.audit_logs where entity_type = 'product_prices' and entity_id = $1",
      [variantId],
    );
    expect(log.rows.map((r) => r.action)).toContain("UPDATE");
    await expect(db.query("delete from public.audit_logs")).rejects.toThrow(/append-only/);
  });

  it("reports no best sellers until real live sales exist", async () => {
    const popular = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query("select * from public.get_popular_product_ids(10)")).rows,
    );
    expect(popular).toEqual([]);
  });
});
