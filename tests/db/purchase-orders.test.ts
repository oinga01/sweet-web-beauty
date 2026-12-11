import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let alice: string;
let orderId: string;
const variants: Record<string, string> = {};
const suppliers: Record<string, string> = {};
const server = { role: "service_role" as const };
const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const asAdmin = <T>(fn: Parameters<typeof as<T>>[2]) => as(db, { role: "authenticated", sub: admin, aal: "aal2" }, fn);

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  alice = await createUser(db, "alice@example.com");
  await grantRole(db, admin, "admin");

  const brand = await one(db.query<{ id: string }>("insert into public.brands (slug, name, authorization_status) values ('b', 'B', 'authorized') returning id"));
  const product = await one(
    db.query<{ id: string }>("insert into public.products (slug, brand_id, name_fr, name_en) values ('p', $1, 'Sérum', 'Serum') returning id", [brand.id]),
  );
  for (const sku of ["V1", "V2", "V3"]) {
    variants[sku] = (
      await one(
        db.query<{ id: string }>("insert into public.product_variants (product_id, sku, name_fr, name_en, availability) values ($1, $2, $2, $2, 'available') returning id", [
          product.id,
          sku,
        ]),
      )
    ).id;
  }
  for (const [name, currency] of [
    ["A", "CAD"],
    ["B", "USD"],
  ] as const) {
    suppliers[name] = (
      await one(db.query<{ id: string }>("insert into public.suppliers (name, country, billing_currency, status) values ($1, 'CA', $2, 'active') returning id", [name, currency]))
    ).id;
  }
  await db.query(
    "insert into public.supplier_products (supplier_id, variant_id, unit_cost_cents, cost_currency, is_preferred, supplier_sku) values ($1, $2, 1200, 'CAD', true, 'A-1'), ($3, $4, 800, 'USD', true, 'B-2')",
    [suppliers.A, variants.V1, suppliers.B, variants.V2],
  );

  const item = (sku: string, price: number, quantity: number) => ({
    product_id: product.id,
    variant_id: variants[sku],
    product_name: "Sérum",
    variant_name: sku,
    sku,
    unit_price_cents: price,
    quantity,
    line_discount_cents: 0,
  });
  const order = {
    checkout_reference: "attempt-purchase-orders-0001:x",
    user_id: alice,
    email: "alice@example.com",
    locale: "fr",
    market: "CA",
    currency: "CAD",
    subtotal_cents: 3000 * 2 + 2000 + 1000,
    discount_cents: 0,
    shipping_cents: 0,
    tax_cents: 0,
    total_cents: 9000,
    shipping_address: { fullName: "Alice", line1: "1 rue", city: "Ottawa", region: "ON", postalCode: "K1A 0B1", country: "CA" },
    livemode: false,
  };
  orderId = await as(db, server, async (tx) =>
    (await tx.query<{ order_id: string }>("select order_id from public.create_checkout_order($1::jsonb, $2::jsonb)", [
      JSON.stringify(order),
      JSON.stringify([item("V1", 3000, 2), item("V2", 2000, 1), item("V3", 1000, 1)]),
    ])).rows[0]!.order_id,
  );
});

const generate = () => asAdmin(async (tx) => (await tx.query<{ r: { created: number; missing: string[] } }>("select public.generate_purchase_orders($1) as r", [orderId])).rows[0]!.r);
const procurement = () => one(db.query<{ procurement_status: string }>("select procurement_status from public.orders where id = $1", [orderId])).then((r) => r.procurement_status);
const poOf = (supplier: string) =>
  one(db.query<{ id: string; status: string; total_cost_cents: number | null; cost_currency: string | null }>("select id, status, total_cost_cents, cost_currency from public.supplier_purchase_orders where order_id = $1 and supplier_id = $2", [orderId, supplier]));
const setStatus = (poId: string, status: string) => asAdmin((tx) => tx.query("update public.supplier_purchase_orders set status = $2 where id = $1", [poId, status]));

describe("purchase orders", () => {
  it("are only generated for a paid order", async () => {
    await expect(generate()).rejects.toThrow(/paid, active order/);
  });

  it("group lines by supplier, keep costs, flag lines without supplier, and are idempotent", async () => {
    await as(db, server, (tx) => tx.query("select public.mark_order_paid($1, 'stripe', 'pi_po', 'cs_po', 9000, 'CAD', false)", [orderId]));
    const result = await generate();
    expect(result.created).toBe(2);
    expect(result.missing).toEqual(["Sérum — V3"]);
    expect(await poOf(suppliers.A!)).toMatchObject({ status: "draft", total_cost_cents: 2400, cost_currency: "CAD" });
    expect(await poOf(suppliers.B!)).toMatchObject({ status: "draft", total_cost_cents: 800, cost_currency: "USD" });
    expect(await procurement()).toBe("awaiting_supplier");
    expect((await generate()).created).toBe(0);
  });

  it("are refused to customers", async () => {
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) => tx.query("select public.generate_purchase_orders($1)", [orderId])),
    ).rejects.toThrow(/not allowed/);
    const visible = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, async (tx) => (await tx.query("select id from public.supplier_purchase_orders")).rows.length);
    expect(visible).toBe(0);
  });

  it("follow a controlled life cycle that drives the order's supplier status", async () => {
    const a = (await poOf(suppliers.A!)).id;
    const b = (await poOf(suppliers.B!)).id;
    await expect(setStatus(a, "confirmed")).rejects.toThrow(/invalid purchase order status transition/);
    await setStatus(a, "sent");
    expect(await procurement()).toBe("awaiting_supplier");
    await setStatus(b, "sent");
    expect(await procurement()).toBe("ordered");
    await setStatus(a, "confirmed");
    await setStatus(b, "confirmed");
    expect(await procurement()).toBe("confirmed");
    await setStatus(a, "problem");
    expect(await procurement()).toBe("supplier_issue");
    const sent = await one(db.query<{ sent_at: string | null; confirmed_at: string | null }>("select sent_at, confirmed_at from public.supplier_purchase_orders where id = $1", [a]));
    expect(sent.sent_at).not.toBeNull();
    expect(sent.confirmed_at).not.toBeNull();
    const history = await db.query("select id from public.order_status_history where order_id = $1 and note like 'Bon de commande %'", [orderId]);
    expect(history.rows.length).toBeGreaterThanOrEqual(5);
  });
});

describe("delivery issues", () => {
  it("put a shipped order in delivery exception and are resolved with a trace", async () => {
    await db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [orderId]);
    const issue = await asAdmin(async (tx) =>
      (await tx.query<{ id: string }>("insert into public.delivery_issues (order_id, kind, description) values ($1, 'lost', 'Colis perdu selon le transporteur') returning id", [orderId])).rows[0]!,
    );
    expect(await one(db.query<{ fulfillment_status: string }>("select fulfillment_status from public.orders where id = $1", [orderId]))).toEqual({ fulfillment_status: "delivery_exception" });
    await asAdmin((tx) => tx.query("update public.delivery_issues set status = 'resolved', resolution = 'Renvoi par le fournisseur' where id = $1", [issue.id]));
    const resolved = await one(db.query<{ resolved_at: string | null }>("select resolved_at from public.delivery_issues where id = $1", [issue.id]));
    expect(resolved.resolved_at).not.toBeNull();
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) => tx.query("insert into public.delivery_issues (order_id, kind, description) values ($1, 'lost', 'test')", [orderId])),
    ).rejects.toThrow(/row-level security/);
  });
});
