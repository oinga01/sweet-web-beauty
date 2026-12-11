import { describe, expect, it } from "vitest";
import {
  formToObject,
  parsePriceToCents,
  productDetailsSchema,
  slugify,
  splitIngredients,
  variantSchema,
} from "@/lib/admin/forms";

const ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

describe("admin form helpers", () => {
  it("parses prices typed the French or English way", () => {
    expect(parsePriceToCents("34,00")).toBe(3400);
    expect(parsePriceToCents("34.5")).toBe(3450);
    expect(parsePriceToCents("34,99 $")).toBe(3499);
    expect(parsePriceToCents("1 234,50")).toBe(123450);
    expect(parsePriceToCents("")).toBeNull();
    expect(parsePriceToCents("12,345")).toBeNaN();
    expect(parsePriceToCents("-3")).toBeNaN();
  });

  it("builds clean slugs from names with accents", () => {
    expect(slugify("Sérum Rosée hydratant")).toBe("serum-rosee-hydratant");
    expect(slugify("  Gommage sucre & rose ! ")).toBe("gommage-sucre-et-rose");
  });

  it("splits INCI lists by line or comma, keeping commas inside parentheses", () => {
    expect(splitIngredients("Aqua\nGlycerin\n\n Parfum ")).toEqual(["Aqua", "Glycerin", "Parfum"]);
    expect(splitIngredients("Aqua, Caprylic/Capric Triglyceride, Tocopherol (Vitamin E, natural)")).toEqual([
      "Aqua",
      "Caprylic/Capric Triglyceride",
      "Tocopherol (Vitamin E, natural)",
    ]);
  });

  it("keeps checkbox groups as arrays", () => {
    const data = new FormData();
    data.append("skinTypes", "dry");
    data.append("skinTypes", "oily");
    data.append("nameFr", "Sérum");
    expect(formToObject(data, ["skinTypes", "concerns"])).toEqual({ skinTypes: ["dry", "oily"], concerns: [], nameFr: "Sérum" });
  });
});

describe("admin form validation", () => {
  it("accepts a complete variant and normalizes the SKU", () => {
    const parsed = variantSchema.parse({
      productId: ID,
      sku: "swb-ser-30",
      barcode: "",
      nameFr: "30 ml",
      nameEn: "30 ml",
      sizeValue: "30",
      sizeUnit: "ml",
      weightGrams: "110",
      availability: "available",
      priceCa: 3800,
      priceUs: null,
    });
    expect(parsed).toMatchObject({ sku: "SWB-SER-30", sizeValue: 30, weightGrams: 110, priceUs: null, barcode: null });
  });

  it("rejects invalid prices, SKUs and barcodes", () => {
    const base = { productId: ID, nameFr: "x", nameEn: "x", sizeValue: "", sizeUnit: "", weightGrams: "0", availability: "available" };
    expect(variantSchema.safeParse({ ...base, sku: "A", barcode: "", priceCa: null, priceUs: null }).success).toBe(false);
    expect(variantSchema.safeParse({ ...base, sku: "SKU-1", barcode: "12", priceCa: null, priceUs: null }).success).toBe(false);
    expect(variantSchema.safeParse({ ...base, sku: "SKU-1", barcode: "", priceCa: Number.NaN, priceUs: null }).success).toBe(false);
  });

  it("refuses a product slug with spaces or accents", () => {
    const result = productDetailsSchema.safeParse({ productId: ID, nameFr: "a", nameEn: "a", slug: "Sérum rosé", brandId: ID });
    expect(result.success).toBe(false);
  });
});
