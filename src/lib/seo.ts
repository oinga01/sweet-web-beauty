import type { Metadata } from "next";
import type { AppHref } from "@/components/layout/nav-items";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/lib/domain/types";

/** Canonical URL + hreflang alternates for a localized route. */
export function localizedAlternates(href: AppHref, locale: Locale): NonNullable<Metadata["alternates"]> {
  const fr = getPathname({ locale: "fr", href });
  const en = getPathname({ locale: "en", href });
  return {
    canonical: locale === "fr" ? fr : en,
    languages: { fr, en, "x-default": fr },
  };
}

/** Serializes JSON-LD safely inside a <script> tag. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
