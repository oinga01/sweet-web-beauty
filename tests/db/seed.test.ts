import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { DEMO_CATALOG } from "@/lib/catalog/demo-data";
import { as, createTestDb } from "./harness";

const seedPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../supabase/seed.sql");
let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(readFileSync(seedPath, "utf8"));
});

describe("demo seed", () => {
  it("loads the whole demo catalog and every row satisfies the constraints", async () => {
    const products = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ slug: string }>("select slug from public.products")).rows,
    );
    expect(products).toHaveLength(DEMO_CATALOG.products.length);
    const variants = await db.query("select id from public.product_variants");
    expect(variants.rows).toHaveLength(DEMO_CATALOG.products.flatMap((p) => p.variants).length);
  });

  it("marks every seeded product as demo, with no market approval", async () => {
    const { rows } = await db.query<{ demo: number; approvals: number }>(
      "select count(*) filter (where is_demo)::int as demo, (select count(*)::int from public.product_market_approvals) as approvals from public.products",
    );
    expect(rows[0]).toEqual({ demo: DEMO_CATALOG.products.length, approvals: 0 });
  });

  it("is in sync with the demo catalog (regenerate with npm run db:seed:generate)", () => {
    const seed = readFileSync(seedPath, "utf8");
    for (const product of DEMO_CATALOG.products) expect(seed).toContain(`'${product.slug}'`);
  });
});
