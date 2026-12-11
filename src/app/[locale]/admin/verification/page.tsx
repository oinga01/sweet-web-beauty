import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminCard } from "@/components/admin/admin-card";
import { MfaVerify } from "@/components/admin/mfa";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { getAdminAccess } from "@/server/auth";

export const metadata: Metadata = { title: "Vérification" };

export default async function MfaVerifyPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await getAdminAccess();
  if (access.status === "anonymous") redirect({ href: { pathname: "/login", query: { next: `/${locale}/admin` } }, locale });
  if (access.status === "forbidden" || access.status === "not_configured") redirect({ href: "/access-denied", locale });
  if (access.status === "granted") redirect({ href: "/admin", locale });
  if (access.status === "mfa_enroll") redirect({ href: "/admin/securite", locale });

  return (
    <AdminCard title="Vérification en deux étapes" intro={access.status === "mfa_verify" ? `Compte : ${access.email}` : undefined}>
      <MfaVerify />
    </AdminCard>
  );
}
