// Product types: what a product sheet shows, which characteristics it has and
// which shop filters it gets. Pure functions; the types themselves are data
// (table product_types, managed in the admin).
import type {
  AttributeDefinition,
  AttributeOption,
  Locale,
  Localized,
  Product,
  ProductSections,
  ProductType,
  RegulatoryProfile,
} from "../domain/types";

const L = (fr: string, en: string): Localized => ({ fr, en });
const opt = (value: string, fr: string, en: string): AttributeOption => ({ value, label: L(fr, en) });

/** Shown when a product's type is unknown: nothing cosmetic is ever hidden by mistake. */
export const ALL_SECTIONS: ProductSections = { skinProfile: true, ingredients: true, usage: true, warnings: true, size: true };
export const DEFAULT_TYPE_KEY = "skincare";

type AttributeSeed = Omit<AttributeDefinition, "id" | "position" | "required" | "unit"> & Partial<Pick<AttributeDefinition, "unit">>;

function referenceType(
  key: string,
  position: number,
  name: Localized,
  sections: ProductSections,
  regulatoryProfile: RegulatoryProfile,
  returnsOpenedAllowed: boolean,
  attributes: AttributeSeed[] = [],
): ProductType {
  return {
    id: key,
    key,
    name,
    description: L("", ""),
    sections,
    regulatoryProfile,
    returnWindowDays: null,
    returnsOpenedAllowed,
    position,
    isActive: true,
    attributes: attributes.map((a, i) => ({ unit: null, ...a, id: `${key}:${a.key}`, position: i + 1, required: false })),
  };
}

const COSMETIC: ProductSections = ALL_SECTIONS;
const HAIR_OR_SCENT: ProductSections = { skinProfile: false, ingredients: true, usage: true, warnings: true, size: true };
const NON_COSMETIC: ProductSections = { skinProfile: false, ingredients: false, usage: true, warnings: true, size: false };

/**
 * The reference types created by the database migration (20261119001000),
 * used as-is by the demo catalog. A database test keeps both in sync.
 */
export const REFERENCE_PRODUCT_TYPES: ProductType[] = [
  referenceType("skincare", 1, L("Soin de la peau", "Skincare"), COSMETIC, "cosmetic", false),
  referenceType("makeup", 2, L("Maquillage", "Makeup"), COSMETIC, "cosmetic", false, [
    { key: "shade", label: L("Teinte", "Shade"), kind: "text", options: [], filterable: false },
    {
      key: "finish",
      label: L("Fini", "Finish"),
      kind: "select",
      filterable: true,
      options: [opt("matte", "Mat", "Matte"), opt("satin", "Satiné", "Satin"), opt("radiant", "Lumineux", "Radiant"), opt("natural", "Naturel", "Natural")],
    },
  ]),
  referenceType("mens_care", 3, L("Soins pour hommes", "Men's care"), COSMETIC, "cosmetic", false, [
    {
      key: "area",
      label: L("Zone", "Area"),
      kind: "multiselect",
      filterable: true,
      options: [opt("face", "Visage", "Face"), opt("beard", "Barbe", "Beard"), opt("body", "Corps", "Body"), opt("hair", "Cheveux", "Hair")],
    },
  ]),
  referenceType("haircare", 4, L("Produits capillaires", "Haircare"), HAIR_OR_SCENT, "cosmetic", false, [
    {
      key: "hair_type",
      label: L("Type de cheveux", "Hair type"),
      kind: "multiselect",
      filterable: true,
      options: [
        opt("straight", "Raides", "Straight"),
        opt("wavy", "Ondulés", "Wavy"),
        opt("curly", "Bouclés", "Curly"),
        opt("coily", "Crépus", "Coily"),
        opt("fine", "Fins", "Fine"),
        opt("thick", "Épais", "Thick"),
        opt("colored", "Colorés", "Colour-treated"),
      ],
    },
    {
      key: "hair_concern",
      label: L("Besoin", "Concern"),
      kind: "multiselect",
      filterable: true,
      options: [
        opt("hydration", "Hydratation", "Hydration"),
        opt("volume", "Volume", "Volume"),
        opt("frizz", "Anti-frisottis", "Anti-frizz"),
        opt("repair", "Réparation", "Repair"),
        opt("scalp", "Cuir chevelu", "Scalp"),
      ],
    },
  ]),
  referenceType("fragrance", 5, L("Parfums", "Fragrance"), HAIR_OR_SCENT, "cosmetic", false, [
    {
      key: "concentration",
      label: L("Concentration", "Concentration"),
      kind: "select",
      filterable: true,
      options: [
        opt("edc", "Eau de Cologne", "Eau de Cologne"),
        opt("edt", "Eau de Toilette", "Eau de Toilette"),
        opt("edp", "Eau de Parfum", "Eau de Parfum"),
        opt("parfum", "Parfum", "Parfum"),
      ],
    },
    {
      key: "family",
      label: L("Famille olfactive", "Scent family"),
      kind: "select",
      filterable: true,
      options: [
        opt("floral", "Florale", "Floral"),
        opt("woody", "Boisée", "Woody"),
        opt("amber", "Ambrée", "Amber"),
        opt("fresh", "Fraîche", "Fresh"),
        opt("gourmand", "Gourmande", "Gourmand"),
      ],
    },
  ]),
  referenceType("accessories", 6, L("Accessoires", "Accessories"), NON_COSMETIC, "general", true, [
    { key: "material", label: L("Matière", "Material"), kind: "text", options: [], filterable: false },
    { key: "color", label: L("Couleur", "Colour"), kind: "text", options: [], filterable: false },
    { key: "dimensions", label: L("Dimensions", "Dimensions"), kind: "text", options: [], filterable: false },
  ]),
  referenceType("other", 7, L("Autre", "Other"), NON_COSMETIC, "general", true),
];

