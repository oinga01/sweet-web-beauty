"use server";

import { headers } from "next/headers";
import { clientIpFrom } from "@/lib/client-ip";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getPathname } from "@/i18n/navigation";
import { getEnv } from "@/lib/env";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { createRateLimiter } from "@/server/rate-limit";

export type AuthFormState = {
  status: "idle" | "error" | "check_email" | "sent";
  message?:
    | "invalid_credentials"
    | "too_many_attempts"
    | "invalid_form"
    | "weak_password"
    | "passwords_differ"
    | "not_configured"
    | "reset_needs_link";
};

const limiter = createRateLimiter({ limit: 8, windowMs: 15 * 60 * 1000 });
const localeSchema = z.enum(["fr", "en"]);

/** Same rule as Supabase's own policy in supabase/config.toml: 10+ chars, upper, lower, digit. */
const passwordSchema = z
  .string()
  .min(10)
  .max(128)
  .regex(/[a-z]/)
  .regex(/[A-Z]/)
  .regex(/[0-9]/);

/** Only same-site relative paths are accepted as redirect targets (no open redirect). */
async function clientKey(scope: string, email: string): Promise<string> {
  const ip = clientIpFrom(await headers());
  return `${scope}:${ip}:${email}`;
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return { status: "error", message: "not_configured" };
  const parsed = z
    .object({ email: z.email().max(320), password: z.string().min(1).max(128), locale: localeSchema, next: z.string().max(300).optional() })
    .safeParse({
      email: String(formData.get("email") ?? "").trim().toLowerCase(),
      password: formData.get("password"),
      locale: formData.get("locale"),
      next: formData.get("next") ?? undefined,
    });
  if (!parsed.success) return { status: "error", message: "invalid_form" };
  if (!limiter.check(await clientKey("login", parsed.data.email)).allowed) return { status: "error", message: "too_many_attempts" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
  // One generic message: never reveal whether the address exists.
  if (error) return { status: "error", message: "invalid_credentials" };
  redirect(safeRedirectPath(parsed.data.next, getPathname({ locale: parsed.data.locale, href: "/account" })));
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return { status: "error", message: "not_configured" };
  const locale = localeSchema.catch("fr").parse(formData.get("locale"));
  const parsed = z
    .object({ email: z.email().max(320), fullName: z.string().trim().max(200), terms: z.literal("yes") })
    .safeParse({
      email: String(formData.get("email") ?? "").trim().toLowerCase(),
      fullName: formData.get("fullName") ?? "",
      terms: formData.get("terms"),
    });
  if (!parsed.success) return { status: "error", message: "invalid_form" };
  const password = passwordSchema.safeParse(formData.get("password"));
  if (!password.success) return { status: "error", message: "weak_password" };
  if (!limiter.check(await clientKey("signup", parsed.data.email)).allowed) return { status: "error", message: "too_many_attempts" };

  const accountPath = getPathname({ locale, href: "/account" });
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: password.data,
    options: {
      emailRedirectTo: `${getEnv().siteUrl}/api/auth/callback?next=${encodeURIComponent(accountPath)}`,
      data: { full_name: parsed.data.fullName },
    },
  });
  if (error?.code === "weak_password") return { status: "error", message: "weak_password" };
  if (error?.status === 429) return { status: "error", message: "too_many_attempts" };
  if (error) return { status: "error", message: "invalid_form" };
  // Same answer whether or not the address was already registered.
  return { status: "check_email" };
}

export async function requestPasswordReset(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return { status: "error", message: "not_configured" };
  const locale = localeSchema.catch("fr").parse(formData.get("locale"));
  const email = z.email().max(320).safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { status: "error", message: "invalid_form" };
  if (!limiter.check(await clientKey("reset", email.data)).allowed) return { status: "error", message: "too_many_attempts" };

  const resetPath = getPathname({ locale, href: "/reset-password" });
  const supabase = await createSupabaseServerClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${getEnv().siteUrl}/api/auth/callback?next=${encodeURIComponent(resetPath)}`,
  });
  return { status: "sent" };
}

export async function updatePassword(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!isSupabaseConfigured()) return { status: "error", message: "not_configured" };
  const locale = localeSchema.catch("fr").parse(formData.get("locale"));
  const password = passwordSchema.safeParse(formData.get("password"));
  if (!password.success) return { status: "error", message: "weak_password" };
  if (formData.get("confirm") !== password.data) return { status: "error", message: "passwords_differ" };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { status: "error", message: "reset_needs_link" };
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return { status: "error", message: error.code === "weak_password" ? "weak_password" : "invalid_form" };
  redirect(getPathname({ locale, href: "/account" }));
}

export async function signOut(formData: FormData): Promise<void> {
  const locale = localeSchema.catch("fr").parse(formData.get("locale"));
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect(`/${locale}`);
}
