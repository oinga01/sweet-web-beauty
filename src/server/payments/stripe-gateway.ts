import "server-only";
import Stripe from "stripe";
import { getEnv } from "@/lib/env";
import { refundInfo, sessionInfo, type CreateSessionParams, type PaymentGateway } from "./gateway";

let cached: { key: string; stripe: Stripe } | null = null;

function stripeClient(): Stripe {
  const { payments } = getEnv();
  if (payments.mode === "disabled" || !payments.secretKey) throw new Error("Stripe is not configured");
  if (payments.mode === "test" && !/^(sk|rk)_test_/.test(payments.secretKey)) throw new Error("Test mode requires a test key");
  if (!cached || cached.key !== payments.secretKey) {
    cached = {
      key: payments.secretKey,
      stripe: new Stripe(payments.secretKey, {
        maxNetworkRetries: 2,
        timeout: 20_000,
        appInfo: { name: "Sweet Web Beauty" },
      }),
    };
  }
  return cached.stripe;
}

/** The Stripe gateway, or null when payments are disabled or misconfigured. */
export function getStripeGateway(): PaymentGateway | null {
  const { payments } = getEnv();
  if (payments.mode === "disabled" || !payments.secretKey) return null;

  return {
    async createCheckoutSession(params: CreateSessionParams) {
      const stripe = stripeClient();
      const currency = params.currency.toLowerCase();
      let coupon: string | undefined;
      if (params.discountCents > 0) {
        // One-time coupon carrying the exact discount computed by the server.
        const created = await stripe.coupons.create(
          {
            amount_off: params.discountCents,
            currency,
            duration: "once",
            max_redemptions: 1,
            name: params.discountLabel.slice(0, 40),
            metadata: { order_id: params.orderId },
          },
          { idempotencyKey: `${params.idempotencyKey}:coupon` },
        );
        coupon = created.id;
      }
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          // Cards only (the API version used here filters the dynamic payment methods).
          allowed_payment_method_types: ["card"],
          // The customer pays exactly the amount and currency shown in the shop (CAD or USD):
          // no conversion offered by Stripe on the payment page.
          adaptive_pricing: { enabled: false },
          customer_email: params.email,
          client_reference_id: params.orderId,
          locale: params.locale === "fr" ? "fr-CA" : "en",
          line_items: params.lines.map((line) => ({
            quantity: line.quantity,
            price_data: { currency, unit_amount: line.unitAmountCents, product_data: { name: line.name } },
          })),
          discounts: coupon ? [{ coupon }] : undefined,
          metadata: { order_id: params.orderId, order_number: params.orderNumber },
          payment_intent_data: {
            description: `Sweet Web Beauty ${params.orderNumber}`,
            metadata: { order_id: params.orderId, order_number: params.orderNumber },
          },
          success_url: params.successUrl,
          cancel_url: params.cancelUrl,
          expires_at: params.expiresAt,
        },
        { idempotencyKey: params.idempotencyKey },
      );
      return sessionInfo(session);
    },

    async retrieveCheckoutSession(sessionId) {
      return sessionInfo(await stripeClient().checkout.sessions.retrieve(sessionId));
    },

    async expireCheckoutSession(sessionId) {
      await stripeClient().checkout.sessions.expire(sessionId);
    },

    async createRefund({ paymentIntentId, amountCents, idempotencyKey, metadata }) {
      const refund = await stripeClient().refunds.create(
        { payment_intent: paymentIntentId, amount: amountCents, reason: "requested_by_customer", metadata },
        { idempotencyKey },
      );
      return refundInfo(refund);
    },

    constructEvent(rawBody, signature) {
      const secret = getEnv().payments.webhookSecret;
      if (!secret) throw new Error("Webhook secret is not configured");
      return stripeClient().webhooks.constructEvent(rawBody, signature, secret);
    },
  };
}
