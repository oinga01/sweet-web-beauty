import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb } from "./harness";

// Active SQL injection attempts — on the embedded database only (isolated, never swb-dev).
const here = path.dirname(fileURLToPath(import.meta.url));
const seed = readFileSync(path.resolve(here, "../../supabase/seed.sql"), "utf8");
let db: PGlite;

const PAYLOADS = [
  "' or '1'='1",
  "'; drop table public.orders; --",
  "\") or 1=1 --",
  "%' union select email from auth.users --",
  "x'||(select current_user)||'",
  "1; update public.store_settings set sales_enabled = true; --",
];

async function snapshot() {
  const { rows } = await db.query<{ orders: number; open: boolean; users: number }>(
    `select (select count(*)::int from public.orders) as orders,
            (select sales_enabled from public.store_settings where id = 1) as open,
            (select count(*)::int from auth.users) as users`,
  );
  return rows[0];
}

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(seed);
});

describe("SQL injection through the functions a visitor can call", () => {
  it("promotion codes are plain text: a payload finds nothing more than no code at all", async () => {
    const before = await snapshot();
    const baseline = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ id: string }>("select id from public.get_storefront_promotions(null)")).rows.map((r) => r.id).sort(),
    );
    for (const payload of PAYLOADS) {
      const rows = await as(db, { role: "anon" }, async (tx) =>
        (await tx.query<{ id: string }>("select id from public.get_storefront_promotions($1)", [payload])).rows.map((r) => r.id).sort(),
      );
      expect(rows, payload).toEqual(baseline);
    }
    expect(await snapshot()).toEqual(before);
  });

  it("product lookups only accept real identifiers", async () => {
    for (const payload of PAYLOADS) {
      await expect(
        as(db, { role: "anon" }, (tx) => tx.query("select * from public.get_variant_sourcing(array[$1]::uuid[])", [payload])),
        payload,
      ).rejects.toThrow(/invalid input syntax for type uuid/);
    }
  });

  it("the newsletter function stays closed to visitors, and refuses payloads even for the server", async () => {
    const before = await snapshot();
    await expect(
      as(db, { role: "anon" }, (tx) => tx.query("select public.subscribe_newsletter($1, 'fr', 'consentement')", ["a@b.ca"])),
    ).rejects.toThrow(/permission denied/);
    for (const payload of PAYLOADS) {
      await expect(
        as(db, { role: "service_role" }, (tx) => tx.query("select public.subscribe_newsletter($1, 'fr', 'consentement')", [`${payload}@exemple.ca`])),
        payload,
      ).rejects.toThrow();
    }
    expect(await snapshot()).toEqual(before);
  });
});
