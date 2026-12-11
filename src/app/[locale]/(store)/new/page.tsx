import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, PageHeader } from "@/components/common/page-parts";
import { ProductListing, type RawSearchParams } from "@/components/shop/product-listing";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("newTitle"), description: t("newIntro"), alternates: localizedAlternates("/new", locale) };
}

export default async function NewPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pages");
  return (
    <Container>
      <PageHeader title={t("newTitle")} intro={t("newIntro")} />
      <ProductListing route={{ pathname: "/new" }} searchParams={await searchParams} fixed={{ sort: "newest" }} />
    </Container>
  );
}
