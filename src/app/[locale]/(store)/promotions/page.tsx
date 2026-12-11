import { Tag } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, EmptyState, PageHeader } from "@/components/common/page-parts";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { getCommerceSettings } from "@/server/catalog";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pages" });
  return {
    title: t("promotionsTitle"),
    description: t("promotionsIntro"),
    alternates: localizedAlternates("/promotions", locale),
  };
}

export default async function PromotionsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, settings] = await Promise.all([getTranslations(), getCommerceSettings()]);
  const now = new Date();
  // Only real, active, automatic promotions are listed — with their dates.
  const current = settings.promotions.filter(
    (p) => p.active && p.code === null && new Date(p.startsAt) <= now && (!p.endsAt || new Date(p.endsAt) > now),
  );
  const dateFormat = new Intl.DateTimeFormat(locale === "fr" ? "fr-CA" : "en-CA", { dateStyle: "long" });

  return (
    <Container>
      <PageHeader title={t("pages.promotionsTitle")} intro={t("pages.promotionsIntro")} />
      {current.length === 0 ? (
        <EmptyState
          icon={<Tag aria-hidden="true" />}
          title={t("pages.promotionsEmpty")}
          text={t("pages.promotionsEmptyHint")}
          action={
            <Link href="/shop" className={buttonVariants()}>
              {t("home.cta")}
            </Link>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {current.map((promotion) => (
            <li key={promotion.id} className="rounded-3xl border border-border bg-white p-6">
              <h2 className="text-2xl">{promotion.label[locale]}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {dateFormat.format(new Date(promotion.startsAt))}
                {promotion.endsAt ? ` — ${dateFormat.format(new Date(promotion.endsAt))}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
