import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let alice: string;
const server = { role: "service_role" as const };
const consent = "J'accepte de recevoir des courriels de Sweet Web Beauty.";
const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const call = <T>(sql: string, params: unknown[] = []) => as(db, server, async (tx) => (await tx.query<{ r: T }>(sql, params)).rows[0]!.r);

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  alice = await createUser(db, "alice@example.com");
  await grantRole(db, admin, "admin");
});

describe("newsletter double opt-in", () => {
  it("queues one confirmation email per day, then confirms and unsubscribes with proofs", async () => {
    expect(await call("select public.subscribe_newsletter('Lea@Example.com', 'fr', $1) as r", [consent])).toBe("pending");
    expect(await call("select public.subscribe_newsletter('lea@example.com', 'fr', $1) as r", [consent])).toBe("pending");
    const queued = (await db.query<{ template: string; to_email: string }>("select template, to_email from public.email_outbox where template = 'newsletter_confirmation'")).rows;
    expect(queued).toEqual([{ template: "newsletter_confirmation", to_email: "lea@example.com" }]);

    const id = (await one(db.query<{ id: string }>("select id from public.newsletter_subscribers where email = 'lea@example.com'"))).id;
    expect(await call("select public.confirm_newsletter($1) as r", [id])).toBe("confirmed");
    expect(await call("select public.confirm_newsletter($1) as r", [id])).toBe("already_confirmed");
    expect(await call("select public.subscribe_newsletter('lea@example.com', 'fr', $1) as r", [consent])).toBe("already_subscribed");

    expect(await call("select public.unsubscribe_newsletter($1) as r", [id])).toBe("unsubscribed");
    expect(await call("select public.confirm_newsletter($1) as r", [id])).toBe("unsubscribed");
    const proofs = (await db.query<{ granted: boolean; source: string }>("select granted, source from public.marketing_consents where email = 'lea@example.com' order by id")).rows;
    expect(proofs.map((p) => `${p.granted}:${p.source}`)).toEqual([
      "true:newsletter_form",
      "true:newsletter_form",
      "true:newsletter_form",
      "false:unsubscribe_link",
    ]);
  });

  it("cannot be confirmed or cancelled by a visitor calling the database directly", async () => {
    for (const fn of ["confirm_newsletter", "unsubscribe_newsletter"]) {
      await expect(
        as(db, { role: "anon" }, (tx) => tx.query(`select public.${fn}('00000000-0000-4000-8000-000000000000')`)),
      ).rejects.toThrow(/permission denied/);
    }
  });
});

