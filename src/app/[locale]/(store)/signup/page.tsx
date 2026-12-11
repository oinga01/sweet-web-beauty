import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SignupForm } from "@/components/account/auth-forms";
import { AuthCard } from "@/components/account/auth-card";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getCurrentUser } from "@/server/auth";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("signupTitle"), alternates: localizedAlternates("/signup", locale), robots: { index: false, follow: false } };
}

export default async function SignupPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await getCurrentUser()) redirect({ href: "/account", locale });
  const t = await getTranslations("auth");
  return (
    <AuthCard title={t("signupTitle")} intro={t("signupIntro")}>
      <SignupForm />
    </AuthCard>
  );
}
