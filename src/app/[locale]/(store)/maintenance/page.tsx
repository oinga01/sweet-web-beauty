import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StatusScreen } from "@/components/common/status-screen";
import type { Locale } from "@/lib/domain/types";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "errors" });
  return { title: t("maintenanceTitle"), robots: { index: false, follow: false } };
}

export default async function MaintenancePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("errors");
  return <StatusScreen code="503" title={t("maintenanceTitle")} text={t("maintenanceText")} />;
}
