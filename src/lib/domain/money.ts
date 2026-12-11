import type { Currency, Locale } from "./types";

/** Rounds `amountCents × ratePpm / 1 000 000` half-up, using integer arithmetic only. */
export function applyRatePpm(amountCents: number, ratePpm: number): number {
  assertCents(amountCents);
  if (!Number.isInteger(ratePpm) || ratePpm < 0) throw new RangeError(`invalid rate: ${ratePpm}`);
  return Math.floor((amountCents * ratePpm + 500_000) / 1_000_000);
}

/** Rounds `amountCents × basisPoints / 10 000` half-up. */
export function applyBasisPoints(amountCents: number, basisPoints: number): number {
  assertCents(amountCents);
  if (!Number.isInteger(basisPoints) || basisPoints < 0) throw new RangeError(`invalid basis points: ${basisPoints}`);
  return Math.floor((amountCents * basisPoints + 5_000) / 10_000);
}

export function assertCents(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`amounts must be non-negative integer cents, got ${value}`);
  }
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amountCents: number, currency: Currency, locale: Locale): string {
  const intlLocale = locale === "fr" ? "fr-CA" : currency === "USD" ? "en-US" : "en-CA";
  const key = `${intlLocale}:${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    // "symbol" keeps USD unambiguous in French ("19,00 $ US") while CAD stays "$".
    formatter = new Intl.NumberFormat(intlLocale, { style: "currency", currency, currencyDisplay: "symbol" });
    formatters.set(key, formatter);
  }
  return formatter.format(amountCents / 100);
}

/**
 * ISO code to show after a formatted total ("38,36 $ CAD", "$27.95 USD"), or null when the
 * formatted amount already names the currency ("27,95 $ US" in French): never "27,95 $ US USD".
 */
export function currencyCodeSuffix(formatted: string, currency: Currency): Currency | null {
  return /(^|[^A-Za-z])(US|USD|CA|CAD)([^A-Za-z]|$)/.test(formatted) ? null : currency;
}

/** Formats a rate expressed in parts per million (99 750 → "9,975 %"). */
export function formatRatePpm(ratePpm: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA", {
    style: "percent",
    maximumFractionDigits: 3,
  }).format(ratePpm / 1_000_000);
}
