import { describe, expect, it } from "vitest";
import { DEMO_CATALOG } from "@/lib/catalog/demo-data";
import { categoryTree, isNewProduct, queryProducts, searchSuggestions } from "@/lib/catalog/query";
import { demoCatalogRepository } from "@/lib/catalog/repository";
import { parseServerEnv } from "@/lib/env-schema";
import { createRateLimiter } from "@/server/rate-limit";

describe("demo catalog", () => {
  it("marks every demo product and image as demo, with no approvals", () => {
    for (const product of DEMO_CATALOG.products) {
      expect(product.isDemo).toBe(true);
      expect(product.approvals).toEqual({});
      expect(product.images.every((image) => image.isDemo && image.url.startsWith("demo:"))).toBe(true);
    }
  });

  it("references only existing categories, brands and variants", () => {
    const categoryIds = new Set(DEMO_CATALOG.categories.map((c) => c.id));
    const brandIds = new Set(DEMO_CATALOG.brands.map((b) => b.id));
    const variantIds = new Set(DEMO_CATALOG.products.flatMap((p) => p.variants.map((v) => v.id)));
    for (const product of DEMO_CATALOG.products) {
      expect(brandIds.has(product.brandId)).toBe(true);
      product.categoryIds.forEach((id) => expect(categoryIds.has(id)).toBe(true));
      product.bundleItems.forEach((item) => expect(variantIds.has(item.variantId)).toBe(true));
    }
  });

  it("invents no popularity data", async () => {
    expect(await demoCatalogRepository.popularProductIds(10)).toEqual([]);
  });
});

describe("catalog queries", () => {
  it("filters a category including its sub-categories", () => {
    expect(categoryTree(DEMO_CATALOG.categories, "soins-visage").has("serums")).toBe(true);
    const result = queryProducts(DEMO_CATALOG, { market: "CA", locale: "fr", category: "soins-visage", pageSize: 48 });
    expect(result.items.every((p) => p.categoryIds.some((id) => categoryTree(DEMO_CATALOG.categories, "soins-visage").has(id)))).toBe(true);
    expect(result.total).toBeGreaterThan(3);
  });

  it("searches without accents and in both languages", () => {
    expect(queryProducts(DEMO_CATALOG, { market: "CA", locale: "fr", q: "serum" }).items[0]?.slug).toBe("serum-rosee-hydratante");
    expect(queryProducts(DEMO_CATALOG, { market: "CA", locale: "en", q: "body lotion" }).items[0]?.slug).toBe("lait-corps-rose-poudree");
    expect(searchSuggestions(DEMO_CATALOG, "k", "CA", "fr")).toEqual([]);
  });

  it("sorts by price in the selected market and paginates", () => {
    const asc = queryProducts(DEMO_CATALOG, { market: "US", locale: "en", sort: "price_asc", pageSize: 5 });
    const prices = asc.items.map((p) => Math.min(...p.variants.map((v) => v.prices.US ?? Infinity)));
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(asc.pageCount).toBe(Math.ceil(asc.total / 5));
  });

  it("filters by price range, skin type and availability", () => {
    const result = queryProducts(DEMO_CATALOG, { market: "CA", locale: "fr", minPriceCents: 3000, maxPriceCents: 3500, availableOnly: true, pageSize: 48 });
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.some((p) => p.slug === "huile-corps-satinee")).toBe(false); // out of stock
  });

  it("returns nothing for best sellers when there are no real sales", () => {
    expect(queryProducts(DEMO_CATALOG, { market: "CA", locale: "fr", onlyIds: [] }).total).toBe(0);
  });

  it("flags products published in the last 45 days as new", () => {
    const product = DEMO_CATALOG.products.find((p) => p.slug === "lait-corps-rose-poudree")!;
    expect(isNewProduct(product, new Date("2026-11-18"))).toBe(true);
    expect(isNewProduct(product, new Date("2027-03-01"))).toBe(false);
  });
});

