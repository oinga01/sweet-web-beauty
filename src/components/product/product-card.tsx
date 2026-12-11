import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { hasMultiplePrices, isInStock, isNewProduct, minPriceCents } from "@/lib/catalog/query";
import { formatMoney } from "@/lib/domain/money";
import { MARKET_CURRENCY, type Brand, type Locale, type Market, type Product } from "@/lib/domain/types";
import { ProductMedia } from "./product-media";

export async function ProductCard({
  product,
  brand,
  locale,
  market,
  now,
  priority = false,
}: {
  product: Product;
  brand: Brand | undefined;
  locale: Locale;
  market: Market;
  now: Date;
  priority?: boolean;
}) {
  const t = await getTranslations("common");
  const price = minPriceCents(product, market);
  const formatted = price === null ? null : formatMoney(price, MARKET_CURRENCY[market], locale);
  const inStock = isInStock(product, market);

  return (
    <article className="group relative flex flex-col">
      {/* Image link duplicates the title link: hidden from assistive tech and the tab order. */}
      <Link
        href={{ pathname: "/products/[slug]", params: { slug: product.slug } }}
        className="block overflow-hidden rounded-2xl"
        aria-hidden="true"
        tabIndex={-1}
      >
        <ProductMedia
          image={product.images[0]}
          locale={locale}
          uid={`card-${product.id}`}
          demoLabel={t("demoImage")}
          priority={priority}
          className="aspect-[4/5] rounded-2xl transition-transform duration-500 ease-out group-hover:scale-[1.02]"
        />
      </Link>
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
        {product.isDemo ? <Badge variant="demo">{t("demoBadge")}</Badge> : null}
        {isNewProduct(product, now) ? <Badge variant="outline">{t("new")}</Badge> : null}
        {!inStock ? <Badge variant="muted">{t("unavailable")}</Badge> : null}
      </div>
      <div className="mt-4 flex flex-1 flex-col">
        {brand ? <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{brand.name}</p> : null}
        <h3 className="mt-1 font-display text-xl leading-snug text-cocoa">
          <Link href={{ pathname: "/products/[slug]", params: { slug: product.slug } }} className="hover:text-rose-deep">
            {product.name[locale]}
          </Link>
        </h3>
        {formatted ? (
          <p className="mt-auto pt-2 text-sm text-cocoa">
            {hasMultiplePrices(product, market) ? t("fromPrice", { price: formatted }) : formatted}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function ProductGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-3 xl:grid-cols-4">{children}</div>;
}
