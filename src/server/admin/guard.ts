import "server-only";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { getAdminAccess, requireAdmin, type AdminAccess } from "@/server/auth";

/**
 * Sends a visitor without full admin access (role + MFA session) to the right
 * screen: sign-in, MFA setup, MFA code, or access denied. Returns only when
 * access is granted. Never renders an error page.
 */
export function redirectUnlessGranted(access: AdminAccess, locale: Locale): asserts access is Extract<AdminAccess, { status: "granted" }> {
  switch (access.status) {
    case "granted":
      return;
    case "anonymous":
      redirect({ href: { pathname: "/login", query: { next: `/${locale}/admin` } }, locale });
      break;
    case "mfa_enroll":
      redirect({ href: "/admin/securite", locale });
      break;
    case "mfa_verify":
      redirect({ href: "/admin/verification", locale });
      break;
    default:
      redirect({ href: "/access-denied", locale });
  }
  throw new Error("unreachable");
}

/**
 * The admin's Supabase client for admin pages. Pages render in parallel with
 * the layout's gate, so they redirect the same way instead of throwing.
 * Server actions and API routes use requireAdmin() (an error, never a redirect).
 */
export async function adminPageClient() {
  const access = await getAdminAccess();
  if (access.status !== "granted") redirectUnlessGranted(access, (await getLocale()) as Locale);
  return requireAdmin();
}
