import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Breadcrumbs, Container, PageHeader } from "@/components/common/page-parts";
import type { AppHref } from "@/components/layout/nav-items";
import { ProductListing, type RawSearchParams } from "@/components/shop/product-listing";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getCatalogIndex } from "@/server/catalog";

type Props = { params: Promise<{ locale: Locale; slug: string }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const category = (await getCatalogIndex()).categoriesBySlug.get(slug);
  if (!category) return {};
  return {
    title: category.name[locale],
    description: category.description[locale] || undefined,
    alternates: localizedAlternates({ pathname: "/categories/[slug]", params: { slug } }, locale),
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, index] = await Promise.all([getTranslations(), getCatalogIndex()]);
  const category = index.categoriesBySlug.get(slug);
  if (!category) notFound();

  const parent = category.parentId ? index.categoriesById.get(category.parentId) : undefined;
  const children = index.data.categories
    .filter((c) => c.parentId === category.id)
    .sort((a, b) => a.position - b.position);
  const categoryHref = (s: string): AppHref => ({ pathname: "/categories/[slug]", params: { slug: s } });

  return (
    <Container>
      <Breadcrumbs
        label={t("breadcrumbs.label")}
        items={[
          { label: t("breadcrumbs.home"), href: "/" },
          { label: t("nav.shop"), href: "/shop" },
          ...(parent ? [{ label: parent.name[locale], href: categoryHref(parent.slug) }] : []),
          { label: category.name[locale] },
        ]}
      />
      <PageHeader title={category.name[locale]} intro={category.description[locale] || undefined}>
        {children.length > 0 ? (
          <ul className="mt-6 flex flex-wrap gap-2">
            {children.map((child) => (
              <li key={child.id}>
                <Link
                  href={categoryHref(child.slug)}
                  className="inline-flex rounded-full border border-cocoa/15 bg-white px-4 py-2 text-sm transition-colors hover:border-rose-deep hover:text-rose-deep"
                >
                  {child.name[locale]}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </PageHeader>
      <ProductListing
        route={{ pathname: "/categories/[slug]", params: { slug } }}
        searchParams={await searchParams}
        fixed={{ category: slug }}
        hide={["category"]}
      />
    </Container>
  );
}
