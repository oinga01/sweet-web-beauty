import { MessageSquareHeart, PackageCheck, RotateCcw, Truck } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Breadcrumbs, Container } from "@/components/common/page-parts";
import type { AppHref } from "@/components/layout/nav-items";
import { ProductCard, ProductGrid } from "@/components/product/product-card";
import { ProductGallery } from "@/components/product/product-gallery";
import { ProductPurchase, type PurchaseVariantView } from "@/components/product/product-purchase";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/primitives";
import { productCharacteristics, sectionsOf } from "@/lib/catalog/product-types";
import { MAX_QUANTITY_PER_LINE } from "@/lib/domain/quote";
import { formatMoney } from "@/lib/domain/money";
import { getPurchaseState } from "@/lib/domain/purchasability";
import { estimateDelivery, quoteShipping } from "@/lib/domain/shipping";
import { MARKET_CURRENCY, type Locale } from "@/lib/domain/types";
import { jsonLd, localizedAlternates } from "@/lib/seo";
import { getEnv } from "@/lib/env";
import { getCatalogIndex, getCommerceSettings, getStoreStatus } from "@/server/catalog";
import { getMarket } from "@/server/market";

type Props = { params: Promise<{ locale: Locale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = (await getCatalogIndex()).productsBySlug.get(slug);
  if (!product || product.status !== "published") return {};
  const realImages = product.images.filter((image) => !image.url.startsWith("demo:")).map((image) => image.url);
  return {
    title: product.seo.title?.[locale] ?? product.name[locale],
    description: product.seo.description?.[locale] ?? product.shortDescription[locale],
    alternates: localizedAlternates({ pathname: "/products/[slug]", params: { slug } }, locale),
    openGraph: realImages.length ? { images: realImages } : undefined,
    // Demo products must never be indexed.
    robots: product.isDemo ? { index: false, follow: false } : undefined,
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, index, market, store, settings] = await Promise.all([
    getTranslations(),
    getCatalogIndex(),
    getMarket(),
    getStoreStatus(),
    getCommerceSettings(),
  ]);
  const product = index.productsBySlug.get(slug);
  if (!product || product.status !== "published") notFound();

  const brand = index.brandsById.get(product.brandId);
  const currency = MARKET_CURRENCY[market];
  const category = product.primaryCategoryId ? index.categoriesById.get(product.primaryCategoryId) : undefined;

  const variants: PurchaseVariantView[] = product.variants.map((variant) => {
    const state = getPurchaseState(product, variant, brand, market, store);
    const price = variant.prices[market];
    return {
      id: variant.id,
      name: variant.name[locale],
      price: price === undefined ? null : formatMoney(price, currency, locale),
      sku: variant.sku,
      canAddToCart: state.canAddToCart,
      canBuyNow: state.canBuyNow,
      comingSoon: state.comingSoon,
      reasons: [...new Set([...state.productBlockers, ...state.storeBlockers])].map((b) => t(`purchase.${b}`)),
    };
  });

  // Delivery estimate: only when supplier processing AND carrier transit data exist.
  const firstVariant = product.variants[0];
  const cheapest = quoteShipping({
    zones: settings.shippingZones,
    country: market,
    region: null,
    weightGrams: firstVariant?.weightGrams ?? 0,
    merchandiseCents: 0,
  })[0];
  const estimate = firstVariant ? estimateDelivery([firstVariant.sourcing.processingDays], cheapest?.transitDays ?? null) : null;

  const related = product.relatedProductIds
    .map((id) => index.productsById.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.status === "published"))
    .slice(0, 4);
  const bundleContents = product.bundleItems
    .map((item) => ({ item, entry: index.variantsById.get(item.variantId) }))
    .filter((x) => x.entry);

  // The product type decides which sections the sheet uses (skin profile, INCI…);
  // empty sections are never shown.
  const productType = index.productTypesById.get(product.typeId);
  const sections = sectionsOf(productType);
  const characteristics = productCharacteristics(productType, product, locale, { yes: t("product.yes"), no: t("product.no") });
  const returnsNote =
    product.returnPolicyNote?.[locale] ||
    (productType?.returnsOpenedAllowed ? t("product.returnsOpenedAllowed") : t("product.returnsDefault"));

  const structuredData =
    !product.isDemo && getEnv().appEnv === "production"
      ? {
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.name[locale],
          description: product.shortDescription[locale],
          sku: firstVariant?.sku,
          brand: brand ? { "@type": "Brand", name: brand.name } : undefined,
          image: product.images.filter((i) => !i.url.startsWith("demo:")).map((i) => i.url),
          offers: product.variants
            .filter((v, i) => variants[i]?.canBuyNow && v.prices[market] !== undefined)
            .map((v) => ({
              "@type": "Offer",
              sku: v.sku,
              price: ((v.prices[market] ?? 0) / 100).toFixed(2),
              priceCurrency: currency,
              availability: "https://schema.org/InStock",
            })),
        }
      : null;

  const categoryHref = (s: string): AppHref => ({ pathname: "/categories/[slug]", params: { slug: s } });

  return (
    <Container>
      {structuredData ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      ) : null}
      <Breadcrumbs
        label={t("breadcrumbs.label")}
        items={[
          { label: t("breadcrumbs.home"), href: "/" },
          { label: t("product.breadcrumbShop"), href: "/shop" },
          ...(category ? [{ label: category.name[locale], href: categoryHref(category.slug) }] : []),
          { label: product.name[locale] },
        ]}
      />

      <div className="grid gap-10 py-8 lg:grid-cols-2 lg:gap-16">
        <ProductGallery images={product.images} locale={locale} productId={product.id} />

        <div className="animate-fade-up">
          <div className="flex flex-wrap items-center gap-2">
            {brand ? (
              <span className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">{brand.name}</span>
            ) : null}
            {product.isDemo ? <Badge variant="demo">{t("common.demoBadge")}</Badge> : null}
          </div>
          <h1 className="mt-2 text-4xl leading-tight text-cocoa sm:text-5xl">{product.name[locale]}</h1>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{product.shortDescription[locale]}</p>

          {sections.skinProfile && product.skinTypes.length > 0 ? (
            <div className="mt-5">
              <p className="text-xs font-semibold tracking-[0.14em] text-cocoa uppercase">{t("product.suitableFor")}</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {product.skinTypes.map((skin) => (
                  <li key={skin}>
                    <Badge variant="soft" className="normal-case tracking-normal">
                      {t(`skin.${skin}`)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-8">
            <ProductPurchase
              productName={product.name[locale]}
              variants={variants}
              currencyNote={t("product.priceCurrency", { currency })}
              maxQuantity={MAX_QUANTITY_PER_LINE}
            />
          </div>

          <ul className="mt-8 space-y-3 rounded-2xl bg-white/70 p-5 text-sm">
            <li className="flex gap-3">
              <Truck className="mt-0.5 size-4 shrink-0 text-rose-deep" aria-hidden="true" />
              <span>
                {estimate ? t("product.deliveryEstimate", { min: estimate.min, max: estimate.max }) : t("product.deliveryUnknown")}
              </span>
            </li>
            <li className="flex gap-3">
              <RotateCcw className="mt-0.5 size-4 shrink-0 text-rose-deep" aria-hidden="true" />
              <span>{returnsNote}</span>
            </li>
          </ul>

          {bundleContents.length > 0 ? (
            <div className="mt-8">
              <h2 className="flex items-center gap-2 font-sans text-xs font-semibold tracking-[0.14em] uppercase">
                <PackageCheck className="size-4 text-rose-deep" aria-hidden="true" />
                {t("product.bundleContents")}
              </h2>
              <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
                {bundleContents.map(({ item, entry }) => (
                  <li key={item.variantId}>
                    {item.quantity} × {entry!.product.name[locale]} — {entry!.variant.name[locale]}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Accordion type="multiple" defaultValue={["description"]} className="mt-8 border-t border-border">
            <AccordionItem value="description">
              <AccordionTrigger>{t("product.description")}</AccordionTrigger>
              <AccordionContent>{product.description[locale]}</AccordionContent>
            </AccordionItem>
            {characteristics.length > 0 ? (
              <AccordionItem value="characteristics">
                <AccordionTrigger>{t("product.characteristics")}</AccordionTrigger>
                <AccordionContent>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                    {characteristics.map((c) => (
                      <div key={c.key} className="contents">
                        <dt className="text-cocoa">{c.label}</dt>
                        <dd>{c.value}</dd>
                      </div>
                    ))}
                  </dl>
                </AccordionContent>
              </AccordionItem>
            ) : null}
            {sections.usage && product.howToUse[locale] ? (
              <AccordionItem value="how-to-use">
                <AccordionTrigger>{t("product.howToUse")}</AccordionTrigger>
                <AccordionContent>{product.howToUse[locale]}</AccordionContent>
              </AccordionItem>
            ) : null}
            {sections.ingredients && product.ingredients.length > 0 ? (
              <AccordionItem value="ingredients">
                <AccordionTrigger>{t("product.ingredients")}</AccordionTrigger>
                <AccordionContent>
                  <p lang="en">{product.ingredients.join(", ")}.</p>
                </AccordionContent>
              </AccordionItem>
            ) : null}
            {sections.warnings && product.warnings[locale] ? (
              <AccordionItem value="warnings">
                <AccordionTrigger>{t("product.warnings")}</AccordionTrigger>
                <AccordionContent>{product.warnings[locale]}</AccordionContent>
              </AccordionItem>
            ) : null}
            <AccordionItem value="details">
              <AccordionTrigger>{t("product.details")}</AccordionTrigger>
              <AccordionContent>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                  {product.countryOfOrigin ? (
                    <>
                      <dt className="text-cocoa">{t("product.countryOfOrigin")}</dt>
                      <dd>
                        {new Intl.DisplayNames([locale], { type: "region" }).of(product.countryOfOrigin) ?? product.countryOfOrigin}
                      </dd>
                    </>
                  ) : null}
                  {firstVariant?.barcode ? (
                    <>
                      <dt className="text-cocoa">{t("product.barcode")}</dt>
                      <dd>{firstVariant.barcode}</dd>
                    </>
                  ) : null}
                </dl>
                {product.regulatoryInfo[locale] ? <p className="mt-3">{product.regulatoryInfo[locale]}</p> : null}
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="delivery">
              <AccordionTrigger>{t("product.delivery")}</AccordionTrigger>
              <AccordionContent>
                <p>{estimate ? t("product.deliveryEstimate", { min: estimate.min, max: estimate.max }) : t("product.deliveryUnknown")}</p>
                <p className="mt-2">{t("product.crossBorder")}</p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>

      <section aria-labelledby="reviews" className="mt-12 rounded-3xl border border-border bg-white/70 p-8">
        <h2 id="reviews" className="flex items-center gap-3 text-3xl text-cocoa">
          <MessageSquareHeart className="size-6 text-rose-deep" aria-hidden="true" />
          {t("product.reviews")}
        </h2>
        <p className="mt-3 text-sm text-cocoa">{t("product.noReviews")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("product.reviewsPolicy")}</p>
      </section>

      {related.length > 0 ? (
        <section aria-labelledby="related" className="mt-16">
          <h2 id="related" className="text-3xl text-cocoa">
            {t("product.related")}
          </h2>
          <div className="mt-8">
            <ProductGrid>
              {related.map((item) => (
                <ProductCard
                  key={item.id}
                  product={item}
                  brand={index.brandsById.get(item.brandId)}
                  locale={locale}
                  market={market}
                  now={new Date()}
                />
              ))}
            </ProductGrid>
          </div>
        </section>
      ) : null}
    </Container>
  );
}
