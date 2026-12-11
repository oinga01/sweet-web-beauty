import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb } from "./harness";

const here = path.dirname(fileURLToPath(import.meta.url));
const seed = readFileSync(path.resolve(here, "../../supabase/seed.sql"), "utf8");
const testProduct = readFileSync(path.resolve(here, "../../supabase/dev/test-product.sql"), "utf8");
const archiveTestProduct = readFileSync(path.resolve(here, "../../supabase/dev/archive-test-product.sql"), "utf8");
const PRODUCT = "5eb0a7e5-0000-4000-8000-000000000103";
const VARIANT = "5eb0a7e5-0000-4000-8000-000000000104";
let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(seed);
  await db.exec(testProduct);
  await db.exec(testProduct); // run twice on purpose: no duplicates
});

describe("development test product (supabase/dev/test-product.sql)", () => {
  it("creates one fictitious product, once, with CAD and USD prices and a fictitious supplier", async () => {
    const { rows } = await db.query<Record<string, number>>(`
      select (select count(*)::int from public.products where slug = 'test-paiement-stripe') as products,
             (select count(*)::int from public.product_variants where sku = 'TEST-SWB-0001') as variants,
             (select count(*)::int from public.product_prices where variant_id = '${VARIANT}') as prices,
             (select count(*)::int from public.product_market_approvals where product_id = '${PRODUCT}' and status = 'approved') as approvals,
             (select count(*)::int from public.supplier_products where variant_id = '${VARIANT}' and is_preferred) as preferred,
             (select count(*)::int from public.suppliers where email like '%@example.com' and name like 'TEST%') as suppliers`);
    expect(rows[0]).toEqual({ products: 1, variants: 1, prices: 2, approvals: 2, preferred: 1, suppliers: 1 });
  });

  it("is purchasable for a visitor in both markets, unlike the demo products", async () => {
    const product = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ is_demo: boolean; status: string; name_fr: string }>(
        `select is_demo, status, name_fr from public.products where id = '${PRODUCT}'`,
      )).rows[0],
    );
    expect(product).toMatchObject({ is_demo: false, status: "published" });
    expect(product?.name_fr).toMatch(/^TEST — /);

    const sourcing = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ ships_to_ca: boolean; ships_to_us: boolean }>(
        `select ships_to_ca, ships_to_us from public.get_variant_sourcing(array['${VARIANT}']::uuid[])`,
      )).rows[0],
    );
    expect(sourcing).toEqual({ ships_to_ca: true, ships_to_us: true });

    const { rows: demo } = await db.query<{ approved: number }>(
      "select count(*)::int as approved from public.product_market_approvals a join public.products p on p.id = a.product_id where p.is_demo and a.status = 'approved'",
    );
    expect(demo[0]?.approved).toBe(0);
  });

  it("can be hidden before a public preview without deleting anything, and brought back", async () => {
    const visible = () =>
      as(db, { role: "anon" }, async (tx) => ({
        products: (await tx.query<{ n: number }>(`select count(*)::int as n from public.products where id = '${PRODUCT}'`)).rows[0]?.n,
        brands: (await tx.query<{ n: number }>("select count(*)::int as n from public.brands where slug = 'test-marque-fictive'")).rows[0]?.n,
      }));
    const total = async () =>
      (await db.query<{ n: number }>(
        `select (select count(*) from public.products where id = '${PRODUCT}')
              + (select count(*) from public.brands where slug = 'test-marque-fictive')
              + (select count(*) from public.suppliers where name like 'TEST%')
              + (select count(*) from public.product_variants where id = '${VARIANT}')
              + (select count(*) from public.product_prices where variant_id = '${VARIANT}') as n`,
      )).rows[0]?.n;
    const before = await total();

    await db.exec(archiveTestProduct);
    await db.exec(archiveTestProduct); // twice on purpose: idempotent
    expect(await visible()).toEqual({ products: 0, brands: 0 });
    expect(Number(await total())).toBe(Number(before)); // nothing deleted
    const { rows } = await db.query<{ status: string }>("select status from public.suppliers where name like 'TEST%'");
    expect(rows.map((r) => r.status)).toEqual(["inactive"]);

    await db.exec(testProduct); // undo
    expect(await visible()).toEqual({ products: 1, brands: 1 });
  });

  it("refuses to run once the store is open to sales", async () => {
    await db.exec("update public.store_settings set sales_enabled = true");
    await expect(db.exec(testProduct)).rejects.toThrow(/open to sales/);
    await db.exec("update public.store_settings set sales_enabled = false");
  });
});
