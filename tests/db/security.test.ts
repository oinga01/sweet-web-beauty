import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "./harness";

// Security regression gate. A new table or function exposed to visitors or
// signed-in users makes this test fail until it is reviewed and listed here.

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

/** Tables visitors may read (public catalog, settings, shipping and taxes). */
const ANON_READABLE = new Set([
  "attribute_definitions",
  "brands",
  "bundle_items",
  "categories",
  "product_attribute_values",
  "product_categories",
  "product_images",
  "product_ingredients",
  "product_market_approvals",
  "product_prices",
  "product_relations",
  "product_types",
  "product_variants",
  "products",
  "reviews",
  "shipping_rates",
  "shipping_zones",
  "store_settings",
  "tax_settings",
]);

/** Functions visitors may call: read-only storefront helpers and permission checks. */
const ANON_FUNCTIONS = new Set([
  "public.get_popular_product_ids",
  "public.get_storefront_promotions",
  "public.get_variant_sourcing",
  "private.has_permission",
  "private.is_admin",
  "private.is_service_role",
]);

/** Functions signed-in users may call; each checks ownership or a permission (and MFA) itself. */
const AUTHENTICATED_FUNCTIONS = new Set([
  ...ANON_FUNCTIONS,
  "public.add_support_message",
  "public.anonymize_customer",
  "public.cancel_order",
  "public.correct_customer_profile",
  "public.export_customer_data",
  "public.generate_purchase_orders",
  "public.get_admin_notification_email",
  "public.record_return",
  "public.reply_support_request",
  "public.request_refund",
  "public.request_return",
  "public.requeue_email",
  "public.update_privacy_request",
  "public.withdraw_marketing_consent",
]);

describe("security gate", () => {
  it("has Row Level Security enabled on every table", async () => {
    const result = await db.query<{ relname: string }>(
      "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity",
    );
    expect(result.rows.map((r) => r.relname)).toEqual([]);
  });

  it("lets visitors read only the public catalog and settings, and write nothing", async () => {
    const grants = await db.query<{ table_name: string; privilege_type: string }>(
      "select distinct table_name, privilege_type from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'",
    );
    const columnGrants = await db.query<{ table_name: string; privilege_type: string }>(
      "select distinct table_name, privilege_type from information_schema.column_privileges where grantee = 'anon' and table_schema = 'public'",
    );
    const all = [...grants.rows, ...columnGrants.rows];
    expect(all.filter((g) => g.privilege_type !== "SELECT")).toEqual([]);
    expect([...new Set(all.map((g) => g.table_name))].filter((t) => !ANON_READABLE.has(t))).toEqual([]);
  });

  it("exposes only reviewed functions to visitors and signed-in users", async () => {
    const callable = async (role: string) =>
      (
        await db.query<{ fn: string }>(
          `select n.nspname || '.' || p.proname as fn
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prokind = 'f' and has_function_privilege($1, p.oid, 'execute')
             and p.prorettype <> 'trigger'::regtype`,
          [role],
        )
      ).rows.map((r) => r.fn);
    expect([...new Set(await callable("anon"))].filter((fn) => !ANON_FUNCTIONS.has(fn)).sort()).toEqual([]);
    expect([...new Set(await callable("authenticated"))].filter((fn) => !AUTHENTICATED_FUNCTIONS.has(fn)).sort()).toEqual([]);
  });

  it("requires a multi-factor session for every staff permission", async () => {
    const admin = (await db.query<{ id: string }>("insert into auth.users (email) values ('gate@example.com') returning id")).rows[0]!.id;
    await db.query("insert into public.user_roles (user_id, role_id) select $1, id from public.roles where key = 'admin'", [admin]);
    const check = async (aal: string) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "authenticated", sub: admin, aal })]);
        await tx.exec("set local role authenticated");
        return (await tx.query<{ ok: boolean }>("select bool_or(private.has_permission(key)) as ok from public.permissions")).rows[0]!.ok;
      });
    expect(await check("aal1")).toBe(false);
    expect(await check("aal2")).toBe(true);
  });
});
