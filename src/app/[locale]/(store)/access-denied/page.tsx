import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusScreen } from "@/components/common/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "errors" });
  return { title: t("accessDeniedTitle"), robots: { index: false, follow: false } };
}

export default async function AccessDeniedPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  return (
    <StatusScreen code="403" title={t("errors.accessDeniedTitle")} text={t("errors.accessDeniedText")}>
      <Link href="/" className={buttonVariants()}>
        {t("common.backHome")}
      </Link>
    </StatusScreen>
  );
}
