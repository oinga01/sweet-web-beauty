import { UserRound } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { getCatalogIndex, getStoreBranding } from "@/server/catalog";
import { getMarket } from "@/server/market";
import { CartButton } from "./cart-button";
import { MobileNav } from "./mobile-nav";
import type { NavItem } from "./nav-items";
import { LocaleSwitcher, MarketSwitcher } from "./preference-switchers";
import { SearchDialog } from "./search-dialog";

export async function SiteHeader() {
  const [t, locale, index, market, branding] = await Promise.all([
    getTranslations(),
    getLocale() as Promise<Locale>,
    getCatalogIndex(),
    getMarket(),
    getStoreBranding(),
  ]);

  const topCategories = index.data.categories
    .filter((category) => category.parentId === null && category.slug !== "coffrets")
    .sort((a, b) => a.position - b.position);

  const items: NavItem[] = [
    { key: "shop", label: t("nav.shop"), href: "/shop" },
    ...topCategories.map((category) => ({
      key: category.id,
      label: category.name[locale],
      href: { pathname: "/categories/[slug]" as const, params: { slug: category.slug } },
    })),
    { key: "gift-sets", label: t("nav.giftSets"), href: "/gift-sets" },
    { key: "new", label: t("nav.new"), href: "/new" },
    { key: "brands", label: t("nav.brands"), href: "/brands" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-cream/90 backdrop-blur-md">
      <div className="hidden bg-blush/70 sm:block">
        <div className="mx-auto flex h-10 max-w-7xl items-center justify-between px-6 text-xs text-cocoa">
          <p>{t("header.shippingNote")}</p>
          <div className="flex items-center gap-4">
            <MarketSwitcher market={market} id="market-desktop" />
            <LocaleSwitcher />
          </div>
        </div>
      </div>
      <div className="mx-auto flex h-18 max-w-7xl items-center gap-2 px-3 sm:px-6">
        <MobileNav items={items} market={market} />
        <Link href="/" className="mr-auto shrink-0 rounded-lg xl:mr-10" aria-label={t("meta.siteName")}>
          <Logo src={branding.logoUrl} name={branding.storeName} className="origin-left scale-90 sm:scale-100" />
        </Link>
        <nav aria-label={t("nav.mainLabel")} className="mr-auto hidden xl:block">
          <ul className="flex items-center gap-6 text-sm tracking-wide whitespace-nowrap text-cocoa">
            {items.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="relative py-2 transition-colors after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:origin-left after:scale-x-0 after:bg-rose-deep after:transition-transform hover:text-rose-deep hover:after:scale-x-100"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <SearchDialog />
        <Link
          href="/account"
          aria-label={t("header.account")}
          className="inline-flex size-11 items-center justify-center rounded-full text-cocoa transition-colors hover:bg-blush/70"
        >
          <UserRound className="size-5" aria-hidden="true" />
        </Link>
        <CartButton />
      </div>
    </header>
  );
}
