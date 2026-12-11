"use server";

import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { clientIpFrom } from "@/lib/client-ip";
import { z } from "zod";
import { canEmailRecipient } from "@/lib/email-recipients";
import { getEnv } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLink, type LinkPurpose } from "@/server/email/links";
import { processEmailQueue } from "@/server/email/queue";
import { createRateLimiter } from "@/server/rate-limit";

export type NewsletterState = { status: "idle" | "success" | "unavailable" | "invalid" | "rate_limited" };

const limiter = createRateLimiter({ limit: 5, windowMs: 10 * 60 * 1000 });

const schema = z.object({
  email: z.email().max(320),
  // CASL: express consent through an unticked checkbox the person ticks themselves.
  consent: z.literal("yes"),
  locale: z.enum(["fr", "en"]),
  // Honeypot: real visitors never fill this hidden field.
  website: z.string().max(0).optional().default(""),
});

async function clientIp(): Promise<string> {
  return clientIpFrom(await headers());
}

export async function subscribeToNewsletter(_prev: NewsletterState, formData: FormData): Promise<NewsletterState> {
  if (!limiter.check(`newsletter:${await clientIp()}`).allowed) return { status: "rate_limited" };

  const parsed = schema.safeParse({
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    consent: formData.get("consent"),
    locale: formData.get("locale"),
    website: formData.get("website") ?? "",
  });
  if (!parsed.success) return { status: "invalid" };
  // A preview site only emails its test addresses: a visitor would never receive the
  // confirmation link. Nothing is recorded; the form says sign-ups open with the store.
  if (!canEmailRecipient(getEnv().email, parsed.data.email)) return { status: "unavailable" };
  // Only the server (rate limited) may register a request: it needs the server key.
  const client = getSupabaseServiceClient();
  if (!client) return { status: "unavailable" };

  // The exact wording the person agreed to is stored with the request (CASL proof).
  const t = await getTranslations({ locale: parsed.data.locale, namespace: "newsletter" });
  const { error } = await client.rpc("subscribe_newsletter", {
    p_email: parsed.data.email,
    p_locale: parsed.data.locale,
    p_consent_text: t("consent"),
  });
  if (error) return error.code === "23514" ? { status: "invalid" } : { status: "unavailable" };
  // The confirmation email goes out right away (if emails are configured).
  await processEmailQueue({ limit: 2 }).catch(() => undefined);
  // Same answer whether the address was new or already known (no address probing).
  return { status: "success" };
}

export type LinkActionState = { status: "idle" | "done" | "already" | "invalid" | "unavailable" | "unsubscribed" };

const linkLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });

async function applyLink(purpose: LinkPurpose, formData: FormData): Promise<LinkActionState> {
  if (!linkLimiter.check(`newsletter-link:${await clientIp()}`).allowed) return { status: "invalid" };
  const secret = getEnv().email.linkSecret;
  const client = getSupabaseServiceClient();
  if (!secret || !client) return { status: "unavailable" };
  const params = { id: formData.get("id") as string | null, exp: formData.get("exp") as string | null, sig: formData.get("sig") as string | null };
  if (!verifyLink(secret, purpose, params)) return { status: "invalid" };
  const fn = purpose === "newsletter_confirm" ? "confirm_newsletter" : "unsubscribe_newsletter";
  const { data, error } = await client.rpc(fn, { p_subscriber_id: params.id });
  if (error) return { status: "unavailable" };
  if (purpose === "newsletter_confirm") {
    if (data === "confirmed") return { status: "done" };
    if (data === "already_confirmed") return { status: "already" };
    // Someone who unsubscribed is never re-subscribed by an old confirmation link.
    if (data === "unsubscribed") return { status: "unsubscribed" };
    return { status: "invalid" };
  }
  if (data === "unsubscribed") return { status: "done" };
  if (data === "already_unsubscribed") return { status: "already" };
  return { status: "invalid" };
}

/** Second step of the double opt-in: a deliberate click (link scanners cannot confirm). */
export async function confirmNewsletterSubscription(_prev: LinkActionState, formData: FormData): Promise<LinkActionState> {
  return applyLink("newsletter_confirm", formData);
}

export async function unsubscribeFromNewsletter(_prev: LinkActionState, formData: FormData): Promise<LinkActionState> {
  return applyLink("newsletter_unsubscribe", formData);
}
