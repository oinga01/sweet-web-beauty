// DEMONSTRATION SETTINGS — development, test and preview only.
// Illustrative shipping rates and tax collection so the cart can be tried out.
// Real values are configured by the owner (Admin → Settings) and validated
// against supplier and carrier data before launch.
import { DEFAULT_CANADIAN_TAX_RULES } from "../domain/default-tax-rules";
import type { ShippingZone } from "../domain/shipping";
import type { TaxRule } from "../domain/tax";

export const DEMO_SHIPPING_ZONES: ShippingZone[] = [
  {
    id: "demo-ca-north",
    country: "CA",
    regions: ["NT", "NU", "YT"],
    rates: [
      {
        id: "demo-ca-north-standard",
        name: { fr: "Standard (démo)", en: "Standard (demo)" },
        carrier: null,
        minWeightGrams: 0,
        maxWeightGrams: 10_000,
        amountCents: 1995,
        freeOverCents: null,
        transitDays: { min: 7, max: 14 },
      },
    ],
  },
  {
    id: "demo-ca",
    country: "CA",
    regions: null,
    rates: [
      {
        id: "demo-ca-standard",
        name: { fr: "Standard (démo)", en: "Standard (demo)" },
        carrier: null,
        minWeightGrams: 0,
        maxWeightGrams: 10_000,
        amountCents: 995,
        freeOverCents: 7500,
        transitDays: { min: 3, max: 8 },
      },
      {
        id: "demo-ca-express",
        name: { fr: "Express (démo)", en: "Express (demo)" },
        carrier: null,
        minWeightGrams: 0,
        maxWeightGrams: 10_000,
        amountCents: 1995,
        freeOverCents: null,
        transitDays: { min: 1, max: 3 },
      },
    ],
  },
  {
    id: "demo-us",
    country: "US",
    regions: null,
    rates: [
      {
        id: "demo-us-standard",
        name: { fr: "Standard (démo)", en: "Standard (demo)" },
        carrier: null,
        minWeightGrams: 0,
        maxWeightGrams: 10_000,
        amountCents: 995,
        freeOverCents: 6000,
        transitDays: { min: 4, max: 9 },
      },
      {
        id: "demo-us-express",
        name: { fr: "Express (démo)", en: "Express (demo)" },
        carrier: null,
        minWeightGrams: 0,
        maxWeightGrams: 10_000,
        amountCents: 2495,
        freeOverCents: null,
        transitDays: { min: 2, max: 4 },
      },
    ],
  },
];

/** Demo: GST/HST and QST collected to illustrate the calculation; PST not collected. */
export const DEMO_TAX_RULES: TaxRule[] = DEFAULT_CANADIAN_TAX_RULES.map((rule) => ({
  ...rule,
  collected: rule.type === "GST" || rule.type === "HST" || rule.type === "QST",
}));
