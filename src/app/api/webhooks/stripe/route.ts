import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { handleStripeEvent } from "@/server/payments/flows";
import { getPaymentDeps } from "@/server/payments/supabase-store";
import { processEmailQueue } from "@/server/email/queue";

// Signed Stripe notifications. Only events whose signature matches the webhook
// secret are processed; each event id is handled once (payment_events).
export async function POST(request: Request) {
  const env = getEnv();
  if (env.payments.mode === "disabled" || !env.payments.webhookSecret) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing_signature" }, { status: 400 });
  const rawBody = await request.text();
  if (rawBody.length > 1_000_000) return NextResponse.json({ error: "too_large" }, { status: 413 });

  const payment = getPaymentDeps();
  if (!payment.ok) return NextResponse.json({ error: payment.reason }, { status: 503 });

  let event;
  try {
    event = payment.deps.gateway.constructEvent(rawBody, signature);
  } catch {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  try {
    const result = await handleStripeEvent(payment.deps, event);
    // Confirmation emails queued by the database go out right away (limited batch).
    await processEmailQueue({ limit: 10 }).catch(() => undefined);
    return NextResponse.json({ received: true, result });
  } catch (error) {
    console.error("[stripe webhook] processing failed", event.type, error instanceof Error ? error.message : error);
    // 500: Stripe retries later; the event is marked "failed" and reprocessed then.
    return NextResponse.json({ error: "processing_failed" }, { status: 500 });
  }
}
