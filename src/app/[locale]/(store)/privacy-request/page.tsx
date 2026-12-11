import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrivacyRequestForm } from "@/components/account/privacy-forms";
import { Container, PageHeader } from "@/components/common/page-parts";
import type { Locale } from "@/lib/domain/types";
import { getCurrentUser } from "@/server/auth";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "privacyRequest" });
  return { title: t("title"), robots: { index: false, follow: true } };
}

export default async function PrivacyRequestPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, user] = await Promise.all([getTranslations("privacyRequest"), getCurrentUser()]);
  return (
    <Container className="max-w-2xl">
      <PageHeader title={t("title")} intro={t("intro")} />
      <div className="rounded-3xl border border-border bg-white p-6">
        <PrivacyRequestForm defaultEmail={user?.email ?? ""} />
      </div>
    </Container>
  );
}
