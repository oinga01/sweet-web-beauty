/**
 * Stripe events the webhook (`/api/webhooks/stripe`) processes. One list for the
 * Stripe CLI relay (`npm run stripe:listen`), the Render endpoint setup
 * (docs/DEPLOYMENT.md) and the handler (`handleStripeEvent`); a unit test keeps the
 * three in sync.
 */
export const STRIPE_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "payment_intent.payment_failed",
  "refund.created",
  "refund.updated",
  "refund.failed",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
] as const;

export type StripeWebhookEvent = (typeof STRIPE_WEBHOOK_EVENTS)[number];

/**
 * Whole webhook secrets found in Stripe CLI output (the CLI prints the secret again
 * when it reconnects, and it may then be a new one). A secret cut at the end of the
 * text is ignored: it is found whole once the rest of the output arrives.
 */
export function completeWebhookSecrets(text: string): string[] {
  return text.match(/whsec_[A-Za-z0-9]+(?=[^A-Za-z0-9])/g) ?? [];
}

/** Masks anything that looks like a Stripe key or webhook secret (CLI output, logs). */
export function redactStripeSecrets(text: string): string {
  return text
    .replace(/whsec_[A-Za-z0-9]+/g, "whsec_•••")
    .replace(/\b(sk|rk|pk)_(test|live)_[A-Za-z0-9]+/g, "$1_$2_•••");
}
