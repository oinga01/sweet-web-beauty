import { describe, expect, it } from "vitest";
import { attributeKey, formatAttributeOptions, parseAttributeOptions } from "@/lib/admin/attribute-options";
import {
  ALL_SECTIONS,
  attributeFacets,
  attributeIndex,
  hasSkinProfileProducts,
  parseAttributeFilters,
  productCharacteristics,
  REFERENCE_PRODUCT_TYPES,
  sectionsOf,
} from "@/lib/catalog/product-types";
import { queryProducts } from "@/lib/catalog/query";
import type { CatalogData, Product, ProductType } from "@/lib/domain/types";
import { authorizedBrand, makeProduct, makeVariant } from "./fixtures";

const types = REFERENCE_PRODUCT_TYPES;
const typesById = new Map(types.map((t) => [t.id, t]));
const words = { yes: "Oui", no: "Non" };
const value = (attributeId: string, v: Partial<Product["attributes"][number]>) => ({
  attributeId,
  text: null,
  number: null,
  boolean: null,
  options: [],
  ...v,
});

const shampoo = makeProduct({
  id: "shampoo",
  slug: "shampoo",
  typeId: "haircare",
  name: { fr: "Shampooing doux", en: "Gentle shampoo" },
  skinTypes: [],
  concerns: [],
  variants: [makeVariant({ id: "v-shampoo" })],
  attributes: [value("haircare:hair_type", { options: ["curly", "coily"] }), value("haircare:hair_concern", { options: ["hydration"] })],
});
const brush = makeProduct({
  id: "brush",
  slug: "brush",
  typeId: "accessories",
  name: { fr: "Pinceau", en: "Brush" },
  skinTypes: [],
  concerns: [],
  ingredients: [],
  variants: [makeVariant({ id: "v-brush" })],
  attributes: [value("accessories:material", { text: { fr: "Bambou", en: "" } })],
});
const serum = makeProduct({ id: "serum", slug: "serum", variants: [makeVariant({ id: "v-serum" })] });
const catalog: CatalogData = { brands: [authorizedBrand], categories: [], products: [shampoo, brush, serum], productTypes: types };

describe("product types", () => {
  it("decides which sections a sheet uses, and shows everything for an unknown type", () => {
    expect(sectionsOf(typesById.get("skincare"))).toEqual(ALL_SECTIONS);
    expect(sectionsOf(typesById.get("accessories"))).toMatchObject({ skinProfile: false, ingredients: false, usage: true });
    expect(sectionsOf(typesById.get("haircare"))).toMatchObject({ skinProfile: false, ingredients: true });
    expect(sectionsOf(undefined)).toEqual(ALL_SECTIONS);
  });

  it("lists characteristics in the type's order, in the visitor's language", () => {
    expect(productCharacteristics(typesById.get("haircare"), shampoo, "fr", words)).toEqual([
      { key: "hair_type", label: "Type de cheveux", value: "Bouclés, Crépus" },
      { key: "hair_concern", label: "Besoin", value: "Hydratation" },
    ]);
    // An English text left empty falls back to the French one.
    expect(productCharacteristics(typesById.get("accessories"), brush, "en", words)).toEqual([{ key: "material", label: "Material", value: "Bambou" }]);
    const gadget: ProductType = {
      ...typesById.get("other")!,
      attributes: [
        { id: "o:power", key: "power", label: { fr: "Puissance", en: "Power" }, kind: "number", options: [], unit: "W", filterable: false, required: false, position: 1 },
        { id: "o:cordless", key: "cordless", label: { fr: "Sans fil", en: "Cordless" }, kind: "boolean", options: [], unit: null, filterable: true, required: false, position: 2 },
      ],
    };
    const dryer = makeProduct({ typeId: "other", attributes: [value("o:power", { number: 1800.5 }), value("o:cordless", { boolean: false })] });
    expect(productCharacteristics(gadget, dryer, "fr", words).map((c) => c.value)).toEqual([expect.stringMatching(/^1\s800,5 W$/), "Non"]);
  });

  it("builds shop filters from the characteristics actually used in the listing", () => {
    const facets = attributeFacets(types, [shampoo, brush, serum]);
    expect(facets.map((f) => f.key)).toEqual(["hair_type", "hair_concern"]);
    expect(facets[0]!.options.map((o) => o.value)).toEqual(["curly", "coily"]);
    expect(attributeFacets(types, [brush, serum])).toEqual([]);
    // Only known options are accepted from the address bar.
    expect(parseAttributeFilters({ attr_hair_type: "curly", attr_hair_concern: "<script>", attr_unknown: "x" }, facets)).toEqual({ hair_type: "curly" });
  });

  it("filters and searches products by characteristics", () => {
    const curly = queryProducts(catalog, { market: "CA", locale: "fr", attributes: { hair_type: "curly" } });
    expect(curly.items.map((p) => p.id)).toEqual(["shampoo"]);
    expect(queryProducts(catalog, { market: "CA", locale: "fr", attributes: { hair_type: "straight" } }).total).toBe(0);
    expect(queryProducts(catalog, { market: "CA", locale: "fr", q: "boucles" }).items.map((p) => p.id)).toEqual(["shampoo"]);
    expect(queryProducts(catalog, { market: "CA", locale: "en", q: "bambou" }).items.map((p) => p.id)).toEqual(["brush"]);
  });

  it("shows skin filters only when the listing has products with a skin profile", () => {
    expect(hasSkinProfileProducts(typesById, [shampoo, brush])).toBe(false);
    expect(hasSkinProfileProducts(typesById, [shampoo, serum])).toBe(true);
  });

  it("indexes attribute definitions by id", () => {
    expect(attributeIndex(types).get("makeup:finish")?.kind).toBe("select");
  });
});

describe("attribute choices in the admin", () => {
  it("parses one choice per line and keeps explicit codes", () => {
    const parsed = parseAttributeOptions("matte = Mat | Matte\nSatiné | Satin\n\nNaturel");
    expect(parsed.error).toBeNull();
    expect(parsed.options).toEqual([
      { value: "matte", label_fr: "Mat", label_en: "Matte" },
      { value: "satine", label_fr: "Satiné", label_en: "Satin" },
      { value: "naturel", label_fr: "Naturel", label_en: "Naturel" },
    ]);
    expect(parseAttributeOptions(formatAttributeOptions(parsed.options)).options).toEqual(parsed.options);
  });

  it("refuses duplicates, invalid codes and empty labels", () => {
    expect(parseAttributeOptions("Mat\nmat = Mat 2").error).toMatch(/en double/);
    expect(parseAttributeOptions("Bad Code = Libellé").error).toMatch(/invalide/);
    expect(parseAttributeOptions("x = | English").error).toMatch(/libellé français manquant/);
  });

  it("derives stable keys from labels", () => {
    expect(attributeKey("Type de cheveux")).toBe("type_de_cheveux");
    expect(attributeKey("Crème & soin")).toBe("creme_et_soin");
  });
});
