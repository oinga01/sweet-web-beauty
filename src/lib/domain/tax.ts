import { applyRatePpm } from "./money";
import type { Localized, Market } from "./types";

export type TaxType = "GST" | "HST" | "PST" | "QST" | "RST" | "SALES_TAX";

export interface TaxRule {
  country: Market;
  /** Province/state code, or null for a rule covering the whole country. */
  region: string | null;
  type: TaxType;
  label: Localized;
  /** Rate in parts per million (5 % = 50 000, 9.975 % = 99 750). */
  ratePpm: number;
  /** Only rules the business is registered for (and has decided to collect) are applied. */
  collected: boolean;
  appliesToShipping: boolean;
}

export interface TaxLine {
  type: TaxType;
  label: Localized;
  ratePpm: number;
  amountCents: number;
}

export type TaxStatus =
  /** Taxes computed for the destination. */
  | "calculated"
  /** No tax is collected for this destination (configuration). */
  | "not_collected"
  /** The province/state is needed before taxes can be computed. */
  | "region_required";

export interface TaxResult {
  status: TaxStatus;
  lines: TaxLine[];
  totalCents: number;
}

export interface TaxInput {
  country: Market;
  region: string | null;
  /** Merchandise after discounts. */
  goodsCents: number;
  shippingCents: number;
  rules: TaxRule[];
}

export function calculateTaxes(input: TaxInput): TaxResult {
  const countryRules = input.rules.filter((rule) => rule.collected && rule.country === input.country);
  if (countryRules.length === 0) {
    return { status: "not_collected", lines: [], totalCents: 0 };
  }
  if (!input.region) {
    return { status: "region_required", lines: [], totalCents: 0 };
  }
  const applicable = countryRules.filter((rule) => rule.region === null || rule.region === input.region);
  if (applicable.length === 0) {
    return { status: "not_collected", lines: [], totalCents: 0 };
  }
  // Each tax is computed on its own base (no tax-on-tax), rounded half-up per tax type.
  const lines = applicable.map((rule) => {
    const base = input.goodsCents + (rule.appliesToShipping ? input.shippingCents : 0);
    return { type: rule.type, label: rule.label, ratePpm: rule.ratePpm, amountCents: applyRatePpm(base, rule.ratePpm) };
  });
  return { status: "calculated", lines, totalCents: lines.reduce((sum, line) => sum + line.amountCents, 0) };
}
