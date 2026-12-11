import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, "../../supabase/migrations");

/** Creates an in-memory PostgreSQL with the Supabase shim and every migration applied. */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(path.join(here, "supabase-shim.sql"), "utf8"));
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(path.join(migrationsDir, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
  return db;
}

export type Actor =
  | { role: "anon" }
  | { role: "authenticated"; sub: string; aal?: "aal1" | "aal2" }
  | { role: "service_role" };

/**
 * Runs `fn` inside a transaction as the given API role, with Supabase-like JWT
 * claims. The transaction commits on success and rolls back on error.
 */
export function as<T>(db: PGlite, actor: Actor, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims =
      actor.role === "authenticated"
        ? { role: "authenticated", sub: actor.sub, aal: actor.aal ?? "aal1" }
        : { role: actor.role };
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec(`set local role ${actor.role}`);
    return fn(tx);
  });
}

export async function createUser(db: PGlite, email: string): Promise<string> {
  const result = await db.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
  return result.rows[0]!.id;
}

export async function grantRole(db: PGlite, userId: string, role: "admin" | "staff"): Promise<void> {
  await db.query(
    "insert into public.user_roles (user_id, role_id) select $1, id from public.roles where key = $2",
    [userId, role],
  );
}
