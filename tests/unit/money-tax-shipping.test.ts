import { describe, expect, it } from "vitest";
import { DEFAULT_CANADIAN_TAX_RULES } from "@/lib/domain/default-tax-rules";
import { applyBasisPoints, applyRatePpm, currencyCodeSuffix, formatMoney } from "@/lib/domain/money";
import { estimateDelivery, findShippingZone, quoteShipping } from "@/lib/domain/shipping";
import { calculateTaxes, type TaxRule } from "@/lib/domain/tax";
import { DEMO_SHIPPING_ZONES } from "@/lib/catalog/demo-settings";

const collected = (types: string[]): TaxRule[] =>
  DEFAULT_CANADIAN_TAX_RULES.map((rule) => ({ ...rule, collected: types.includes(rule.type) }));

describe("money", () => {
  it("rounds rates half-up with integer arithmetic", () => {
    expect(applyRatePpm(1000, 99_750)).toBe(100); // 99.75 → 100
    expect(applyRatePpm(12_345, 50_000)).toBe(617); // 617.25 → 617
    expect(applyRatePpm(10, 50_000)).toBe(1); // 0.5 → 1
    expect(applyBasisPoints(999, 1500)).toBe(150); // 149.85 → 150
  });

  it("refuses non-integer or negative amounts", () => {
    expect(() => applyRatePpm(10.5, 50_000)).toThrow(RangeError);
    expect(() => applyRatePpm(-1, 50_000)).toThrow(RangeError);
  });

  it("formats CAD and USD distinctly in both languages", () => {
    expect(formatMoney(4520, "CAD", "fr")).toMatch(/45,20\s?\$/);
    expect(formatMoney(4520, "USD", "en")).toBe("$45.20");
    expect(formatMoney(4520, "CAD", "en")).toBe("$45.20");
    expect(formatMoney(1900, "USD", "fr")).toMatch(/19,00\s?\$\s?US/);
  });

  it("adds the currency code after a total only when the amount does not already name it", () => {
    const suffix = (cents: number, currency: "CAD" | "USD", locale: "fr" | "en") =>
      currencyCodeSuffix(formatMoney(cents, currency, locale), currency);
    expect(suffix(3836, "CAD", "fr")).toBe("CAD"); // 38,36 $ CAD
    expect(suffix(3836, "CAD", "en")).toBe("CAD"); // $38.36 CAD
    expect(suffix(2795, "USD", "en")).toBe("USD"); // $27.95 USD
    expect(suffix(2795, "USD", "fr")).toBeNull(); // 27,95 $ US — never "27,95 $ US USD"
  });
});

describe("taxes (Canada)", () => {
  it("collects nothing until registrations are configured", () => {
    const result = calculateTaxes({ country: "CA", region: "ON", goodsCents: 10_000, shippingCents: 1000, rules: DEFAULT_CANADIAN_TAX_RULES });
    expect(result).toEqual({ status: "not_collected", lines: [], totalCents: 0 });
  });

  it("applies 13 % HST in Ontario, including shipping", () => {
    const result = calculateTaxes({ country: "CA", region: "ON", goodsCents: 10_000, shippingCents: 1000, rules: collected(["GST", "HST"]) });
    expect(result.status).toBe("calculated");
    expect(result.lines.map((l) => [l.type, l.amountCents])).toEqual([["HST", 1430]]);
  });

  it("applies GST + QST in Quebec, each on its own base", () => {
    const result = calculateTaxes({ country: "CA", region: "QC", goodsCents: 10_000, shippingCents: 0, rules: collected(["GST", "QST"]) });
    expect(result.lines.map((l) => [l.type, l.amountCents])).toEqual([
      ["GST", 500],
      ["QST", 998],
    ]);
    expect(result.totalCents).toBe(1498);
  });

  it("uses 14 % HST for Nova Scotia", () => {
    const result = calculateTaxes({ country: "CA", region: "NS", goodsCents: 10_000, shippingCents: 0, rules: collected(["HST"]) });
    expect(result.totalCents).toBe(1400);
  });

  it("asks for the province before computing", () => {
    const result = calculateTaxes({ country: "CA", region: null, goodsCents: 10_000, shippingCents: 0, rules: collected(["GST", "HST"]) });
    expect(result.status).toBe("region_required");
  });

  it("does not assume US sales tax is due anywhere", () => {
    const result = calculateTaxes({ country: "US", region: "NY", goodsCents: 10_000, shippingCents: 0, rules: collected(["GST", "HST", "QST"]) });
    expect(result.status).toBe("not_collected");
  });

  it("collects US sales tax only in states with configured nexus", () => {
    const rules: TaxRule[] = [
      { country: "US", region: "WA", type: "SALES_TAX", label: { fr: "Taxe", en: "Tax" }, ratePpm: 65_000, collected: true, appliesToShipping: true },
    ];
    expect(calculateTaxes({ country: "US", region: "WA", goodsCents: 10_000, shippingCents: 0, rules }).totalCents).toBe(650);
    expect(calculateTaxes({ country: "US", region: "OR", goodsCents: 10_000, shippingCents: 0, rules }).status).toBe("not_collected");
  });
});

describe("shipping", () => {
  it("prefers the most specific zone", () => {
    expect(findShippingZone(DEMO_SHIPPING_ZONES, "CA", "NU")?.id).toBe("demo-ca-north");
    expect(findShippingZone(DEMO_SHIPPING_ZONES, "CA", "ON")?.id).toBe("demo-ca");
    expect(findShippingZone(DEMO_SHIPPING_ZONES, "US", null)?.id).toBe("demo-us");
  });

  it("applies the free shipping threshold and sorts by price", () => {
    const below = quoteShipping({ zones: DEMO_SHIPPING_ZONES, country: "CA", region: "ON", weightGrams: 500, merchandiseCents: 7499 });
    const above = quoteShipping({ zones: DEMO_SHIPPING_ZONES, country: "CA", region: "ON", weightGrams: 500, merchandiseCents: 7500 });
    expect(below.map((o) => o.amountCents)).toEqual([995, 1995]);
    expect(above[0]).toMatchObject({ amountCents: 0, isFree: true });
  });

  it("offers nothing when the parcel is outside every weight bracket", () => {
    expect(quoteShipping({ zones: DEMO_SHIPPING_ZONES, country: "US", region: "TX", weightGrams: 20_000, merchandiseCents: 100 })).toEqual([]);
  });

  it("never promises a delivery time without complete data", () => {
    expect(estimateDelivery([{ min: 1, max: 3 }, { min: 2, max: 4 }], { min: 3, max: 8 })).toEqual({ min: 5, max: 12 });
    expect(estimateDelivery([{ min: 1, max: 3 }, null], { min: 3, max: 8 })).toBeNull();
    expect(estimateDelivery([{ min: 1, max: 3 }], null)).toBeNull();
  });
});
