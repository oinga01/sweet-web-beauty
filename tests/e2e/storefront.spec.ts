import { expect, test as base, type Page } from "@playwright/test";

// Every navigation waits until React is interactive, so clicks are never lost.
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

/** On phones the language and market switchers live in the menu; on desktop, in the top bar. */
async function preferences(page: Page, isMobile: boolean) {
  if (!isMobile) return page.locator("header");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  return page.getByRole("dialog");
}

async function addSerumToCart(page: Page) {
  await page.goto("/fr/produits/serum-rosee-hydratante");
  await page.getByRole("button", { name: "Ajouter au panier" }).click();
  await expect(page.getByRole("link", { name: /Panier, 1 article/ })).toBeVisible();
}

test.describe("storefront", () => {
  test("home page is bilingual with hreflang alternates", async ({ page }) => {
    await page.goto("/fr");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("La douceur");
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute("href", /\/en$/);

    await page.goto("/en");
    await expect(page.locator("html")).toHaveAttribute("lang", "en-CA");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Skincare");
  });

  test("uses translated URLs and switches language on the same page", async ({ page, isMobile }) => {
    await page.goto("/fr/boutique");
    await expect(page.getByRole("heading", { level: 1, name: "Boutique" })).toBeVisible();
    const scope = await preferences(page, isMobile);
    await scope.getByRole("link", { name: "English" }).click();
    await expect(page).toHaveURL(/\/en\/shop$/);
    await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();
  });

  test("demo product can be tried in the cart but never bought", async ({ page }) => {
    await page.goto("/fr/produits/serum-rosee-hydratante");
    await expect(page.getByText("Démo").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Acheter maintenant" })).toBeDisabled();
    await expect(page.getByText("Produit de démonstration : il n'est pas vendu.")).toBeVisible();
    await page.getByRole("button", { name: "Ajouter au panier" }).click();
    await expect(page.getByRole("link", { name: /Panier, 1 article/ })).toBeVisible();
  });

  test("cart totals are computed by the server (Ontario HST)", async ({ page }) => {
    await addSerumToCart(page);
    await page.goto("/fr/panier");
    await page.getByLabel(/Province ou territoire/).selectOption("ON");
    // 24,00 $ + 9,95 $ shipping = 33,95 $; HST 13 % = 4,41 $; total 38,36 $
    await expect(page.getByText("TVH")).toBeVisible();
    await expect(page.getByText("4,41 $")).toBeVisible();
    await expect(page.getByText("38,36 $")).toBeVisible();
    await expect(page.getByRole("button", { name: "Passer au paiement" })).toBeDisabled();
    await expect(page.getByText("Ouverture prochaine : les commandes ne sont pas encore ouvertes.")).toBeVisible();
  });

  test("switching market shows US dollars without US tax assumptions", async ({ page, isMobile }) => {
    await addSerumToCart(page);
    await page.goto("/fr/panier");
    await expect(page.getByText("Récapitulatif")).toBeVisible();
    const scope = await preferences(page, isMobile);
    await scope.getByLabel("Pays et devise").selectOption("US");
    if (isMobile) await page.keyboard.press("Escape");
    await expect(page.getByText(/Tous les montants sont en USD/)).toBeVisible();
    await expect(page.getByText("Aucune taxe perçue")).toBeVisible();
  });

  test("shows an error when the network fails while updating the cart", async ({ page, context }) => {
    await addSerumToCart(page);
    await page.goto("/fr/panier");
    await expect(page.getByText("Récapitulatif")).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: /Augmenter la quantité/ }).click();
    await expect(page.getByText(/Impossible de mettre à jour le panier/)).toBeVisible();
    await context.setOffline(false);
  });

  test("checkout stays closed and never asks for payment details", async ({ page }) => {
    await page.goto("/fr/paiement");
    await expect(page.getByRole("heading", { name: "Ouverture prochaine" })).toBeVisible();
    await expect(page.locator("input[autocomplete^='cc-'], iframe[src*='stripe']")).toHaveCount(0);
  });

  test("while sales are closed, every page announces the opening and links to the newsletter", async ({ page }) => {
    for (const path of ["/fr", "/en/shop"]) {
      await page.goto(path);
      const banner = page.locator("p", { hasText: path.startsWith("/fr") ? "Ouverture prochaine" : "Opening soon" }).first();
      await expect(banner).toBeVisible();
      await expect(banner.getByRole("link")).toHaveAttribute("href", "#newsletter");
    }
  });

  test("a search never executes injected HTML or script (reflected XSS)", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", async (dialog) => {
      dialogs += 1;
      await dialog.dismiss();
    });
    const payload = `"><img src=x onerror="window.__xss=1;alert(1)"><script>window.__xss=2</script>`;
    for (const path of [`/fr/recherche?q=${encodeURIComponent(payload)}`, `/fr/boutique?q=${encodeURIComponent(payload)}&skin=${encodeURIComponent(payload)}`]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), path).toBeUndefined();
      await expect(page.locator("img[src='x']"), path).toHaveCount(0);
    }
    const suggest = await page.request.get(`/api/search/suggest?q=${encodeURIComponent(payload)}`);
    expect(suggest.headers()["content-type"]).toContain("application/json");
    expect(dialogs).toBe(0);
  });

  test("the sign-in page never keeps a « next » address that leads to another site", async ({ page }) => {
    for (const next of ["/\t/evil.example", "/\\evil.example", "//evil.example", "https://evil.example"]) {
      await page.goto(`/fr/connexion?next=${encodeURIComponent(next)}`);
      await expect(page.locator('input[name="next"]'), JSON.stringify(next)).toHaveCount(0);
    }
    await page.goto(`/fr/connexion?next=${encodeURIComponent("/fr/admin")}`);
    await expect(page.locator('input[name="next"]')).toHaveValue("/fr/admin");
  });

  test("the newsletter never promises an email that a preview site cannot send", async ({ page }) => {
    // The test server runs with EMAIL_MODE=off: nothing is recorded, and the form says so.
    await page.goto("/fr");
    const form = page.locator("footer form");
    await form.getByLabel("Adresse courriel").fill("visiteuse@example.com");
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: "S'inscrire" }).click();
    await expect(page.getByText("Les inscriptions ouvriront avec la boutique. Merci de votre intérêt !")).toBeVisible();
    await expect(page.getByText(/Vérifiez votre boîte de réception/)).toHaveCount(0);
  });

  test("the confirmation page never confirms a payment it cannot verify", async ({ page }) => {
    await page.goto("/fr/paiement/confirmation?session_id=cs_test_invente");
    await expect(page.getByText("Paiement introuvable")).toBeVisible();
    await expect(page.getByText(/paiement est confirmé/)).toHaveCount(0);
  });

  test("newsletter links must be signed, and email jobs need the cron secret", async ({ page, request }) => {
    await page.goto("/fr/infolettre/confirmation?id=11111111-2222-4333-8444-555555555555&sig=faux");
    await expect(page.getByText(/Ce lien n.est pas valide/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Je confirme/ })).toHaveCount(0);
    expect([401, 503]).toContain((await request.get("/api/cron/emails")).status());
    expect([400, 503]).toContain((await request.post("/api/newsletter/unsubscribe?id=x&sig=y")).status());
  });

  test("the contact form checks the fields on the server before anything is recorded", async ({ page }) => {
    await page.goto("/fr/contact");
    const form = page.locator("main form").last();
    await form.getByRole("button", { name: "Envoyer" }).click();
    await expect(page.getByText(/Vérifiez les champs signalés/)).toBeVisible();
  });

  test("personal data requests are reachable from the privacy policy and need a signed confirmation", async ({ page }) => {
    await page.goto("/fr/confidentialite");
    await page.getByRole("link", { name: "Faire une demande concernant mes données" }).click();
    await expect(page).toHaveURL(/\/fr\/demande-donnees-personnelles$/);
    await page.getByRole("button", { name: "Envoyer ma demande" }).click();
    await expect(page.getByText(/Vérifiez votre adresse courriel/)).toBeVisible();
    await page.goto("/fr/demande-donnees-personnelles/verification?id=11111111-2222-4333-8444-555555555555&sig=faux");
    await expect(page.getByText(/Ce lien n.est pas valide/)).toBeVisible();
  });

  test("unsigned payment notifications are refused", async ({ request }) => {
    const response = await request.post("/api/webhooks/stripe", {
      data: { id: "evt_fake", type: "checkout.session.completed", data: { object: { metadata: { order_id: "x" } } } },
    });
    expect([400, 503]).toContain(response.status());
  });

  test("product sheets follow their product type, and unknown characteristic filters are ignored", async ({ page }) => {
    await page.goto("/fr/produits/serum-rosee-hydratante");
    // Skincare keeps every cosmetic section.
    await expect(page.getByRole("button", { name: "Ingrédients (INCI)" })).toBeVisible();
    await expect(page.getByText("Convient à")).toBeVisible();
    const response = await page.goto("/fr/boutique?attr_hair_type=%3Cscript%3E&attr_inconnu=1");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Boutique" })).toBeVisible();
    await expect(page.locator('select[name="skin"]').first()).toBeAttached();
    await expect(page.locator('select[name^="attr_"]')).toHaveCount(0);
  });

  test("search suggestions and results", async ({ page }) => {
    await page.goto("/fr/recherche?q=creme");
    await expect(page.getByRole("link", { name: "Crème Nuage hydratante" })).toBeVisible();
  });

  test("best sellers never shows invented data", async ({ page }) => {
    await page.goto("/fr/meilleures-ventes");
    await expect(page.getByText("Pas encore de meilleures ventes")).toBeVisible();
  });

  test("unknown pages return a localized 404", async ({ page }) => {
    const response = await page.goto("/fr/cette-page-n-existe-pas");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
    // A product sheet streams a loading skeleton: an unknown product must still answer a real 404.
    expect((await page.goto("/fr/produits/produit-inexistant"))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  });

  test("sends security headers and blocks indexing outside production", async ({ request }) => {
    const response = await request.get("/fr");
    const headers = response.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/Disallow: \//);
  });
});

test.describe("mobile", () => {
  test("navigation menu opens on small screens", async ({ page, isMobile }) => {
    test.skip(!isMobile, "mobile only");
    await page.goto("/fr");
    await page.getByRole("button", { name: "Ouvrir le menu" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("link", { name: "Boutique" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
});
