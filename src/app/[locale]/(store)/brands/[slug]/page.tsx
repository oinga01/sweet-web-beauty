import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Breadcrumbs, Container, PageHeader } from "@/components/common/page-parts";
import { ProductListing, type RawSearchParams } from "@/components/shop/product-listing";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getCatalogIndex } from "@/server/catalog";

type Props = { params: Promise<{ locale: Locale; slug: string }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const brand = (await getCatalogIndex()).brandsBySlug.get(slug);
  if (!brand) return {};
  return {
    title: brand.name,
    description: brand.description[locale],
    alternates: localizedAlternates({ pathname: "/brands/[slug]", params: { slug } }, locale),
  };
}

export default async function BrandPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, index] = await Promise.all([getTranslations(), getCatalogIndex()]);
  const brand = index.brandsBySlug.get(slug);
  if (!brand) notFound();

  return (
    <Container>
      <Breadcrumbs
        label={t("breadcrumbs.label")}
        items={[
          { label: t("breadcrumbs.home"), href: "/" },
          { label: t("nav.brands"), href: "/brands" },
          { label: brand.name },
        ]}
      />
      <PageHeader title={brand.name} intro={brand.description[locale]} />
      <ProductListing
        route={{ pathname: "/brands/[slug]", params: { slug } }}
        searchParams={await searchParams}
        fixed={{ brand: slug }}
        hide={["brand"]}
      />
    </Container>
  );
}
