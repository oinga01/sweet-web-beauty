import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { Link } from "@/i18n/navigation";
import { getStoreBranding } from "@/server/catalog";
import type { NavItem } from "./nav-items";
import { NewsletterForm } from "./newsletter-form";

export async function SiteFooter() {
  const [t, branding] = await Promise.all([getTranslations(), getStoreBranding()]);
  const columns: { title: string; links: NavItem[] }[] = [
    {
      title: t("footer.shop"),
      links: [
        { key: "shop", label: t("nav.shop"), href: "/shop" },
        { key: "new", label: t("nav.new"), href: "/new" },
        { key: "best", label: t("nav.bestSellers"), href: "/best-sellers" },
        { key: "promotions", label: t("nav.promotions"), href: "/promotions" },
        { key: "gift-sets", label: t("nav.giftSets"), href: "/gift-sets" },
        { key: "brands", label: t("nav.brands"), href: "/brands" },
      ],
    },
    {
      title: t("footer.help"),
      links: [
        { key: "faq", label: t("footer.faq"), href: "/faq" },
        { key: "shipping", label: t("footer.shipping"), href: "/shipping" },
        { key: "returns", label: t("footer.returns"), href: "/returns" },
        { key: "refunds", label: t("footer.refunds"), href: "/refunds" },
        { key: "contact", label: t("footer.contact"), href: "/contact" },
        { key: "about", label: t("footer.about"), href: "/about" },
      ],
    },
    {
      title: t("footer.legal"),
      links: [
        { key: "terms", label: t("footer.terms"), href: "/terms" },
        { key: "privacy", label: t("footer.privacy"), href: "/privacy" },
        { key: "cookies", label: t("footer.cookies"), href: "/cookies" },
        { key: "accessibility", label: t("footer.accessibility"), href: "/accessibility" },
      ],
    },
  ];

  return (
    <footer className="mt-24 border-t border-border bg-white/60">
      <div className="mx-auto grid max-w-7xl gap-12 px-6 py-16 lg:grid-cols-[1.2fr_2fr]">
        <div className="max-w-sm">
          <Logo src={branding.logoUrl} name={branding.storeName} />
          <h2 id="newsletter" className="mt-8 scroll-mt-24 text-2xl">
            {t("newsletter.title")}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">{t("newsletter.text")}</p>
          <div className="mt-5">
            <NewsletterForm />
          </div>
        </div>
        <div className="grid gap-10 sm:grid-cols-3">
          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="font-sans text-xs font-semibold tracking-[0.16em] text-cocoa uppercase">{column.title}</h2>
              <ul className="mt-4 space-y-3 text-sm">
                {column.links.map((link) => (
                  <li key={link.key}>
                    <Link href={link.href} className="text-muted-foreground transition-colors hover:text-rose-deep">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>{t("footer.rights", { year: new Date().getFullYear() })}</p>
          <p>{t("footer.pricesNote")}</p>
        </div>
      </div>
    </footer>
  );
}
