import { Scale } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/primitives";
import { INFO_PAGES, type InfoPageId } from "@/content/info-pages";
import type { Locale } from "@/lib/domain/types";
import { localizedAlternates } from "@/lib/seo";
import { Container, PageHeader } from "./page-parts";

const ROUTES = {
  about: "/about",
  contact: "/contact",
  faq: "/faq",
  shipping: "/shipping",
  returns: "/returns",
  refunds: "/refunds",
  terms: "/terms",
  privacy: "/privacy",
  cookies: "/cookies",
  accessibility: "/accessibility",
} as const satisfies Record<InfoPageId, string>;

export function infoPageMetadata(id: InfoPageId, locale: Locale): Metadata {
  const page = INFO_PAGES[id];
  return { title: page.title[locale], description: page.intro[locale], alternates: localizedAlternates(ROUTES[id], locale) };
}

export async function InfoPage({ id, locale, children }: { id: InfoPageId; locale: Locale; children?: ReactNode }) {
  const t = await getTranslations("info");
  const page = INFO_PAGES[id];
  const hasPlaceholders = page.sections.some((section) => section.paragraphs[locale].some((p) => p.includes("[")));

  return (
    <Container className="max-w-3xl">
      <PageHeader title={page.title[locale]} intro={page.intro[locale]} />
      {page.legalTemplate || hasPlaceholders ? (
        <Alert tone="warning" className="mb-10">
          <Scale aria-hidden="true" />
          <div>
            {page.legalTemplate ? <p>{t("legalTemplate")}</p> : null}
            {hasPlaceholders ? <p>{t("placeholderNote")}</p> : null}
          </div>
        </Alert>
      ) : null}
      <div className="space-y-10">
        {page.sections.map((section) => (
          <section key={section.heading.fr}>
            <h2 className="text-2xl text-cocoa">{section.heading[locale]}</h2>
            {section.paragraphs[locale].map((paragraph) => (
              <p key={paragraph} className="mt-3 leading-relaxed text-muted-foreground">
                {paragraph}
              </p>
            ))}
          </section>
        ))}
      </div>
      {children ? <div className="mt-14">{children}</div> : null}
    </Container>
  );
}
