import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InfoPage, infoPageMetadata } from "@/components/common/info-page";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return infoPageMetadata("privacy", (await params).locale);
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("privacyLinks");
  return (
    <InfoPage id="privacy" locale={locale}>
      <Link href="/privacy-request" className={buttonVariants({ variant: "outline" })}>
        {t("makeRequest")}
      </Link>
    </InfoPage>
  );
}
