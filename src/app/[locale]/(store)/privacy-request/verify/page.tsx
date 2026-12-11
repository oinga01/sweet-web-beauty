import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrivacyVerifyForm } from "@/components/account/privacy-forms";
import { Container, EmptyState } from "@/components/common/page-parts";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { verifyLink } from "@/server/email/links";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "privacyRequest" });
  return { title: t("verifyTitle"), robots: { index: false, follow: false } };
}

export default async function PrivacyVerifyPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, query] = await Promise.all([getTranslations("privacyRequest"), searchParams]);
  const value = (key: string) => (typeof query[key] === "string" ? (query[key] as string).slice(0, 200) : "");
  const link = { id: value("id"), exp: value("exp") || undefined, sig: value("sig") };
  const secret = getEnv().email.linkSecret;
  const valid = Boolean(secret) && verifyLink(secret!, "privacy_verify", link);
  return (
    <Container>
      <EmptyState
        icon={<ShieldCheck aria-hidden="true" />}
        title={t("verifyTitle")}
        text={valid ? t("verifyText") : t("invalidLink")}
        action={valid ? <PrivacyVerifyForm params={link} /> : undefined}
      />
    </Container>
  );
}
