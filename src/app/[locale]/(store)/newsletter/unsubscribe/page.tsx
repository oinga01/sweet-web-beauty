import { MailX } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container, EmptyState } from "@/components/common/page-parts";
import { NewsletterLinkForm } from "@/components/layout/newsletter-link-form";
import type { Locale } from "@/lib/domain/types";
import { getEnv } from "@/lib/env";
import { unsubscribeFromNewsletter } from "@/server/actions/newsletter";
import { verifyLink } from "@/server/email/links";

type Props = { params: Promise<{ locale: Locale }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "newsletterLinks" });
  return { title: t("unsubscribe.title"), robots: { index: false, follow: false } };
}

export default async function NewsletterUnsubscribePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, query] = await Promise.all([getTranslations({ locale, namespace: "newsletterLinks" }), searchParams]);
  const value = (key: string) => (typeof query[key] === "string" ? (query[key] as string).slice(0, 200) : "");
  const link = { id: value("id"), exp: value("exp") || undefined, sig: value("sig") };
  const secret = getEnv().email.linkSecret;
  const valid = Boolean(secret) && verifyLink(secret!, "newsletter_unsubscribe", link);

  return (
    <Container>
      <EmptyState
        icon={<MailX aria-hidden="true" />}
        title={t("unsubscribe.title")}
        text={valid ? t("unsubscribe.text") : t("invalidLink")}
        action={valid ? <NewsletterLinkForm action={unsubscribeFromNewsletter} params={link} kind="unsubscribe" /> : undefined}
      />
    </Container>
  );
}
