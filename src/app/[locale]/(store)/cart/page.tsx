import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CartView } from "@/components/cart/cart-view";
import { Container, PageHeader } from "@/components/common/page-parts";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { localizedAlternates } from "@/lib/seo";
import { getMarket } from "@/server/market";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "cart" });
  return { title: t("title"), alternates: localizedAlternates("/cart", locale), robots: { index: false, follow: false } };
}

export default async function CartPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, market] = await Promise.all([getTranslations("cart"), getMarket()]);
  return (
    <Container>
      <PageHeader title={t("title")} />
      <CartView market={market} demoMode={getEnv().demoMode} testCheckout={getEnv().payments.testCheckout} />
    </Container>
  );
}
