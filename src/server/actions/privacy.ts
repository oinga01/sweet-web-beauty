"use server";

import { headers } from "next/headers";
import { clientIpFrom } from "@/lib/client-ip";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { getCurrentUser } from "@/server/auth";
import { verifyLink } from "@/server/email/links";
import { processEmailQueue } from "@/server/email/queue";
import { createRateLimiter } from "@/server/rate-limit";

const limiter = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });

async function clientIp(): Promise<string> {
  return clientIpFrom(await headers());
}

export type PrivacyState =
  | { status: "idle" }
  | { status: "sent"; reference: string; verified: boolean }
  | { status: "invalid" | "rate_limited" | "unavailable" };

const schema = z.object({
  kind: z.enum(["access", "correction", "deletion", "portability", "withdraw_consent"]),
  email: z.email().max(320),
  details: z.string().trim().max(2000),
  locale: z.enum(["fr", "en"]),
  website: z.string().max(0),
});

/** Records the request; it is acted upon only once the identity is verified. */
export async function createPrivacyRequest(_prev: PrivacyState, formData: FormData): Promise<PrivacyState> {
  if (!limiter.check(`privacy:${await clientIp()}`).allowed) return { status: "rate_limited" };
  const parsed = schema.safeParse({
    kind: formData.get("kind"),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    details: formData.get("details") ?? "",
    locale: formData.get("locale") ?? "fr",
    website: formData.get("website") ?? "",
  });
  if (!parsed.success) return { status: "invalid" };
  if (parsed.data.kind === "correction" && parsed.data.details.length < 5) return { status: "invalid" };
  const client = getSupabaseServiceClient();
  if (!client) return { status: "unavailable" };
  // Signed in with this very address = identity already verified.
  const user = await getCurrentUser();
  const verified = Boolean(user && user.email.toLowerCase() === parsed.data.email);
  const { data, error } = await client.rpc("create_privacy_request", {
    p_user_id: user?.id ?? null,
    p_email: parsed.data.email,
    p_kind: parsed.data.kind,
    p_details: parsed.data.details || null,
    p_locale: parsed.data.locale,
    p_verified: verified,
  });
  const row = (data as { reference: string }[] | null)?.[0];
  if (error || !row) return { status: "unavailable" };
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return { status: "sent", reference: row.reference, verified };
}

export type VerifyState = { status: "idle" | "done" | "already" | "invalid" | "unavailable" };

const verifyLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });

export async function verifyPrivacyRequest(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  if (!verifyLimiter.check(`privacy-verify:${await clientIp()}`).allowed) return { status: "invalid" };
  const secret = getEnv().email.linkSecret;
  const client = getSupabaseServiceClient();
  if (!secret || !client) return { status: "unavailable" };
  const params = { id: formData.get("id") as string | null, exp: formData.get("exp") as string | null, sig: formData.get("sig") as string | null };
  if (!verifyLink(secret, "privacy_verify", params)) return { status: "invalid" };
  const { data, error } = await client.rpc("verify_privacy_request", { p_request_id: params.id });
  if (error) return { status: "unavailable" };
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return { status: data === "verified" ? "done" : data === "already" ? "already" : "invalid" };
}
