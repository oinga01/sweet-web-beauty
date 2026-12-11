import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { REFERENCE_PRODUCT_TYPES } from "@/lib/catalog/product-types";
import { as, createTestDb, createUser, grantRole } from "./harness";

let db: PGlite;
let admin: string;
let alice: string;
let brandId: string;
const server = { role: "service_role" as const };
const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0] as T;
const typeId = async (key: string) => (await one(db.query<{ id: string }>("select id from public.product_types where key = $1", [key]))).id;
const asAdmin = <T>(fn: Parameters<typeof as<T>>[2], aal: "aal1" | "aal2" = "aal2") => as(db, { role: "authenticated", sub: admin, aal }, fn);
const asAlice = <T>(fn: Parameters<typeof as<T>>[2]) => as(db, { role: "authenticated", sub: alice, aal: "aal2" }, fn);

async function product(slug: string, extra: { typeKey?: string; categoryId?: string; published?: boolean } = {}) {
  const type = extra.typeKey ? await typeId(extra.typeKey) : null;
  return (
    await one(
      db.query<{ id: string; product_type_id: string }>(
        `insert into public.products (slug, brand_id, name_fr, name_en, product_type_id, primary_category_id, status, published_at)
         values ($1, $2, $1, $1, $3, $4, $5::public.publication_status, case when $5::public.publication_status = 'published' then now() end)
         returning id, product_type_id`,
        [slug, brandId, type, extra.categoryId ?? null, extra.published ? "published" : "draft"],
      ),
    )
  );
}

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "owner@example.com");
  alice = await createUser(db, "alice@example.com");
  await grantRole(db, admin, "admin");
  brandId = (await one(db.query<{ id: string }>("insert into public.brands (slug, name, authorization_status) values ('b', 'B', 'authorized') returning id"))).id;
});

