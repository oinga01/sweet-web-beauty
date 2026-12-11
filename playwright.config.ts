import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// Second server: a preview with NO database and NO demo data, i.e. a shop without any product.
const EMPTY_STORE_PORT = 3101;

// Runs against a production build: `npm run build && npm run test:e2e`.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  // One local `next start` server: keep concurrency modest so timings stay realistic.
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /empty-store\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testIgnore: /empty-store\.spec\.ts/ },
    {
      name: "empty-store",
      testMatch: /empty-store\.spec\.ts/,
      use: { ...devices["Pixel 7"], baseURL: `http://localhost:${EMPTY_STORE_PORT}` },
    },
  ],
  webServer: [
    {
      command: `npm run start -- --port ${PORT}`,
      url: `http://localhost:${PORT}/fr`,
      // Never reuse a server that may be running an older build.
      reuseExistingServer: false,
      timeout: 120_000,
      // Fixed here so the tests never depend on the developer's .env.local (Next.js never overrides
      // variables already set): sales stay closed, and no email can leave the test server.
      env: { APP_ENV: "test", DEMO_CATALOG: "on", TEST_CHECKOUT: "off", EMAIL_MODE: "off", SUPPLIER_EMAILS: "off" },
    },
    {
      command: `npm run start -- --port ${EMPTY_STORE_PORT}`,
      url: `http://localhost:${EMPTY_STORE_PORT}/fr`,
      reuseExistingServer: false,
      timeout: 120_000,
      // Empty values count as "not set": no database, no demo catalog, no payment, no email.
      env: {
        APP_ENV: "preview",
        DEMO_CATALOG: "off",
        TEST_CHECKOUT: "off",
        PAYMENTS_MODE: "disabled",
        EMAIL_MODE: "off",
        SUPPLIER_EMAILS: "off",
        NEXT_PUBLIC_SUPABASE_URL: "",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
        SUPABASE_SECRET_KEY: "",
      },
    },
  ],
});
