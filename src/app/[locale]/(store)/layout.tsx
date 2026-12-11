import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { DemoBanner } from "@/components/common/page-parts";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { getStoreBranding, getStoreStatus } from "@/server/catalog";

/** Storefront chrome: demo banner, « Ouverture prochaine », announcement set in the admin, header, footer. */
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const [t, locale, branding, status] = await Promise.all([
    getTranslations(),
    getLocale() as Promise<Locale>,
    getStoreBranding(),
    // Cosmetic: if the settings cannot be read, sales are closed by default.
    getStoreStatus().catch(() => null),
  ]);
  const announcement = branding.announcement[locale];
  const comingSoon = !status?.maintenance && !status?.salesEnabled;
  return (
    <>
      {getEnv().demoMode ? <DemoBanner text={t("demo.banner")} /> : null}
      {comingSoon ? (
        <div className="border-b border-rose/30 bg-blush px-4 py-2 text-center text-xs tracking-wide text-cocoa sm:text-sm">
          <p>
            <strong className="font-semibold">{t("comingSoon.title")}</strong> — {t("comingSoon.text")}{" "}
            <a href="#newsletter" className="font-medium underline underline-offset-2">
              {t("comingSoon.notify")}
            </a>
          </p>
        </div>
      ) : null}
      {announcement ? (
        <div className="bg-cocoa px-4 py-2 text-center text-xs tracking-wide text-white sm:text-sm">
          <p>{announcement}</p>
        </div>
      ) : null}
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
