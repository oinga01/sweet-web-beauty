import type { DayRange, Localized, Market } from "./types";

export interface ShippingRate {
  id: string;
  name: Localized;
  carrier: string | null;
  minWeightGrams: number;
  /** Exclusive upper bound; null = no limit. */
  maxWeightGrams: number | null;
  amountCents: number;
  /** Free when merchandise (after discounts) reaches this amount. */
  freeOverCents: number | null;
  /** Carrier transit time; null when no reliable data exists. */
  transitDays: DayRange | null;
}

export interface ShippingZone {
  id: string;
  country: Market;
  /** Province/state codes, or null for the whole country. */
  regions: string[] | null;
  rates: ShippingRate[];
}

export interface ShippingOption {
  rateId: string;
  name: Localized;
  carrier: string | null;
  amountCents: number;
  isFree: boolean;
  transitDays: DayRange | null;
}

/** The most specific active zone for a destination (explicit region list wins over country-wide). */
export function findShippingZone(zones: ShippingZone[], country: Market, region: string | null): ShippingZone | null {
  const inCountry = zones.filter((zone) => zone.country === country);
  if (region) {
    const specific = inCountry.find((zone) => zone.regions?.includes(region));
    if (specific) return specific;
  }
  return inCountry.find((zone) => zone.regions === null) ?? null;
}

export interface ShippingQuoteInput {
  zones: ShippingZone[];
  country: Market;
  region: string | null;
  weightGrams: number;
  merchandiseCents: number;
  freeShipping?: boolean;
}

export function quoteShipping(input: ShippingQuoteInput): ShippingOption[] {
  const zone = findShippingZone(input.zones, input.country, input.region);
  if (!zone) return [];
  return zone.rates
    .filter(
      (rate) =>
        input.weightGrams >= rate.minWeightGrams &&
        (rate.maxWeightGrams === null || input.weightGrams < rate.maxWeightGrams),
    )
    .map((rate) => {
      const isFree =
        Boolean(input.freeShipping) || (rate.freeOverCents !== null && input.merchandiseCents >= rate.freeOverCents);
      return {
        rateId: rate.id,
        name: rate.name,
        carrier: rate.carrier,
        amountCents: isFree ? 0 : rate.amountCents,
        isFree,
        transitDays: rate.transitDays,
      };
    })
    .sort((a, b) => a.amountCents - b.amountCents || (a.transitDays?.max ?? 99) - (b.transitDays?.max ?? 99));
}

/**
 * Delivery estimate = supplier processing + carrier transit. Returns null as soon as
 * one piece of data is missing: we never promise a delay we cannot back up.
 */
export function estimateDelivery(processing: (DayRange | null)[], transit: DayRange | null): DayRange | null {
  if (!transit || processing.length === 0 || processing.some((p) => p === null)) return null;
  const known = processing as DayRange[];
  const slowest = known.reduce((acc, p) => ({ min: Math.max(acc.min, p.min), max: Math.max(acc.max, p.max) }));
  return { min: slowest.min + transit.min, max: slowest.max + transit.max };
}
