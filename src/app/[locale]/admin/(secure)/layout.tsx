import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import type { Locale } from "@/lib/domain/types";
import { redirectUnlessGranted } from "@/server/admin/guard";
import { getAdminAccess } from "@/server/auth";

/**
 * Gate of the admin area: signed in, admin role, MFA-verified session.
 * The database applies the same rule to every query (defense in depth).
 */
export default async function SecureAdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = (await params).locale as Locale;
  const access = await getAdminAccess();
  redirectUnlessGranted(access, locale);
  return (
    <AdminShell email={access.email} locale={locale}>
      {children}
    </AdminShell>
  );
}
