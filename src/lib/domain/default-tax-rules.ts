import type { TaxRule, TaxType } from "./tax";

// Canadian sales taxes, mirroring the defaults inserted by the SQL migration.
// `collected` is false everywhere: nothing is charged until the owner confirms
// the business's registrations (GST/HST, QST, PST) with an accountant.
// US sales tax: no rule until economic nexus is established in a state.

function rule(region: string, type: TaxType, ratePpm: number, appliesToShipping = true): TaxRule {
  const labels: Record<TaxType, { fr: string; en: string }> = {
    GST: { fr: "TPS", en: "GST" },
    HST: { fr: "TVH", en: "HST" },
    QST: { fr: "TVQ", en: "QST" },
    PST: { fr: `TVP (${region})`, en: `PST (${region})` },
    RST: { fr: `TVD (${region})`, en: `RST (${region})` },
    SALES_TAX: { fr: "Taxe de vente", en: "Sales tax" },
  };
  return { country: "CA", region, type, label: labels[type], ratePpm, collected: false, appliesToShipping };
}

export const DEFAULT_CANADIAN_TAX_RULES: TaxRule[] = [
  ...["AB", "BC", "MB", "NT", "NU", "QC", "SK", "YT"].map((region) => rule(region, "GST", 50_000)),
  rule("ON", "HST", 130_000),
  rule("NB", "HST", 150_000),
  rule("NL", "HST", 150_000),
  rule("NS", "HST", 140_000),
  rule("PE", "HST", 150_000),
  rule("QC", "QST", 99_750),
  rule("BC", "PST", 70_000, false),
  rule("SK", "PST", 60_000, false),
  rule("MB", "RST", 70_000, false),
];
