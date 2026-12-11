import { expect, test as base } from "@playwright/test";

// A preview with no database and no demo data: the shop has no product at all.
// Every public page must still work, say « Ouverture prochaine », and never offer payment.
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

const PAGES = [
  "/fr",
  "/en",
  "/fr/boutique",
  "/en/shop",
  "/fr/nouveautes",
  "/fr/meilleures-ventes",
  "/fr/promotions",
  "/fr/coffrets",
  "/fr/marques",
  "/fr/recherche?q=serum",
  "/fr/panier",
  "/fr/paiement",
  "/fr/a-propos",
  "/fr/faq",
  "/fr/contact",
  "/fr/livraison",
  "/fr/retours",
  "/fr/connexion",
  "/fr/inscription",
];

test.describe("empty shop (no product, no database)", () => {
  test("every public page answers, announces the opening and never overflows the phone screen", async ({ page }) => {
    for (const path of PAGES) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      const opening = path.startsWith("/en") ? "Opening soon" : "Ouverture prochaine";
      await expect(page.locator("p", { hasText: opening }).first(), path).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} déborde`).toBeLessThanOrEqual(0);
    }
  });

  test("the catalogue says it is being prepared instead of showing an empty grid", async ({ page }) => {
    await page.goto("/fr/boutique");
    await expect(page.getByText("Le catalogue est en préparation")).toBeVisible();
    await expect(page.locator("a[href*='/produits/']")).toHaveCount(0);
  });

  test("checkout stays closed and never asks for card details", async ({ page }) => {
    await page.goto("/fr/paiement");
    await expect(page.getByRole("heading", { name: "Ouverture prochaine" })).toBeVisible();
    await expect(page.locator("input[autocomplete^='cc-'], iframe[src*='stripe']")).toHaveCount(0);
  });

  test("unknown products and categories give a localized 404, never a server error", async ({ page }) => {
    expect((await page.goto("/fr/produits/serum-rosee-hydratante"))?.status()).toBe(404);
    expect((await page.goto("/fr/categories/soins-visage"))?.status()).toBe(404);
  });

  test("health check, robots and sitemap work without a database", async ({ request }) => {
    expect((await request.get("/api/health")).status()).toBe(200);
    expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).not.toContain("/produits/");
  });
});