describe("product types", () => {
  it("ships reference types, beauty first, keeping every cosmetic section", async () => {
    const types = (
      await db.query<{ key: string; has_skin_profile: boolean; has_ingredients: boolean; returns_opened_allowed: boolean; regulatory_profile: string }>(
        "select key, has_skin_profile, has_ingredients, returns_opened_allowed, regulatory_profile from public.product_types order by position",
      )
    ).rows;
    expect(types.map((t) => t.key)).toEqual(["skincare", "makeup", "mens_care", "haircare", "fragrance", "accessories", "other"]);
    expect(types[0]).toMatchObject({ has_skin_profile: true, has_ingredients: true, returns_opened_allowed: false, regulatory_profile: "cosmetic" });
    expect(types.find((t) => t.key === "accessories")).toMatchObject({ has_ingredients: false, returns_opened_allowed: true, regulatory_profile: "general" });
    const hair = await db.query<{ key: string; filterable: boolean }>(
      "select a.key, a.filterable from public.attribute_definitions a join public.product_types t on t.id = a.product_type_id where t.key = 'haircare' order by a.position",
    );
    expect(hair.rows).toEqual([{ key: "hair_type", filterable: true }, { key: "hair_concern", filterable: true }]);
  });

  it("matches the reference types used by the demo catalog", async () => {
    const rows = (
      await db.query<{
        key: string; name_fr: string; name_en: string; has_skin_profile: boolean; has_ingredients: boolean; has_usage: boolean;
        has_warnings: boolean; has_size: boolean; regulatory_profile: string; returns_opened_allowed: boolean;
        attributes: { key: string; kind: string; filterable: boolean; options: { value: string; label_fr: string; label_en: string }[] }[];
      }>(
        `select t.key, t.name_fr, t.name_en, t.has_skin_profile, t.has_ingredients, t.has_usage, t.has_warnings, t.has_size,
                t.regulatory_profile, t.returns_opened_allowed,
                coalesce((select jsonb_agg(jsonb_build_object('key', a.key, 'kind', a.kind, 'filterable', a.filterable, 'options', a.options) order by a.position)
                          from public.attribute_definitions a where a.product_type_id = t.id), '[]') as attributes
         from public.product_types t order by t.position`,
      )
    ).rows;
    expect(
      rows.map((r) => ({
        key: r.key,
        name: { fr: r.name_fr, en: r.name_en },
        sections: { skinProfile: r.has_skin_profile, ingredients: r.has_ingredients, usage: r.has_usage, warnings: r.has_warnings, size: r.has_size },
        regulatoryProfile: r.regulatory_profile,
        returnsOpenedAllowed: r.returns_opened_allowed,
        attributes: r.attributes.map((a) => ({
          key: a.key,
          kind: a.kind,
          filterable: a.filterable,
          options: a.options.map((o) => ({ value: o.value, label: { fr: o.label_fr, en: o.label_en } })),
        })),
      })),
    ).toEqual(
      REFERENCE_PRODUCT_TYPES.map((t) => ({
        key: t.key,
        name: t.name,
        sections: t.sections,
        regulatoryProfile: t.regulatoryProfile,
        returnsOpenedAllowed: t.returnsOpenedAllowed,
        attributes: t.attributes.map((a) => ({ key: a.key, kind: a.kind, filterable: a.filterable, options: a.options })),
      })),
    );
  });

  it("gives a new product its category's type, otherwise skincare", async () => {
    const accessories = await typeId("accessories");
    const category = await one(
      db.query<{ id: string }>("insert into public.categories (slug, name_fr, name_en, default_product_type_id) values ('accessoires', 'Accessoires', 'Accessories', $1) returning id", [accessories]),
    );
    expect((await product("pinceau", { categoryId: category.id })).product_type_id).toBe(accessories);
    expect((await product("serum")).product_type_id).toBe(await typeId("skincare"));
    expect((await product("parfum", { typeKey: "fragrance", categoryId: category.id })).product_type_id).toBe(await typeId("fragrance"));
  });

  it("lets visitors read types and published values only, and staff edit them only with MFA", async () => {
    const hairType = (await one(db.query<{ id: string }>("select a.id from public.attribute_definitions a where a.key = 'hair_type'"))).id;
    const visible = await product("shampooing", { typeKey: "haircare", published: true });
    const hidden = await product("shampooing-brouillon", { typeKey: "haircare" });
    for (const p of [visible, hidden]) {
      await db.query("insert into public.product_attribute_values (product_id, attribute_id, value_options) values ($1, $2, '{curly}')", [p.id, hairType]);
    }
    const anon = await as(db, { role: "anon" }, async (tx) => ({
      types: (await tx.query("select key from public.product_types")).rows.length,
      values: (await tx.query<{ product_id: string }>("select product_id from public.product_attribute_values")).rows,
    }));
    expect(anon.types).toBe(7);
    expect(anon.values).toEqual([{ product_id: visible.id }]);

    const insertType = "insert into public.product_types (key, name_fr, name_en) values ('home', 'Maison', 'Home')";
    await expect(as(db, { role: "anon" }, (tx) => tx.query(insertType))).rejects.toThrow(/permission denied/);
    await expect(asAlice((tx) => tx.query(insertType))).rejects.toThrow(/row-level security/);
    await expect(asAdmin((tx) => tx.query(insertType), "aal1")).rejects.toThrow(/row-level security/);
    await asAdmin(async (tx) => {
      await tx.query(insertType);
      await tx.query(
        "insert into public.attribute_definitions (product_type_id, key, label_fr, label_en, kind, filterable) select id, 'room', 'Pièce', 'Room', 'text', true from public.product_types where key = 'home'",
      );
    });
    expect((await one(db.query<{ n: number }>("select count(*)::int as n from public.attribute_definitions a join public.product_types t on t.id = a.product_type_id where t.key = 'home'"))).n).toBe(1);
    const deleted = await asAdmin((tx) => tx.query("delete from public.product_types where key = 'skincare' returning id"));
    expect(deleted.rows).toHaveLength(0);
    await expect(asAdmin((tx) => tx.query("update public.product_types set key = 'renamed' where key = 'home'"))).rejects.toThrow(/permission denied/);
    await expect(asAdmin((tx) => tx.query("update public.attribute_definitions set kind = 'number' where key = 'room'"))).rejects.toThrow(/permission denied/);
    await asAdmin((tx) => tx.query("update public.product_types set name_fr = 'Maison et déco' where key = 'home'"));
    const serum = await one(db.query<{ id: string }>("select id from public.products where slug = 'serum'"));
    await db.query("update public.products set product_type_id = (select id from public.product_types where key = 'home') where id = $1", [serum.id]);
    await expect(asAdmin((tx) => tx.query("delete from public.product_types where key = 'home'"))).rejects.toThrow(/foreign key/);
    await expect(
      asAdmin((tx) => tx.query("insert into public.attribute_definitions (product_type_id, key, label_fr, label_en, kind) select id, 'Bad Key', 'x', 'x', 'text' from public.product_types where key = 'home'")),
    ).rejects.toThrow(/check constraint/);
  });

  it("applies each type's return rules: window and opened hygiene items", async () => {
    const cream = await product("creme-retour");
    const brush = await product("pinceau-retour", { typeKey: "accessories" });
    const variants = await Promise.all(
      [cream, brush].map((p, i) =>
        one(db.query<{ id: string }>("insert into public.product_variants (product_id, sku, name_fr, name_en, availability) values ($1, $2, 'U', 'U', 'available') returning id", [p.id, `SKU-${i}`])),
      ),
    );
    const order = await as(db, server, async (tx) =>
      (
        await tx.query<{ order_id: string }>("select order_id from public.create_checkout_order($1::jsonb, $2::jsonb)", [
          JSON.stringify({
            checkout_reference: "attempt-product-types-0001:x",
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
          JSON.stringify(
            [cream, brush].map((p, i) => ({
              product_id: p.id,
              variant_id: variants[i]!.id,
              product_name: i ? "Pinceau" : "Crème",
              variant_name: "U",
              sku: `SKU-${i}`,
              unit_price_cents: 1000,
              quantity: 3,
              line_discount_cents: 0,
            })),
          ),
        ])
      ).rows[0]!,
    );
    await as(db, server, (tx) => tx.query("select public.mark_order_paid($1, 'stripe', 'pi_types', 'cs_types', 6000, 'CAD', false)", [order.order_id]));
    await db.query("update public.orders set fulfillment_status = 'shipped' where id = $1", [order.order_id]);
    await db.query("insert into public.shipments (order_id, carrier, tracking_number, status, shipped_at) values ($1, 'Poste', 'TY1', 'shipped', now())", [order.order_id]);
    const items = (await db.query<{ id: string; product_id: string }>("select id, product_id from public.order_items where order_id = $1", [order.order_id])).rows;
    const line = (productId: string, opened: boolean) => JSON.stringify([{ order_item_id: items.find((i) => i.product_id === productId)!.id, quantity: 1, is_opened: opened }]);
    const ask = (productId: string, opened: boolean, reason: string) =>
      asAlice((tx) => tx.query(`select public.request_return($1, $2::jsonb, '${reason}', null)`, [order.order_id, line(productId, opened)]));

    await expect(ask(cream.id, true, "changed_mind")).rejects.toThrow(/opened hygiene products/);
    await expect(ask(cream.id, true, "damaged")).resolves.toBeTruthy();
    await expect(ask(brush.id, true, "changed_mind")).resolves.toBeTruthy();

    await db.query("update public.product_types set return_window_days = 7 where key = 'skincare'");
    await db.query("update public.shipments set shipped_at = now() - interval '10 days' where order_id = $1", [order.order_id]);
    await expect(ask(cream.id, false, "changed_mind")).rejects.toThrow(/window is closed/);
    await expect(ask(brush.id, false, "changed_mind")).resolves.toBeTruthy();
    await db.query("update public.product_types set return_window_days = null where key = 'skincare'");
  });
});
