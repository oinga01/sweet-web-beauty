import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { InfoPage, infoPageMetadata } from "@/components/common/info-page";
import type { Locale } from "@/lib/domain/types";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return infoPageMetadata("accessibility", (await params).locale);
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <InfoPage id="accessibility" locale={locale} />;
}