export function attributeIndex(types: ProductType[]): Map<string, AttributeDefinition> {
  return new Map(types.flatMap((type) => type.attributes.map((a) => [a.id, a] as const)));
}

/** Sections of a product sheet; an unknown type shows every section. */
export function sectionsOf(type: ProductType | undefined): ProductSections {
  return type?.sections ?? ALL_SECTIONS;
}

function localizedText(value: Localized | null, locale: Locale): string | null {
  if (!value) return null;
  return value[locale] || value[locale === "fr" ? "en" : "fr"] || null;
}

/** Display text of one attribute value, or null when it is empty. */
export function formatAttributeValue(
  definition: AttributeDefinition,
  value: Product["attributes"][number],
  locale: Locale,
  words: { yes: string; no: string },
): string | null {
  switch (definition.kind) {
    case "text":
      return localizedText(value.text, locale);
    case "number":
      return value.number === null
        ? null
        : `${new Intl.NumberFormat(locale === "fr" ? "fr-CA" : "en-CA").format(value.number)}${definition.unit ? ` ${definition.unit}` : ""}`;
    case "boolean":
      return value.boolean === null ? null : value.boolean ? words.yes : words.no;
    case "select":
    case "multiselect": {
      const labels = value.options
        .map((v) => definition.options.find((o) => o.value === v)?.label[locale])
        .filter((label): label is string => Boolean(label));
      return labels.length ? labels.join(", ") : null;
    }
  }
}

/** The "Characteristics" list of a product sheet, in the order defined by its type. */
export function productCharacteristics(
  type: ProductType | undefined,
  product: Product,
  locale: Locale,
  words: { yes: string; no: string },
): { key: string; label: string; value: string }[] {
  if (!type) return [];
  return type.attributes.flatMap((definition) => {
    const value = product.attributes.find((v) => v.attributeId === definition.id);
    const text = value ? formatAttributeValue(definition, value, locale, words) : null;
    return text ? [{ key: definition.key, label: definition.label[locale], value: text }] : [];
  });
}

// ------------------------------------------------------------------ Filters

