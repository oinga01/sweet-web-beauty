import { TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, EmptyState, PageHeader } from "@/components/common/page-parts";
import { ProductListing, type RawSearchParams } from "@/components/shop/product-listing";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getPopularProductIds } from "@/server/catalog";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pages" });
  return {
    title: t("bestSellersTitle"),
    description: t("bestSellersIntro"),
    alternates: localizedAlternates("/best-sellers", locale),
  };
}

export default async function BestSellersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, popularIds] = await Promise.all([getTranslations(), getPopularProductIds()]);

  return (
    <Container>
      <PageHeader title={t("pages.bestSellersTitle")} intro={t("pages.bestSellersIntro")} />
      {popularIds.length === 0 ? (
        <EmptyState
          icon={<TrendingUp aria-hidden="true" />}
          title={t("pages.bestSellersEmpty")}
          text={t("pages.bestSellersEmptyHint")}
          action={
            <Link href="/shop" className={buttonVariants()}>
              {t("home.cta")}
            </Link>
          }
        />
      ) : (
        <ProductListing
          route={{ pathname: "/best-sellers" }}
          searchParams={await searchParams}
          fixed={{ onlyIds: popularIds, sort: "popular" }}
        />
      )}
    </Container>
  );
}
