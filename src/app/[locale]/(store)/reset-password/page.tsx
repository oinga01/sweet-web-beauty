import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ResetPasswordForm } from "@/components/account/auth-forms";
import { AuthCard } from "@/components/account/auth-card";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { getCurrentUser } from "@/server/auth";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("resetTitle"), robots: { index: false, follow: false } };
}

export default async function ResetPasswordPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  const user = await getCurrentUser();
  return (
    <AuthCard title={t("resetTitle")} intro={user ? undefined : t("resetNeedsLink")}>
      {user ? (
        <ResetPasswordForm />
      ) : (
        <Link href="/forgot-password" className={buttonVariants({ className: "w-full" })}>
          {t("forgotSubmit")}
        </Link>
      )}
    </AuthCard>
  );
}