/** Shop filters on characteristics, e.g. ?attr_hair_type=curly */
export const ATTRIBUTE_PARAM_PREFIX = "attr_";
export type AttributeFilters = Record<string, string>;

export interface AttributeFacet {
  key: string;
  label: Localized;
  kind: "select" | "multiselect" | "boolean";
  /** Only the options used by at least one product of the listing. */
  options: AttributeOption[];
}

/**
 * Filterable characteristics of the products in a listing. The same key used
 * by several types (e.g. "color") becomes a single filter.
 */
export function attributeFacets(types: ProductType[], products: Product[]): AttributeFacet[] {
  const definitions = attributeIndex(types);
  const used = new Map<string, Set<string>>();
  const firstDefinition = new Map<string, AttributeDefinition>();
  const allOptions = new Map<string, AttributeOption[]>();
  for (const product of products) {
    for (const value of product.attributes) {
      const definition = definitions.get(value.attributeId);
      if (!definition?.filterable || definition.kind === "text" || definition.kind === "number") continue;
      if (!firstDefinition.has(definition.key)) firstDefinition.set(definition.key, definition);
      const options = allOptions.get(definition.key) ?? [];
      for (const option of definition.options) if (!options.some((o) => o.value === option.value)) options.push(option);
      allOptions.set(definition.key, options);
      const values = used.get(definition.key) ?? new Set<string>();
      if (definition.kind === "boolean") {
        if (value.boolean) values.add("true");
      } else {
        for (const v of value.options) values.add(v);
      }
      used.set(definition.key, values);
    }
  }
  return [...firstDefinition.values()]
    .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key))
    .map((definition): AttributeFacet => {
      const values = used.get(definition.key) ?? new Set<string>();
      return {
        key: definition.key,
        label: definition.label,
        kind: definition.kind as AttributeFacet["kind"],
        options: definition.kind === "boolean" ? [] : (allOptions.get(definition.key) ?? []).filter((o) => values.has(o.value)),
      };
    })
    .filter((facet) => (facet.kind === "boolean" ? (used.get(facet.key)?.size ?? 0) > 0 : facet.options.length > 0));
}

/** Keeps only the filters that match a facet and one of its options. */
export function parseAttributeFilters(
  params: Record<string, string | string[] | undefined>,
  facets: AttributeFacet[],
): AttributeFilters {
  const filters: AttributeFilters = {};
  for (const facet of facets) {
    const raw = params[`${ATTRIBUTE_PARAM_PREFIX}${facet.key}`];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (!value) continue;
    if (facet.kind === "boolean" ? value === "true" : facet.options.some((o) => o.value === value)) filters[facet.key] = value;
  }
  return filters;
}

export function matchesAttributeFilters(
  product: Product,
  filters: AttributeFilters,
  definitions: Map<string, AttributeDefinition>,
): boolean {
  return Object.entries(filters).every(([key, wanted]) =>
    product.attributes.some((value) => {
      const definition = definitions.get(value.attributeId);
      if (definition?.key !== key) return false;
      return definition.kind === "boolean" ? value.boolean === (wanted === "true") : value.options.includes(wanted);
    }),
  );
}

/** Skin type and concern filters only make sense when the listing has products with a skin profile. */
export function hasSkinProfileProducts(types: Map<string, ProductType>, products: Product[]): boolean {
  return products.some(
    (product) => sectionsOf(types.get(product.typeId)).skinProfile && (product.skinTypes.length > 0 || product.concerns.length > 0),
  );
}

/** Searchable words of a product's characteristics (option labels and texts, both languages). */
export function attributeSearchText(product: Product, definitions: Map<string, AttributeDefinition>): string {
  return product.attributes
    .flatMap((value) => {
      const definition = definitions.get(value.attributeId);
      if (!definition) return [];
      const labels = value.options.flatMap((v) => {
        const option = definition.options.find((o) => o.value === v);
        return option ? [option.label.fr, option.label.en] : [];
      });
      return [...labels, value.text?.fr ?? "", value.text?.en ?? ""];
    })
    .join(" ");
}
