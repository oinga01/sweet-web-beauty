import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let staff: string;
let alice: string;
let orderId: string;
const server = { role: "service_role" as const };
const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const asUser = <T>(sub: string, aal: "aal1" | "aal2", fn: Parameters<typeof as<T>>[2]) => as(db, { role: "authenticated", sub, aal }, fn);
const outbox = async (prefix: string) => (await db.query<{ to_email: string; status: string }>("select to_email, status from public.email_outbox where dedupe_key like $1", [`${prefix}%`])).rows;

async function newRequest(kind: string, verified: boolean, user: string | null = alice) {
  return as(db, server, async (tx) =>
    (await tx.query<{ request_id: string; reference: string; status: string }>("select * from public.create_privacy_request($1, 'Alice@Example.com', $2, 'Merci', 'fr', $3)", [user, kind, verified])).rows[0]!,
  );
}

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  staff = await createUser(db, "staff@example.com");
  alice = await createUser(db, "alice@example.com");
  await grantRole(db, admin, "admin");
  await grantRole(db, staff, "staff");
  await db.query("update public.store_settings set admin_notification_email = 'alertes@example.com' where id = 1");
  await db.query("update public.profiles set full_name = 'Alice Test', phone = '613-555-0100' where id = $1", [alice]);
  await db.query("insert into public.addresses (user_id, full_name, line1, city, region_code, postal_code, country) values ($1, 'Alice', '1 rue', 'Ottawa', 'ON', 'K1A 0B1', 'CA')", [alice]).catch(() => undefined);
  orderId = (
    await one(
      db.query<{ id: string }>(
        "insert into public.orders (user_id, email, locale, market, currency, subtotal_cents, total_cents, shipping_address) values ($1, 'alice@example.com', 'fr', 'CA', 'CAD', 1000, 1000, $2) returning id",
        [alice, JSON.stringify({ fullName: "Alice Test", line1: "1 rue Secrète", city: "Ottawa", region: "ON", postalCode: "K1A 0B1", country: "CA" })],
      ),
    )
  ).id;
  await db.query("update public.orders set payment_status = 'paid' where id = $1", [orderId]);
  await as(db, server, (tx) => tx.query("select public.subscribe_newsletter('alice@example.com', 'fr', 'J''accepte de recevoir des courriels de test.')"));
  const support = await as(db, server, async (tx) =>
    (await tx.query<{ request_id: string }>("select * from public.create_support_request($1, 'Alice', 'alice@example.com', 'Livraison', 'Bonjour, où est ma commande ?', 'delivery', null, 'fr')", [alice])).rows[0]!,
  );
  await asUser(admin, "aal2", (tx) => tx.query("select public.reply_support_request($1, 'Note interne confidentielle', true, 'open')", [support.request_id]));
});

describe("personal information requests", () => {
  it("wait for identity verification by email when not signed in", async () => {
    const request = await newRequest("access", false, null);
    expect(request).toMatchObject({ status: "verifying" });
    expect(request.reference).toMatch(/^PRIV-\d{7}$/);
    expect(await outbox(`privacy_update:${request.request_id}:verifying`)).toEqual([{ to_email: "alice@example.com", status: "pending" }]);
    expect(await as(db, server, async (tx) => (await tx.query<{ r: string }>("select public.verify_privacy_request($1) as r", [request.request_id])).rows[0]!.r)).toBe("verified");
    expect(await outbox(`admin_privacy_request:${request.request_id}`)).toHaveLength(1);
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.create_privacy_request(null, 'x@example.com', 'access', null, 'fr', true)"))).rejects.toThrow(/permission denied/);
  });

  it("are handled only by the owner with MFA, never by staff", async () => {
    const request = await newRequest("access", true);
    await expect(asUser(staff, "aal2", (tx) => tx.query("select public.update_privacy_request($1, 'in_progress', null)", [request.request_id]))).rejects.toThrow(/not allowed/);
    await expect(asUser(admin, "aal1", (tx) => tx.query("select public.update_privacy_request($1, 'in_progress', null)", [request.request_id]))).rejects.toThrow(/not allowed/);
    const ok = await asUser(admin, "aal2", async (tx) => (await tx.query<{ r: string }>("select public.update_privacy_request($1, 'in_progress', 'Traitement en cours') as r", [request.request_id])).rows[0]!.r);
    expect(ok).toBe("ok");
    const forStaff = await asUser(staff, "aal2", async (tx) => (await tx.query("select id from public.privacy_requests")).rows.length);
    expect(forStaff).toBe(0);
  });

  it("export everything about the person, without internal notes, and audit the export", async () => {
    const request = await newRequest("portability", true);
    const data = await asUser(admin, "aal2", async (tx) => (await tx.query<{ d: Record<string, unknown> }>("select public.export_customer_data($1) as d", [request.request_id])).rows[0]!.d);
    expect((data.orders as unknown[]).length).toBe(1);
    expect(JSON.stringify(data.support)).toContain("où est ma commande");
    expect(JSON.stringify(data.support)).not.toContain("Note interne");
    expect((data.marketing_consents as unknown[]).length).toBeGreaterThan(0);
    expect(data.profile).toMatchObject({ full_name: "Alice Test" });
    const audit = await db.query("select id from public.audit_logs where action = 'EXPORT' and entity_id = $1", [request.reference]);
    expect(audit.rows).toHaveLength(1);
    await expect(db.query("update public.privacy_request_log set note = 'x'")).rejects.toThrow();
  });

  it("anonymise only once no order is in progress, keeping what the law requires", async () => {
    const request = await newRequest("deletion", true);
    const anonymize = (confirm: string) =>
      asUser(admin, "aal2", async (tx) => (await tx.query<{ r: { status: string; user_id?: string } }>("select public.anonymize_customer($1, $2) as r", [request.request_id, confirm])).rows[0]!.r);
    expect((await anonymize("autre@example.com")).status).toBe("confirmation_mismatch");
    expect((await anonymize("alice@example.com")).status).toBe("blocked_active_orders");
    await db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [orderId]);
    await db.query("update public.orders set fulfillment_status = 'delivered' where id = $1", [orderId]);
    const result = await anonymize("alice@example.com");
    expect(result).toMatchObject({ status: "anonymized", user_id: alice });

    const order = await one(db.query<{ email: string; shipping_address: Record<string, unknown>; total_cents: number }>("select email, shipping_address, total_cents from public.orders where id = $1", [orderId]));
    expect(order.email).toMatch(/^anonymise-[0-9a-f]{12}@example\.invalid$/);
    expect(order.shipping_address).toEqual({ region: "ON", country: "CA", anonymized: true });
    expect(order.total_cents).toBe(1000);
    expect((await db.query("select id from public.newsletter_subscribers where email = 'alice@example.com'")).rows).toHaveLength(0);
    expect((await db.query("select id from public.marketing_consents where email = 'alice@example.com'")).rows.length).toBeGreaterThan(0);
    expect(await one(db.query<{ full_name: string | null }>("select full_name from public.profiles where id = $1", [alice]))).toEqual({ full_name: null });
    const support = await one(db.query<{ name: string; message: string }>("select name, message from public.support_requests where user_id is null and name = 'Anonymisée' limit 1"));
    expect(support.message).toBe("[supprimé]");
    // The confirmation still reaches the person, everything else lost the address.
    expect(await outbox(`privacy_update:${request.request_id}:completed`)).toEqual([{ to_email: "alice@example.com", status: "pending" }]);
    const leftovers = await db.query("select id from public.email_outbox where to_email = 'alice@example.com' and status <> 'pending'");
    expect(leftovers.rows).toHaveLength(0);
  });
});
