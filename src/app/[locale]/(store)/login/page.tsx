import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoginForm } from "@/components/account/auth-forms";
import { AuthCard } from "@/components/account/auth-card";
import { redirect as nextRedirect } from "next/navigation";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { localizedAlternates } from "@/lib/seo";
import { getCurrentUser } from "@/server/auth";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("loginTitle"), alternates: localizedAlternates("/login", locale), robots: { index: false, follow: false } };
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  // Same-site path only: a signed-in visitor is redirected at once, so this must never leave the site.
  const next = safeRedirectPath(query.next, "") || undefined;
  // `next` is an already-localized same-site path (e.g. /fr/admin).
  if (await getCurrentUser()) nextRedirect(next ?? getPathname({ locale, href: "/account" }));
  const t = await getTranslations("auth");
  return (
    <AuthCard title={t("loginTitle")} intro={t("loginIntro")} notice={query.erreur === "lien" ? t("linkError") : undefined}>
      <LoginForm next={next} />
    </AuthCard>
  );
}
