import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let staff: string;
let alice: string;
let bob: string;
let variantId: string;
let productId: string;
let categoryId: string;

const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const adminMfa = { role: "authenticated" as const, sub: "", aal: "aal2" as const };

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  staff = await createUser(db, "staff@example.com");
  alice = (
    await one(
      db.query<{ id: string }>(
        "insert into auth.users (email, raw_user_meta_data) values ('Alice@Example.com', '{\"full_name\":\"Alice Test\"}') returning id",
      ),
    )
  ).id;
  bob = await createUser(db, "bob@example.com");
  await grantRole(db, admin, "admin");
  await grantRole(db, staff, "staff");
  adminMfa.sub = admin;

  const brand = await one(db.query<{ id: string }>("insert into public.brands (slug, name, authorization_status) values ('b', 'B', 'authorized') returning id"));
  categoryId = (await one(db.query<{ id: string }>("insert into public.categories (slug, name_fr, name_en) values ('serums', 'Sérums', 'Serums') returning id"))).id;
  productId = (
    await one(
      db.query<{ id: string }>(
        "insert into public.products (slug, brand_id, name_fr, name_en, status, published_at) values ('p1', $1, 'P', 'P', 'published', now()) returning id",
        [brand.id],
      ),
    )
  ).id;
  variantId = (
    await one(
      db.query<{ id: string }>(
        "insert into public.product_variants (product_id, sku, name_fr, name_en, availability) values ($1, 'SKU-1', 'x', 'x', 'available') returning id",
        [productId],
      ),
    )
  ).id;
});

describe("customers", () => {
  it("copies the account email (lower case) and name onto the profile", async () => {
    const profile = await one(db.query<{ email: string; full_name: string }>("select email, full_name from public.profiles where id = $1", [alice]));
    expect(profile).toEqual({ email: "alice@example.com", full_name: "Alice Test" });
    await db.query("update auth.users set email = 'alice.new@example.com' where id = $1", [alice]);
    const updated = await one(db.query<{ email: string }>("select email from public.profiles where id = $1", [alice]));
    expect(updated.email).toBe("alice.new@example.com");
  });

  it("lets customers edit their name but never the copied email", async () => {
    await as(db, { role: "authenticated", sub: alice }, (tx) => tx.query("update public.profiles set full_name = 'Alice T.' where id = $1", [alice]));
    await expect(
      as(db, { role: "authenticated", sub: alice }, (tx) => tx.query("update public.profiles set email = 'x@example.com' where id = $1", [alice])),
    ).rejects.toThrow(/permission denied/);
  });

  it("shows every profile to an MFA admin, and only her own to a customer", async () => {
    const forAdmin = await as(db, adminMfa, async (tx) => (await tx.query("select id from public.profiles")).rows.length);
    const forBob = await as(db, { role: "authenticated", sub: bob }, async (tx) => (await tx.query<{ id: string }>("select id from public.profiles")).rows);
    expect(forAdmin).toBeGreaterThanOrEqual(4);
    expect(forBob).toEqual([{ id: bob }]);
  });
});

describe("suppliers and dropshipping links", () => {
  it("are invisible to visitors and customers, managed by an MFA admin", async () => {
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.supplier_products"))).rejects.toThrow(/permission denied/);
    const supplier = await as(db, adminMfa, async (tx) =>
      (
        await tx.query<{ id: string }>(
          "insert into public.suppliers (name, country, billing_currency, served_countries, status) values ('Atelier', 'CA', 'CAD', '{CA}', 'active') returning id",
        )
      ).rows[0]!,
    );
    await as(db, adminMfa, (tx) =>
      tx.query(
        "insert into public.supplier_products (supplier_id, variant_id, unit_cost_cents, cost_currency, is_preferred) values ($1, $2, 1200, 'CAD', true)",
        [supplier.id, variantId],
      ),
    );
    const seenByAlice = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, async (tx) =>
      (await tx.query("select id from public.suppliers")).rows.length,
    );
    expect(seenByAlice).toBe(0);
    const sourcing = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ ships_to_ca: boolean; ships_to_us: boolean }>("select ships_to_ca, ships_to_us from public.get_variant_sourcing($1)", [[variantId]])).rows[0],
    );
    expect(sourcing).toEqual({ ships_to_ca: true, ships_to_us: false });
  });

  it("allows only one preferred supplier per format", async () => {
    const other = await one(
      db.query<{ id: string }>("insert into public.suppliers (name, country, billing_currency, status) values ('Autre', 'US', 'USD', 'active') returning id"),
    );
    await expect(
      db.query(
        "insert into public.supplier_products (supplier_id, variant_id, unit_cost_cents, cost_currency, is_preferred) values ($1, $2, 900, 'USD', true)",
        [other.id, variantId],
      ),
    ).rejects.toThrow(/supplier_products_one_preferred_idx/);
  });

  it("refuses supplier management by staff (no suppliers.manage permission)", async () => {
    const result = await as(db, { role: "authenticated", sub: staff, aal: "aal2" }, (tx) => tx.query("update public.suppliers set notes = 'x'"));
    expect(result.affectedRows).toBe(0);
  });
});

