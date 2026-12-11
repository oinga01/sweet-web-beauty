import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { Container, EmptyState, PageHeader } from "@/components/common/page-parts";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getStoreBlockers } from "@/lib/domain/purchasability";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { getStoreStatus } from "@/server/catalog";
import { getMarket } from "@/server/market";

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "checkout" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

const text = (value: string | string[] | undefined) => (typeof value === "string" ? value.slice(0, 100) : "");

// The order is created on the server from its own quote, then the customer pays
// on Stripe's secure page. While the store is closed, nothing is ever asked.
export default async function CheckoutPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, store, market, query] = await Promise.all([getTranslations(), getStoreStatus(), getMarket(), searchParams]);
  const env = getEnv();
  const blockers = getStoreBlockers(store);
  const ready = blockers.length === 0 && env.payments.mode !== "disabled" && env.supabase.serviceConfigured;

  if (!ready) {
    const reasons = blockers.length ? blockers : (["payments_disabled"] as const);
    return (
      <Container>
        <PageHeader title={t("checkout.title")} />
        <EmptyState
          icon={<Lock aria-hidden="true" />}
          title={t("checkout.closedTitle")}
          text={t("checkout.closedText")}
          action={
            <div className="flex flex-col items-center gap-4">
              <ul className="space-y-1 text-sm text-muted-foreground">
                {reasons.map((blocker) => (
                  <li key={blocker}>{t(`purchase.${blocker}`)}</li>
                ))}
              </ul>
              <Link href="/cart" className={buttonVariants({ variant: "outline" })}>
                {t("checkout.backToCart")}
              </Link>
            </div>
          }
        />
      </Container>
    );
  }

  return (
    <Container>
      <PageHeader title={t("checkout.title")} />
      <CheckoutForm
        market={market}
        testMode={env.payments.mode === "test"}
        cancelled={query.annule === "1"}
        initialRegion={text(query.region).toUpperCase()}
        initialCode={text(query.code)}
        initialRate={text(query.rate)}
      />
    </Container>
  );
}
