import { ArrowRight, BadgeCheck, FlaskConical, MessageSquareHeart, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container } from "@/components/common/page-parts";
import { DemoVisual } from "@/components/product/demo-visual";
import { ProductCard, ProductGrid } from "@/components/product/product-card";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { queryProducts } from "@/lib/catalog/query";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getCatalogIndex } from "@/server/catalog";
import { getMarket } from "@/server/market";

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: localizedAlternates("/", locale) };
}

const TILE_VISUALS = ["dropper:rose", "pump:blush", "jar:sand", "set:rose"];

export default async function HomePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, index, market] = await Promise.all([getTranslations(), getCatalogIndex(), getMarket()]);
  const now = new Date();

  const topCategories = index.data.categories.filter((c) => c.parentId === null).sort((a, b) => a.position - b.position);
  const routinesRoot = index.categoriesBySlug.get("routines");
  const routineCategories = routinesRoot
    ? index.data.categories.filter((c) => c.parentId === routinesRoot.id).sort((a, b) => a.position - b.position)
    : [];
  const newest = queryProducts(index.data, { market, locale, sort: "newest", pageSize: 4 }).items;

  const commitments = [
    { icon: FlaskConical, title: t("home.commitment1Title"), text: t("home.commitment1Text") },
    { icon: BadgeCheck, title: t("home.commitment2Title"), text: t("home.commitment2Text") },
    { icon: Wallet, title: t("home.commitment3Title"), text: t("home.commitment3Text") },
    { icon: MessageSquareHeart, title: t("home.commitment4Title"), text: t("home.commitment4Text") },
  ];

  return (
    <>
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,var(--blush),transparent_60%)]" />
        <Container className="relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr] lg:py-24">
          <div className="animate-fade-up">
            <p className="text-xs font-semibold tracking-[0.24em] text-rose-deep uppercase">{t("home.eyebrow")}</p>
            <h1 className="mt-5 text-5xl leading-[1.05] text-cocoa sm:text-6xl lg:text-7xl">{t("home.title")}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">{t("home.text")}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/shop" className={buttonVariants({ size: "lg" })}>
                {t("home.cta")}
                <ArrowRight aria-hidden="true" />
              </Link>
              {routinesRoot ? (
                <Link
                  href={{ pathname: "/categories/[slug]", params: { slug: routinesRoot.slug } }}
                  className={buttonVariants({ size: "lg", variant: "outline" })}
                >
                  {t("home.secondaryCta")}
                </Link>
              ) : null}
            </div>
          </div>
          <div aria-hidden="true" className="relative mx-auto w-full max-w-md animate-fade-up [animation-delay:120ms] lg:max-w-none">
            <div className="relative aspect-[4/5] overflow-hidden rounded-t-[999px] rounded-b-[2.5rem] bg-gradient-to-b from-blush to-sand shadow-[0_40px_80px_-40px_rgba(52,43,43,0.35)]">
              <div className="absolute inset-x-[8%] bottom-[6%] grid grid-cols-3 items-end gap-3">
                <div className="aspect-[4/5] translate-y-2 overflow-hidden rounded-2xl shadow-lg">
                  <DemoVisual spec="demo:jar:cream" uid="hero-1" />
                </div>
                <div className="aspect-[4/6] overflow-hidden rounded-2xl shadow-xl">
                  <DemoVisual spec="demo:dropper:rose" uid="hero-2" />
                </div>
                <div className="aspect-[4/5] translate-y-4 overflow-hidden rounded-2xl shadow-lg">
                  <DemoVisual spec="demo:pump:blush" uid="hero-3" />
                </div>
              </div>
              <div className="absolute top-[14%] left-1/2 size-28 -translate-x-1/2 rounded-full border border-white/70" />
              <div className="absolute top-[18%] left-1/2 size-20 -translate-x-1/2 rounded-full bg-white/40 blur-md" />
            </div>
          </div>
        </Container>
      </section>

      {topCategories.length > 0 ? (
        <section aria-labelledby="home-categories" className="py-16">
          <Container>
            <h2 id="home-categories" className="text-3xl text-cocoa sm:text-4xl">
              {t("home.categoriesTitle")}
            </h2>
            <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {topCategories.map((category, i) => (
                <li key={category.id}>
                  <Link
                    href={{ pathname: "/categories/[slug]", params: { slug: category.slug } }}
                    className="group relative block aspect-[3/4] overflow-hidden rounded-3xl"
                  >
                    <DemoVisual
                      spec={`demo:${TILE_VISUALS[i % TILE_VISUALS.length]}`}
                      uid={`tile-${category.id}`}
                      className="transition-transform duration-700 group-hover:scale-105"
                    />
                    <span className="absolute inset-x-3 bottom-3 rounded-2xl bg-white/85 px-4 py-3 backdrop-blur">
                      <span className="block font-display text-xl text-cocoa">{category.name[locale]}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-rose-deep">
                        {t("common.seeAll")} <ArrowRight className="size-3" aria-hidden="true" />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      ) : null}

      {newest.length > 0 ? (
        <section aria-labelledby="home-new" className="py-16">
          <Container>
            <div className="flex items-end justify-between gap-4">
              <h2 id="home-new" className="text-3xl text-cocoa sm:text-4xl">
                {t("home.newTitle")}
              </h2>
              <Link href="/new" className="text-sm font-medium text-rose-deep underline-offset-4 hover:underline">
                {t("common.seeAll")}
              </Link>
            </div>
            <div className="mt-8">
              <ProductGrid>
                {newest.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    brand={index.brandsById.get(product.brandId)}
                    locale={locale}
                    market={market}
                    now={now}
                  />
                ))}
              </ProductGrid>
            </div>
          </Container>
        </section>
      ) : null}

      {routineCategories.length > 0 ? (
        <section aria-labelledby="home-routines" className="py-16">
          <Container>
            <div className="rounded-[2.5rem] bg-blush/60 px-6 py-12 sm:px-12">
              <h2 id="home-routines" className="text-3xl text-cocoa sm:text-4xl">
                {t("home.routinesTitle")}
              </h2>
              <p className="mt-3 max-w-2xl text-muted-foreground">{t("home.routinesText")}</p>
              <ul className="mt-8 flex flex-wrap gap-3">
                {routineCategories.map((category) => (
                  <li key={category.id}>
                    <Link
                      href={{ pathname: "/categories/[slug]", params: { slug: category.slug } }}
                      className="inline-flex rounded-full border border-cocoa/15 bg-white px-5 py-2.5 text-sm text-cocoa shadow-xs transition-all hover:-translate-y-0.5 hover:border-rose-deep hover:text-rose-deep"
                    >
                      {category.name[locale]}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </Container>
        </section>
      ) : null}

      <section aria-labelledby="home-commitments" className="py-16">
        <Container>
          <h2 id="home-commitments" className="text-3xl text-cocoa sm:text-4xl">
            {t("home.commitmentsTitle")}
          </h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {commitments.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-3xl border border-border bg-white/70 p-6">
                <span className="flex size-11 items-center justify-center rounded-full bg-blush text-rose-deep">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-xl text-cocoa">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