describe("promotions", () => {
  beforeAll(async () => {
    await db.query(
      `insert into public.promotions (code, name, kind, percent_off_bps, starts_at, ends_at, is_active) values
        (null, 'Automatique', 'percentage', 500, now() - interval '1 day', now() + interval '1 day', true),
        ('BIENVENUE', 'Bienvenue', 'percentage', 1000, now() - interval '1 day', null, true),
        ('EXPIREE', 'Expirée', 'percentage', 1000, now() - interval '3 day', now() - interval '1 day', true),
        ('INACTIVE', 'Inactive', 'percentage', 1000, now() - interval '1 day', null, false)`,
    );
  });

  it("keeps the promotions table private", async () => {
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.promotions"))).rejects.toThrow(/permission denied/);
    const forCustomer = await as(db, { role: "authenticated", sub: alice, aal: "aal2" }, async (tx) => (await tx.query("select id from public.promotions")).rows.length);
    expect(forCustomer).toBe(0);
  });

  it("reveals a code only when it is typed, and never expired or inactive offers", async () => {
    const list = (code: string | null) =>
      as(db, { role: "anon" }, async (tx) =>
        (await tx.query<{ name: string }>("select name from public.get_storefront_promotions($1) order by name", [code])).rows.map((r) => r.name),
      );
    expect(await list(null)).toEqual(["Automatique"]);
    expect(await list(" bienvenue ")).toEqual(["Automatique", "Bienvenue"]);
    expect(await list("EXPIREE")).toEqual(["Automatique"]);
    expect(await list("INACTIVE")).toEqual(["Automatique"]);
  });
});

