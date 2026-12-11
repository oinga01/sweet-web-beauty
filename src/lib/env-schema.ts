import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== "" ? value.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "test", "preview", "production"]).optional().catch(undefined),
  NEXT_PUBLIC_SITE_URL: optional,
  DEMO_CATALOG: z.enum(["on", "off"]).default("on").catch("off"),
  MAINTENANCE_MODE: z.enum(["on", "off"]).default("off").catch("off"),
  NEXT_PUBLIC_SUPABASE_URL: optional,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optional,
  SUPABASE_SECRET_KEY: optional,
  PAYMENTS_MODE: z.enum(["disabled", "test", "live"]).default("disabled").catch("disabled"),
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  TEST_CHECKOUT: z.enum(["on", "off"]).default("off").catch("off"),
  RESEND_API_KEY: optional,
  EMAIL_FROM: optional,
  EMAIL_REPLY_TO: optional,
  EMAIL_MODE: z.enum(["off", "restricted", "live"]).optional().catch(undefined),
  EMAIL_ALLOWED_RECIPIENTS: optional,
  SUPPLIER_EMAILS: z.enum(["on", "off"]).default("off").catch("off"),
  CRON_SECRET: optional,
  LINK_SIGNING_SECRET: optional,
});

export type AppEnv = "development" | "test" | "preview" | "production";
export type PaymentsMode = "disabled" | "test" | "live";
export type EmailMode = "off" | "restricted" | "live";

export interface ServerEnv {
  appEnv: AppEnv;
  siteUrl: string;
  demoMode: boolean;
  maintenance: boolean;
  supabase: { url?: string; publishableKey?: string; secretKey?: string; configured: boolean; serviceConfigured: boolean };
  payments: {
    mode: PaymentsMode;
    problems: string[];
    secretKey?: string;
    webhookSecret?: string;
    /** Signed Stripe notifications can be received (a webhook secret is set). */
    webhookConfigured: boolean;
    /** Development only: test-mode checkout allowed while the store is still closed to real sales. */
    testCheckout: boolean;
  };
  email: {
    mode: EmailMode;
    configured: boolean;
    apiKey?: string;
    from?: string;
    replyTo?: string;
    /** In "restricted" mode, the only addresses that may receive an email. */
    allowedRecipients: string[];
    /** Purchase orders may be emailed to suppliers (still one explicit click per order). */
    supplierEmails: boolean;
    /** Signs newsletter confirmation / unsubscribe links (falls back to the Supabase secret key). */
    linkSecret?: string;
  };
  cronSecret?: string;
}

/**
 * Parses environment variables. Fails CLOSED: anything inconsistent about payments
 * disables them, demo data can never be enabled in production, and outside
 * production emails only ever reach an explicit list of test recipients.
 */
export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const env = schema.parse(raw);
  const appEnv: AppEnv =
    env.APP_ENV ?? (env.NODE_ENV === "production" ? "production" : env.NODE_ENV === "test" ? "test" : "development");

  const problems: string[] = [];
  let mode: PaymentsMode = env.PAYMENTS_MODE;
  if (mode !== "disabled") {
    const key = env.STRIPE_SECRET_KEY ?? "";
    if (!env.STRIPE_SECRET_KEY) problems.push("missing_stripe_secret_key");
    // Live payments are only ever confirmed by signed notifications.
    if (mode === "live" && !env.STRIPE_WEBHOOK_SECRET) problems.push("missing_stripe_webhook_secret");
    if (mode === "test" && env.STRIPE_SECRET_KEY && !/^(sk|rk)_test_/.test(key)) problems.push("test_mode_requires_test_key");
    if (mode === "live" && appEnv !== "production") problems.push("live_mode_requires_production");
    if (mode === "live" && env.STRIPE_SECRET_KEY && !/^(sk|rk)_live_/.test(key)) problems.push("live_mode_requires_live_key");
    if (problems.length) mode = "disabled";
  }
  if (env.STRIPE_WEBHOOK_SECRET && !/^whsec_/.test(env.STRIPE_WEBHOOK_SECRET)) {
    problems.push("invalid_webhook_secret");
  }

  const allowedRecipients = (env.EMAIL_ALLOWED_RECIPIENTS ?? "")
    .split(/[,;\s]+/)
    .map((address) => address.trim().toLowerCase())
    .filter((address) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address));
  // Outside production, "live" is downgraded: real customers are never emailed by a test site.
  const requestedEmailMode: EmailMode = env.EMAIL_MODE ?? (appEnv === "production" ? "live" : "restricted");
  const emailMode: EmailMode = requestedEmailMode === "live" && appEnv !== "production" ? "restricted" : requestedEmailMode;

  return {
    appEnv,
    siteUrl: (env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
    demoMode: appEnv !== "production" && env.DEMO_CATALOG === "on",
    maintenance: env.MAINTENANCE_MODE === "on",
    supabase: {
      url: env.NEXT_PUBLIC_SUPABASE_URL,
      publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      secretKey: env.SUPABASE_SECRET_KEY,
      configured: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
      serviceConfigured: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SECRET_KEY),
    },
    payments: {
      mode,
      problems,
      secretKey: mode === "disabled" ? undefined : env.STRIPE_SECRET_KEY,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET && /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET) ? env.STRIPE_WEBHOOK_SECRET : undefined,
      webhookConfigured: mode !== "disabled" && Boolean(env.STRIPE_WEBHOOK_SECRET && /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET)),
      testCheckout: mode === "test" && appEnv !== "production" && env.TEST_CHECKOUT === "on",
    },
    email: {
      mode: emailMode,
      configured: emailMode !== "off" && Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      replyTo: env.EMAIL_REPLY_TO,
      allowedRecipients,
      supplierEmails: env.SUPPLIER_EMAILS === "on",
      linkSecret:
        env.LINK_SIGNING_SECRET && env.LINK_SIGNING_SECRET.length >= 32 ? env.LINK_SIGNING_SECRET : env.SUPABASE_SECRET_KEY,
    },
    cronSecret: env.CRON_SECRET && env.CRON_SECRET.length >= 32 ? env.CRON_SECRET : undefined,
  };
}
