import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let alice: string;
let bob: string;
let orderId: string;
let orderNumber: string;
let itemId: string;
const server = { role: "service_role" as const };
const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const asUser = <T>(sub: string, fn: Parameters<typeof as<T>>[2]) => as(db, { role: "authenticated", sub, aal: "aal2" }, fn);
const outbox = async (prefix: string) =>
  (await db.query<{ template: string; to_email: string }>("select template, to_email from public.email_outbox where dedupe_key like $1 order by created_at", [`${prefix}%`])).rows;

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  alice = await createUser(db, "alice@example.com");
  bob = await createUser(db, "bob@example.com");
  await grantRole(db, admin, "admin");
  await db.query("update public.store_settings set admin_notification_email = 'alertes@example.com' where id = 1");

  const brand = await one(db.query<{ id: string }>("insert into public.brands (slug, name, authorization_status) values ('b', 'B', 'authorized') returning id"));
  const product = await one(db.query<{ id: string }>("insert into public.products (slug, brand_id, name_fr, name_en) values ('p', $1, 'Crème', 'Cream') returning id", [brand.id]));
  const variant = await one(
    db.query<{ id: string }>("insert into public.product_variants (product_id, sku, name_fr, name_en, availability) values ($1, 'CR-50', '50 ml', '50 ml', 'available') returning id", [product.id]),
  );
  const created = await as(db, server, async (tx) =>
    (await tx.query<{ order_id: string; order_number: string }>("select order_id, order_number from public.create_checkout_order($1::jsonb, $2::jsonb)", [
      JSON.stringify({
        checkout_reference: "attempt-support-returns-0001:x",
        user_id: alice,
        email: "alice@example.com",
        locale: "fr",
        market: "CA",
        currency: "CAD",
        subtotal_cents: 6000,
        discount_cents: 0,
        shipping_cents: 0,
        tax_cents: 0,
        total_cents: 6000,
        shipping_address: { fullName: "Alice" },
        livemode: false,
      }),
      JSON.stringify([{ product_id: product.id, variant_id: variant.id, product_name: "Crème", variant_name: "50 ml", sku: "CR-50", unit_price_cents: 3000, quantity: 2, line_discount_cents: 0 }]),
    ])).rows[0]!,
  );
  orderId = created.order_id;
  orderNumber = created.order_number;
  itemId = (await one(db.query<{ id: string }>("select id from public.order_items where order_id = $1", [orderId]))).id;
});

const createRequest = (message: string, orderRef: string | null, email = "alice@example.com", user: string | null = alice) =>
  as(db, server, async (tx) =>
    (await tx.query<{ request_id: string; reference: string; priority: string }>("select * from public.create_support_request($1, 'Alice', $2, 'Ma commande', $3, 'order', $4, 'fr')", [
      user,
      email,
      message,
      orderRef,
    ])).rows[0]!,
  );

describe("support requests", () => {
  it("get a reference, a priority, an acknowledgement, and an alert when urgent", async () => {
    const normal = await createRequest("Quand arrivera ma commande ?", orderNumber);
    expect(normal.reference).toMatch(/^SUP-\d{7}$/);
    expect(normal.priority).toBe("normal");
    expect(await outbox(`support_received:${normal.request_id}`)).toEqual([{ template: "support_received", to_email: "alice@example.com" }]);
    const linked = await one(db.query<{ order_id: string }>("select order_id from public.support_requests where id = $1", [normal.request_id]));
    expect(linked.order_id).toBe(orderId);

    const urgent = await createRequest("J'ai une réaction sur la peau après utilisation", null);
    expect(urgent.priority).toBe("urgent");
    expect(await outbox(`admin_support_urgent:${urgent.request_id}`)).toEqual([{ template: "admin_support_urgent", to_email: "alertes@example.com" }]);

    // Someone else's order number is never linked.
    const stranger = await createRequest("Question", orderNumber, "intrus@example.com", null);
    const notLinked = await one(db.query<{ order_id: string | null }>("select order_id from public.support_requests where id = $1", [stranger.request_id]));
    expect(notLinked.order_id).toBeNull();
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.create_support_request(null, 'x', 'x@example.com', 's', 'm', 'other', null, 'fr')"))).rejects.toThrow(/permission denied/);
  });

  it("show each customer her own thread only, never the internal notes", async () => {
    const request = await createRequest("Bonjour, une question sur ma livraison", null);
    await asUser(admin, (tx) => tx.query("select public.reply_support_request($1, 'Note interne : vérifier le transporteur', true, 'open')", [request.request_id]));
    await asUser(admin, (tx) => tx.query("select public.reply_support_request($1, 'Votre colis arrive demain.', false, 'pending')", [request.request_id]));
    expect((await outbox("support_reply:")).length).toBe(1);

    const forAlice = await asUser(alice, async (tx) => (await tx.query<{ body: string }>("select body from public.support_messages where request_id = $1 order by created_at", [request.request_id])).rows);
    expect(forAlice.map((m) => m.body)).toEqual(["Bonjour, une question sur ma livraison", "Votre colis arrive demain."]);
    const forBob = await asUser(bob, async (tx) => (await tx.query("select id from public.support_requests")).rows.length);
    expect(forBob).toBe(0);

    expect(await asUser(alice, async (tx) => (await tx.query<{ r: string }>("select public.add_support_message($1, 'Merci !') as r", [request.request_id])).rows[0]!.r)).toBe("added");
    await expect(asUser(bob, (tx) => tx.query("select public.add_support_message($1, 'Intrusion')", [request.request_id]))).rejects.toThrow(/request not found/);
    await expect(asUser(alice, (tx) => tx.query("select public.reply_support_request($1, 'Je me réponds', false, 'closed')", [request.request_id]))).rejects.toThrow(/not allowed/);
    await expect(asUser(alice, (tx) => tx.query("insert into public.support_messages (request_id, author, body) values ($1, 'staff', 'faux')", [request.request_id]))).rejects.toThrow(/permission denied/);
  });
});

