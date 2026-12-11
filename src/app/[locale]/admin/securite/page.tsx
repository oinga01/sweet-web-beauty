import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { AdminCard } from "@/components/admin/admin-card";
import { MfaEnroll } from "@/components/admin/mfa";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { getAdminAccess } from "@/server/auth";

export const metadata: Metadata = { title: "Double authentification" };

export default async function MfaEnrollPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await getAdminAccess();
  if (access.status === "anonymous") redirect({ href: { pathname: "/login", query: { next: `/${locale}/admin` } }, locale });
  if (access.status === "forbidden" || access.status === "not_configured") redirect({ href: "/access-denied", locale });
  if (access.status === "granted") redirect({ href: "/admin", locale });
  if (access.status === "mfa_verify") redirect({ href: "/admin/verification", locale });

  return (
    <AdminCard
      title="Activer la double authentification"
      intro="Obligatoire pour l’administration : même avec votre mot de passe, personne ne peut entrer sans le code de votre téléphone."
    >
      <MfaEnroll />
    </AdminCard>
  );
}
