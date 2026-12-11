import { Store } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, EmptyState, PageHeader } from "@/components/common/page-parts";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getCatalogIndex } from "@/server/catalog";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("brandsTitle"), description: t("brandsIntro"), alternates: localizedAlternates("/brands", locale) };
}

export default async function BrandsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, index] = await Promise.all([getTranslations("pages"), getCatalogIndex()]);
  const brands = [...index.data.brands].sort((a, b) => a.name.localeCompare(b.name, locale));
  const counts = new Map<string, number>();
  for (const product of index.data.products) counts.set(product.brandId, (counts.get(product.brandId) ?? 0) + 1);

  return (
    <Container>
      <PageHeader title={t("brandsTitle")} intro={t("brandsIntro")} />
      {brands.length === 0 ? (
        <EmptyState icon={<Store aria-hidden="true" />} title={t("brandsEmpty")} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {brands.map((brand) => (
            <li key={brand.id}>
              <Link
                href={{ pathname: "/brands/[slug]", params: { slug: brand.slug } }}
                className="block h-full rounded-3xl border border-border bg-white p-6 transition-all hover:-translate-y-0.5 hover:border-rose/60 hover:shadow-md"
              >
                <h2 className="text-2xl text-cocoa">{brand.name}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{brand.description[locale]}</p>
                <p className="mt-4 text-xs font-semibold tracking-[0.14em] text-rose-deep uppercase">
                  {counts.get(brand.id) ?? 0} ·{" "}
                  {t("brandProducts")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