describe("newsletter", () => {
  it("records express consent and keeps the address pending until confirmed", async () => {
    const consent = "J'accepte de recevoir des courriels de Sweet Web Beauty.";
    // Only the server (rate limited) may register a request; visitors cannot call it directly.
    await expect(
      as(db, { role: "anon" }, (tx) => tx.query("select public.subscribe_newsletter('x@example.com', 'fr', $1)", [consent])),
    ).rejects.toThrow(/permission denied/);
    const status = await as(db, { role: "service_role" }, async (tx) =>
      (await tx.query<{ r: string }>("select public.subscribe_newsletter('New@Example.com', 'fr', $1) as r", [consent])).rows[0]!.r,
    );
    expect(status).toBe("pending");
    const row = await one(db.query<{ status: string }>("select status from public.newsletter_subscribers where email = 'new@example.com'"));
    expect(row.status).toBe("pending");
    const proof = await one(db.query<{ consent_text: string; source: string }>("select consent_text, source from public.marketing_consents where email = 'new@example.com'"));
    expect(proof).toEqual({ consent_text: consent, source: "newsletter_form" });
  });

  it("rejects invalid emails and missing consent wording", async () => {
    await expect(
      as(db, { role: "service_role" }, (tx) => tx.query("select public.subscribe_newsletter('pas-un-courriel', 'fr', 'J''accepte de recevoir des courriels.')")),
    ).rejects.toThrow(/invalid email/);
    await expect(as(db, { role: "service_role" }, (tx) => tx.query("select public.subscribe_newsletter('a@example.com', 'fr', '')"))).rejects.toThrow(/consent/);
  });

  it("hides the subscriber list from visitors; marketing admins can unsubscribe", async () => {
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.newsletter_subscribers"))).rejects.toThrow(/permission denied/);
    const updated = await as(db, adminMfa, (tx) =>
      tx.query("update public.newsletter_subscribers set status = 'unsubscribed', unsubscribed_at = now() where email = 'new@example.com'"),
    );
    expect(updated.affectedRows).toBe(1);
    await expect(
      as(db, adminMfa, (tx) =>
        tx.query("insert into public.marketing_consents (email, granted, consent_text, source, locale) values ('x@example.com', true, 'x', 'newsletter_form', 'fr')"),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("catalog structure and settings", () => {
  it("lets an MFA admin manage categories, never a customer", async () => {
    await as(db, adminMfa, (tx) => tx.query("insert into public.categories (slug, name_fr, name_en, parent_id) values ('cremes', 'Crèmes', 'Creams', $1)", [categoryId]));
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) => tx.query("insert into public.categories (slug, name_fr, name_en) values ('x', 'x', 'x')")),
    ).rejects.toThrow(/row-level security/);
  });

  it("lets settings managers change store settings, taxes and shipping; staff cannot", async () => {
    const byAdmin = await as(db, adminMfa, (tx) => tx.query("update public.store_settings set support_email = 'aide@example.com' where id = 1"));
    const byStaff = await as(db, { role: "authenticated", sub: staff, aal: "aal2" }, (tx) => tx.query("update public.store_settings set support_email = 'x@example.com' where id = 1"));
    expect([byAdmin.affectedRows, byStaff.affectedRows]).toEqual([1, 0]);
    const tax = await as(db, adminMfa, (tx) => tx.query("update public.tax_settings set is_collected = true where region_code = 'ON'"));
    expect(tax.affectedRows).toBe(1);
    const zone = await as(db, adminMfa, async (tx) =>
      (await tx.query<{ id: string }>("insert into public.shipping_zones (name, country) values ('Canada', 'CA') returning id")).rows[0]!,
    );
    expect(zone.id).toBeTruthy();
  });

  it("keeps the owner's notification email private while the rest of the settings stay public", async () => {
    await as(db, adminMfa, (tx) => tx.query("update public.store_settings set admin_notification_email = 'alertes@example.com' where id = 1"));
    const publicRow = await as(db, { role: "anon" }, (tx) => tx.query<{ store_name: string }>("select store_name, announcement_fr, sales_enabled from public.store_settings"));
    expect(publicRow.rows[0]!.store_name).toBe("Sweet Web Beauty");
    for (const claims of [{ role: "anon" as const }, { role: "authenticated" as const, sub: alice, aal: "aal2" as const }]) {
      await expect(as(db, claims, (tx) => tx.query("select admin_notification_email from public.store_settings"))).rejects.toThrow(/permission denied/);
      await expect(as(db, claims, (tx) => tx.query("select * from public.store_settings"))).rejects.toThrow(/permission denied/);
    }
    const viaFunction = async (claims: Parameters<typeof as>[1]) =>
      (await as(db, claims, (tx) => tx.query<{ email: string | null }>("select public.get_admin_notification_email() as email"))).rows[0]!.email;
    expect(await viaFunction(adminMfa)).toBe("alertes@example.com");
    expect(await viaFunction({ role: "authenticated", sub: admin, aal: "aal1" })).toBeNull();
    expect(await viaFunction({ role: "authenticated", sub: alice, aal: "aal2" })).toBeNull();
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select public.get_admin_notification_email()"))).rejects.toThrow(/permission denied/);
  });

  it("restricts the logo bucket to settings managers", async () => {
    await as(db, adminMfa, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('brand-assets', 'logo.png')"));
    await expect(
      as(db, { role: "authenticated", sub: alice, aal: "aal2" }, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('brand-assets', 'evil.png')")),
    ).rejects.toThrow(/row-level security/);
  });
});