describe("returns", () => {
  it("must wait until the order has shipped, and are only for the customer's own order", async () => {
    await as(db, server, (tx) => tx.query("select public.mark_order_paid($1, 'stripe', 'pi_ret', 'cs_ret', 6000, 'CAD', false)", [orderId]));
    const items = JSON.stringify([{ order_item_id: itemId, quantity: 1, is_opened: false }]);
    await expect(asUser(alice, (tx) => tx.query("select public.request_return($1, $2::jsonb, 'changed_mind', null)", [orderId, items]))).rejects.toThrow(/not shipped/);
    await db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [orderId]);
    await db.query("insert into public.shipments (order_id, carrier, tracking_number, status, shipped_at) values ($1, 'Poste', 'T1', 'shipped', now())", [orderId]);
    await expect(asUser(bob, (tx) => tx.query("select public.request_return($1, $2::jsonb, 'changed_mind', null)", [orderId, items]))).rejects.toThrow(/order not found/);
    await expect(
      asUser(alice, (tx) => tx.query("insert into public.return_requests (order_id, user_id, email, reason) values ($1, $2, 'alice@example.com', 'other')", [orderId, alice])),
    ).rejects.toThrow(/permission denied/);
  });

  it("check quantities, follow a controlled life cycle, and end refunded with the refund", async () => {
    const tooMany = JSON.stringify([{ order_item_id: itemId, quantity: 3 }]);
    await expect(asUser(alice, (tx) => tx.query("select public.request_return($1, $2::jsonb, 'damaged', 'Flacon cassé')", [orderId, tooMany]))).rejects.toThrow(/exceeds/);
    const returnId = await asUser(alice, async (tx) =>
      (await tx.query<{ r: string }>("select public.request_return($1, $2::jsonb, 'skin_reaction', 'Rougeurs') as r", [orderId, JSON.stringify([{ order_item_id: itemId, quantity: 1, is_opened: true }])])).rows[0]!.r,
    );
    expect(await outbox(`return_update:${returnId}:requested`)).toHaveLength(1);
    expect(await outbox(`admin_support_urgent:return:${returnId}`)).toHaveLength(1);

    const staff = (status: string, note: string | null = null) =>
      asUser(admin, (tx) => tx.query("update public.return_requests set status = $2, decision_note = $3 where id = $1", [returnId, status, note]));
    await expect(staff("received")).rejects.toThrow(/invalid return status transition/);
    await staff("approved", "Renvoyez le flacon à l'adresse indiquée.");
    const decided = await one(db.query<{ decided_at: string | null }>("select decided_at from public.return_requests where id = $1", [returnId]));
    expect(decided.decided_at).not.toBeNull();
    await staff("received");

    const refundId = await as(db, server, async (tx) =>
      (await tx.query<{ id: string }>("select (public.request_refund($1, 3000, 'Retour reçu', 'refund-return-1', $2)).id", [orderId, returnId])).rows[0]!.id,
    );
    await as(db, server, (tx) => tx.query("select public.apply_refund_result($1, 'succeeded', 're_ret')", [refundId]));
    const final = await one(db.query<{ status: string }>("select status from public.return_requests where id = $1", [returnId]));
    expect(final.status).toBe("refunded");
    // The second unit can still be returned; nothing more.
    await expect(asUser(alice, (tx) => tx.query("select public.request_return($1, $2::jsonb, 'other', null)", [orderId, JSON.stringify([{ order_item_id: itemId, quantity: 2 }])]))).rejects.toThrow(/exceeds/);
  });

  it("close after the return window, except when the staff records the return", async () => {
    await db.query("update public.shipments set shipped_at = now() - interval '40 days' where order_id = $1", [orderId]);
    const items = JSON.stringify([{ order_item_id: itemId, quantity: 1 }]);
    await expect(asUser(alice, (tx) => tx.query("select public.request_return($1, $2::jsonb, 'changed_mind', null)", [orderId, items]))).rejects.toThrow(/window is closed/);
    const recorded = await asUser(admin, async (tx) => (await tx.query<{ r: string }>("select public.record_return($1, $2::jsonb, 'damaged', 'Signalé par téléphone') as r", [orderId, items])).rows[0]!.r);
    expect(recorded).toBeTruthy();
  });
});