describe("email queue", () => {
  async function enqueue(key: string, minutesAgo = 0) {
    await db.query(
      "insert into public.email_outbox (dedupe_key, template, to_email, locale, created_at, send_after) values ($1, 'order_confirmation', 'alice@example.com', 'fr', now() - make_interval(mins => $2::integer), now() - make_interval(mins => $2::integer))",
      [key, minutesAgo],
    );
  }

  it("claims small batches atomically, retries with backoff, then gives up", async () => {
    await enqueue("q1");
    await enqueue("q2");
    await enqueue("q3");
    const claimed = await as(db, server, async (tx) => (await tx.query<{ dedupe_key: string; attempts: number }>("select dedupe_key, attempts from public.claim_email_batch(2)")).rows);
    expect(claimed.map((r) => r.dedupe_key).sort()).toEqual(["q1", "q2"]);
    expect(claimed.every((r) => r.attempts === 1)).toBe(true);
    // Claimed rows are not handed out twice.
    const next = await as(db, server, async (tx) => (await tx.query<{ dedupe_key: string }>("select dedupe_key from public.claim_email_batch(10)")).rows);
    expect(next.map((r) => r.dedupe_key)).toEqual(["q3"]);

    const id = (key: string) => one(db.query<{ id: string }>("select id from public.email_outbox where dedupe_key = $1", [key])).then((r) => r.id);
    // Unknown ids are ignored.
    await as(db, server, (tx) => tx.query("select public.complete_email($1, 'sent')", ["00000000-0000-4000-8000-000000000000"]));
    const q1 = await id("q1");
    await as(db, server, (tx) => tx.query("select public.complete_email($1, 'sent')", [q1]));
    const q2 = await id("q2");
    await as(db, server, (tx) => tx.query("select public.complete_email($1, 'retry', 'timeout')", [q2]));
    const row = await one(db.query<{ status: string; later: boolean }>("select status, send_after > now() as later from public.email_outbox where id = $1", [q2]));
    expect(row).toEqual({ status: "pending", later: true });

    await db.query("update public.email_outbox set attempts = 5, status = 'sending' where id = $1", [q2]);
    await as(db, server, (tx) => tx.query("select public.complete_email($1, 'retry', 'still failing')", [q2]));
    const statuses = (await db.query<{ dedupe_key: string; status: string }>("select dedupe_key, status from public.email_outbox where dedupe_key in ('q1','q2') order by dedupe_key")).rows;
    expect(statuses).toEqual([
      { dedupe_key: "q1", status: "sent" },
      { dedupe_key: "q2", status: "failed" },
    ]);
  });

  it("never sends stale messages late, and recovers rows stuck in sending", async () => {
    await enqueue("stale", 60 * 24 * 4);
    await enqueue("stuck", 30);
    await db.query("update public.email_outbox set status = 'sending' where dedupe_key = 'stuck'");
    const claimed = await as(db, server, async (tx) => (await tx.query<{ dedupe_key: string }>("select dedupe_key from public.claim_email_batch(10)")).rows);
    expect(claimed.map((r) => r.dedupe_key)).toEqual(["stuck"]);
    const stale = await one(db.query<{ status: string }>("select status from public.email_outbox where dedupe_key = 'stale'"));
    expect(stale.status).toBe("cancelled");
  });

  it("lets only settings managers read the queue and re-queue a failed message", async () => {
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.email_outbox"))).rejects.toThrow(/permission denied/);
    const forAlice = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, async (tx) => (await tx.query("select id from public.email_outbox")).rows.length);
    expect(forAlice).toBe(0);
    const failed = (await one(db.query<{ id: string }>("select id from public.email_outbox where status = 'failed' limit 1"))).id;
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) => tx.query("select public.requeue_email($1)", [failed])),
    ).rejects.toThrow(/not allowed/);
    const byAdmin = await as(db, { role: "authenticated", sub: admin, aal: "aal2" }, async (tx) => (await tx.query<{ r: string }>("select public.requeue_email($1) as r", [failed])).rows[0]!.r);
    expect(byAdmin).toBe("requeued");
  });
});

describe("editable templates", () => {
  it("are managed by MFA admins only", async () => {
    await as(db, { role: "authenticated", sub: admin, aal: "aal2" }, (tx) =>
      tx.query("insert into public.email_template_overrides (template, locale, subject) values ('order_confirmation', 'fr', 'Merci {orderNumber}')"),
    );
    await expect(
      as(db, { role: "authenticated", sub: admin, aal: "aal1" }, (tx) =>
        tx.query("insert into public.email_template_overrides (template, locale, subject) values ('order_shipped', 'fr', 'x')"),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.email_template_overrides"))).rejects.toThrow(/permission denied/);
  });
});

describe("shipping notification", () => {
  it("emails the customer once per tracking number, never for a leg to the merchant", async () => {
    const order = await one(
      db.query<{ id: string }>(
        "insert into public.orders (email, locale, market, currency, subtotal_cents, total_cents, shipping_address) values ('alice@example.com', 'en', 'CA', 'CAD', 1000, 1000, '{}') returning id",
      ),
    );
    await db.query("update public.orders set payment_status = 'paid' where id = $1", [order.id]);
    const shipment = await one(
      db.query<{ id: string }>("insert into public.shipments (order_id, carrier, tracking_number) values ($1, 'Postes Canada', 'TRACK1') returning id", [order.id]),
    );
    await db.query("update public.shipments set carrier = 'Postes Canada (modifié)' where id = $1", [shipment.id]);
    await db.query("insert into public.shipments (order_id, leg, tracking_number) values ($1, 'supplier_to_merchant', 'INBOUND')", [order.id]);
    const emails = (await db.query<{ template: string; locale: string }>("select template, locale from public.email_outbox where template = 'order_shipped'")).rows;
    expect(emails).toEqual([{ template: "order_shipped", locale: "en" }]);
  });
});
