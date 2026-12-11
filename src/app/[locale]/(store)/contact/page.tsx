import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ContactForm } from "@/components/account/support-forms";
import { InfoPage, infoPageMetadata } from "@/components/common/info-page";
import type { Locale } from "@/lib/domain/types";
import { getCurrentUser } from "@/server/auth";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return infoPageMetadata("contact", (await params).locale);
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, user] = await Promise.all([getTranslations("contactForm"), getCurrentUser()]);
  return (
    <InfoPage id="contact" locale={locale}>
      <section aria-labelledby="contact-form-title" className="rounded-3xl border border-border bg-white p-6">
        <h2 id="contact-form-title" className="text-2xl text-cocoa">
          {t("title")}
        </h2>
        <p className="mt-1 mb-6 text-sm text-muted-foreground">{t("intro")}</p>
        <ContactForm defaultEmail={user?.email ?? ""} />
      </section>
    </InfoPage>
  );
}
