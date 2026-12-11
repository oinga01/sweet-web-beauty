import { CheckCircle2, Clock, HelpCircle } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClearCartOnPaid, RefreshWhilePending } from "@/components/checkout/after-payment";
import { Container, EmptyState } from "@/components/common/page-parts";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/domain/money";
import type { Locale } from "@/lib/domain/types";
import { confirmCheckoutReturn } from "@/server/payments/confirmation";

type Props = {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "checkout" });
  return { title: t("successTitle"), robots: { index: false, follow: false } };
}

export default async function CheckoutSuccessPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const [t, result] = await Promise.all([
    getTranslations({ locale, namespace: "checkout" }),
    confirmCheckoutReturn(typeof query.session_id === "string" ? query.session_id : null),
  ]);

  const actions = (
    <div className="flex flex-wrap justify-center gap-3">
      <Link href="/shop" className={buttonVariants()}>
        {t("successContinue")}
      </Link>
      <Link href="/contact" className={buttonVariants({ variant: "outline" })}>
        {t("successContact")}
      </Link>
    </div>
  );

  if (result.kind === "paid") {
    return (
      <Container>
        <ClearCartOnPaid />
        <EmptyState
          icon={<CheckCircle2 aria-hidden="true" />}
          title={t("successTitle")}
          text={[
            t("successPaid", { number: result.orderNumber }),
            t("successAmount", { amount: formatMoney(result.totalCents, result.currency, locale) }),
            t("successEmail", { email: result.maskedEmail }),
            t("successNext"),
            result.test ? t("successTest") : "",
          ]
            .filter(Boolean)
            .join(" ")}
          action={actions}
        />
      </Container>
    );
  }

  if (result.kind === "pending") {
    return (
      <Container>
        <RefreshWhilePending />
        <EmptyState icon={<Clock aria-hidden="true" />} title={t("successPendingTitle")} text={t("successPending", { number: result.orderNumber })} action={actions} />
      </Container>
    );
  }

  return (
    <Container>
      <EmptyState icon={<HelpCircle aria-hidden="true" />} title={t("successUnknownTitle")} text={t("successUnknown")} action={actions} />
    </Container>
  );
}
