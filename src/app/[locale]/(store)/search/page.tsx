import { Search } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, EmptyState, PageHeader } from "@/components/common/page-parts";
import { ProductListing, type RawSearchParams } from "@/components/shop/product-listing";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "search" });
  // Search result pages are not meant to be indexed.
  return { title: t("title"), alternates: localizedAlternates("/search", locale), robots: { index: false, follow: true } };
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("search");
  const query = await searchParams;
  const q = (Array.isArray(query.q) ? query.q[0] : query.q)?.trim().slice(0, 100) ?? "";

  return (
    <Container>
      <PageHeader title={t("title")}>
        <form method="get" action={getPathname({ locale, href: "/search" })} role="search" className="mt-6 flex max-w-xl gap-2">
          <label htmlFor="search-page-input" className="sr-only">
            {t("label")}
          </label>
          <Input id="search-page-input" type="search" name="q" defaultValue={q} placeholder={t("placeholder")} maxLength={100} />
          <button type="submit" className={buttonVariants()}>
            {t("submit")}
          </button>
        </form>
      </PageHeader>
      {q.length < 2 ? (
        <EmptyState icon={<Search aria-hidden="true" />} title={t("prompt")} text={t("promptHint")} />
      ) : (
        <ProductListing route={{ pathname: "/search" }} searchParams={query} />
      )}
    </Container>
  );
}
