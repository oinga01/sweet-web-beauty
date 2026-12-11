import { existsSync, readFileSync } from "node:fs";
import { expect, test as base } from "@playwright/test";

// Sign-in and the admin area need a Supabase project. Without one (e.g. in CI), the
// server fails closed: every admin page goes to "access denied" and sign-in is refused.
// `next start` reads .env.local, so the tests read the same file to know which case applies.
function supabaseConfigured(): boolean {
  const vars: Record<string, string | undefined> = { ...process.env };
  if (existsSync(".env.local")) {
    for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
      const [, key, raw] = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line) ?? [];
      if (key && raw !== undefined && vars[key] === undefined) vars[key] = raw.replace(/^["']|["']$/g, "").trim();
    }
  }
  return Boolean(vars.NEXT_PUBLIC_SUPABASE_URL && vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
const withSupabase = supabaseConfigured();

// Waits until React is interactive after each navigation (see storefront.spec.ts).
const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await page.waitForSelector('html[data-hydrated="true"]', { state: "attached" });
      return response;
    };
    await provide(page);
  },
});

test.describe("accounts and admin access", () => {
  test("without Supabase, the admin area fails closed", async ({ page }) => {
    test.skip(withSupabase, "Supabase is configured: covered by the sign-in redirection tests");
    await page.goto("/fr/admin");
    await expect(page).toHaveURL(/\/fr\/acces-refuse/);
    await page.goto("/fr/admin/commandes");
    await expect(page).toHaveURL(/\/fr\/acces-refuse/);
  });

  test("the admin area sends anonymous visitors to the sign-in page", async ({ page }) => {
    test.skip(!withSupabase, "requires a Supabase project (.env.local)");
    await page.goto("/fr/admin");
    await expect(page).toHaveURL(/\/fr\/connexion\?next=%2Ffr%2Fadmin/);
    await expect(page.getByRole("heading", { level: 1, name: "Connexion" })).toBeVisible();
  });

  test("admin sub-pages are protected too", async ({ page }) => {
    test.skip(!withSupabase, "requires a Supabase project (.env.local)");
    for (const path of [
      "/fr/admin/produits",
      "/fr/admin/produits/import",
      "/fr/admin/commandes",
      "/fr/admin/prix",
      "/fr/admin/categories",
      "/fr/admin/types-de-produits",
      "/fr/admin/fournisseurs",
      "/fr/admin/fournisseurs/00000000-0000-4000-8000-000000000000",
      "/fr/admin/clientes",
      "/fr/admin/clientes/g-0123456789abcdef0123456789abcdef",
      "/fr/admin/marketing",
      "/fr/admin/transactions",
      "/fr/admin/courriels",
      "/fr/admin/bons-de-commande",
      "/fr/admin/marges",
      "/fr/admin/support",
      "/fr/admin/retours",
      "/fr/admin/donnees-personnelles",
      "/fr/admin/parametres",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/fr\/connexion/);
    }
  });

  test("CSV exports refuse anonymous visitors without leaking any data", async ({ request }) => {
    for (const kind of ["clientes", "newsletter", "produits"]) {
      const response = await request.get(`/api/admin/export/${kind}`);
      expect(response.status()).toBe(403);
      expect(response.headers()["content-type"]).not.toContain("text/csv");
      expect(await response.text()).not.toContain("@");
    }
    expect((await request.get("/api/admin/export/inconnu")).status()).toBe(404);
    expect((await request.get("/api/admin/purchase-orders/00000000-0000-4000-8000-000000000000/pdf")).status()).toBe(403);
    expect((await request.get("/api/admin/privacy/00000000-0000-4000-8000-000000000000/export")).status()).toBe(403);
  });

  test("the account page requires signing in", async ({ page }) => {
    await page.goto("/en/account");
    await expect(page).toHaveURL(/\/en\/login/);
  });

  test("a failed sign-in shows one generic message (no account enumeration)", async ({ page }) => {
    test.skip(!withSupabase, "requires a Supabase project (.env.local)");
    await page.goto("/fr/connexion");
    const form = page.locator("main");
    await form.getByLabel("Adresse courriel").fill("personne-inexistante@example.com");
    await form.getByLabel("Mot de passe").fill("MauvaisMotDePasse1");
    await form.getByRole("button", { name: "Se connecter" }).click();
    await expect(form.getByRole("alert")).toContainText("Courriel ou mot de passe incorrect");
  });

  test("sign-up requires consent and explains the password rules", async ({ page }) => {
    await page.goto("/fr/inscription");
    await expect(page.getByText("10 caractères minimum")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /conditions générales/ })).not.toBeChecked();
    await expect(page.locator('input[name="password"]')).toHaveAttribute("minlength", "10");
  });

  test("the store header links to the account", async ({ page }) => {
    await page.goto("/fr");
    await expect(page.getByRole("link", { name: "Mon compte" })).toHaveAttribute("href", "/fr/compte");
  });
});
