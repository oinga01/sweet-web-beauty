import type { MetadataRoute } from "next";
import type { AppHref } from "@/components/layout/nav-items";
import { getPathname } from "@/i18n/navigation";
import { getEnv } from "@/lib/env";
import { getCatalogIndex } from "@/server/catalog";

export const dynamic = "force-dynamic";

const STATIC_ROUTES = [
  "/",
  "/shop",
  "/new",
  "/best-sellers",
  "/promotions",
  "/gift-sets",
  "/brands",
  "/about",
  "/contact",
  "/faq",
  "/shipping",
  "/returns",
  "/refunds",
  "/terms",
  "/privacy",
  "/cookies",
  "/accessibility",
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const env = getEnv();
  const index = await getCatalogIndex();
  const entry = (href: AppHref, lastModified?: string): MetadataRoute.Sitemap[number] => ({
    url: `${env.siteUrl}${getPathname({ locale: "fr", href })}`,
    lastModified,
    alternates: {
      languages: {
        fr: `${env.siteUrl}${getPathname({ locale: "fr", href })}`,
        en: `${env.siteUrl}${getPathname({ locale: "en", href })}`,
      },
    },
  });

  return [
    ...STATIC_ROUTES.map((route) => entry(route)),
    ...index.data.categories.map((c) => entry({ pathname: "/categories/[slug]", params: { slug: c.slug } })),
    ...index.data.brands.map((b) => entry({ pathname: "/brands/[slug]", params: { slug: b.slug } })),
    // Demo products are never listed.
    ...index.data.products
      .filter((p) => p.status === "published" && !p.isDemo)
      .map((p) => entry({ pathname: "/products/[slug]", params: { slug: p.slug } }, p.publishedAt)),
  ];
}