describe("environment safety", () => {
  it("never enables demo data in production", () => {
    expect(parseServerEnv({ NODE_ENV: "production", DEMO_CATALOG: "on" }).demoMode).toBe(false);
    expect(parseServerEnv({ NODE_ENV: "production", APP_ENV: "preview", DEMO_CATALOG: "on" }).demoMode).toBe(true);
    expect(parseServerEnv({ NODE_ENV: "development" }).demoMode).toBe(true);
  });

  it("disables payments when keys are missing or inconsistent", () => {
    expect(parseServerEnv({ PAYMENTS_MODE: "test" }).payments).toMatchObject({ mode: "disabled", problems: ["missing_stripe_secret_key"] });
    expect(
      parseServerEnv({ PAYMENTS_MODE: "test", STRIPE_SECRET_KEY: "sk_live_x", STRIPE_WEBHOOK_SECRET: "whsec_x" }).payments,
    ).toMatchObject({ mode: "disabled", problems: ["test_mode_requires_test_key"] });
    // Test mode works without a webhook: the confirmation page asks Stripe directly.
    expect(parseServerEnv({ PAYMENTS_MODE: "test", STRIPE_SECRET_KEY: "sk_test_x" }).payments).toMatchObject({ mode: "test", webhookConfigured: false });
    expect(
      parseServerEnv({ PAYMENTS_MODE: "test", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x" }).payments,
    ).toMatchObject({ mode: "test", webhookConfigured: true });
  });

  it("allows fake-card checkout only with test keys, outside production", () => {
    const test = { PAYMENTS_MODE: "test", STRIPE_SECRET_KEY: "sk_test_x", TEST_CHECKOUT: "on" };
    expect(parseServerEnv(test).payments.testCheckout).toBe(true);
    expect(parseServerEnv({ ...test, APP_ENV: "production" }).payments.testCheckout).toBe(false);
    expect(parseServerEnv({ ...test, PAYMENTS_MODE: "disabled" }).payments.testCheckout).toBe(false);
  });

  it("only emails listed test recipients outside production", () => {
    const dev = parseServerEnv({ RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.co", EMAIL_MODE: "live", EMAIL_ALLOWED_RECIPIENTS: "Me@Example.com, not-an-email" });
    expect(dev.email).toMatchObject({ mode: "restricted", configured: true, allowedRecipients: ["me@example.com"] });
    expect(parseServerEnv({ APP_ENV: "production", RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.co" }).email.mode).toBe("live");
    expect(parseServerEnv({ EMAIL_MODE: "off", RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.co" }).email.configured).toBe(false);
  });

  it("refuses live payments outside production", () => {
    const env = parseServerEnv({
      APP_ENV: "preview",
      PAYMENTS_MODE: "live",
      STRIPE_SECRET_KEY: "sk_live_x",
      STRIPE_WEBHOOK_SECRET: "whsec_x",
    });
    expect(env.payments).toMatchObject({ mode: "disabled", problems: ["live_mode_requires_production"] });
    expect(
      parseServerEnv({ APP_ENV: "production", PAYMENTS_MODE: "live", STRIPE_SECRET_KEY: "sk_live_x" }).payments.problems,
    ).toEqual(["missing_stripe_webhook_secret"]);
  });

  it("treats unknown values as the safe default", () => {
    expect(parseServerEnv({ PAYMENTS_MODE: "yes-please" }).payments.mode).toBe("disabled");
  });
});

describe("rate limiter", () => {
  it("blocks after the limit and resets after the window", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.check("ip", 0).allowed).toBe(true);
    expect(limiter.check("ip", 10).allowed).toBe(true);
    expect(limiter.check("ip", 20)).toMatchObject({ allowed: false, retryAfterMs: 980 });
    expect(limiter.check("other", 20).allowed).toBe(true);
    expect(limiter.check("ip", 1001).allowed).toBe(true);
  });
});
