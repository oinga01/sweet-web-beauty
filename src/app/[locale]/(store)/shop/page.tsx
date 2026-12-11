import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, PageHeader } from "@/components/common/page-parts";
import { ProductListing, type RawSearchParams } from "@/components/shop/product-listing";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shop" });
  return { title: t("title"), description: t("intro"), alternates: localizedAlternates("/shop", locale) };
}

export default async function ShopPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("shop");
  return (
    <Container>
      <PageHeader title={t("title")} intro={t("intro")} />
      <ProductListing route={{ pathname: "/shop" }} searchParams={await searchParams} />
    </Container>
  );
}
