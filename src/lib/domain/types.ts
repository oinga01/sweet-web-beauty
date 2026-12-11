// Core domain types. Pure TypeScript: no framework, database or network code.

export const MARKETS = ["CA", "US"] as const;
export type Market = (typeof MARKETS)[number];

export type Currency = "CAD" | "USD";
export const MARKET_CURRENCY: Record<Market, Currency> = { CA: "CAD", US: "USD" };

export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export type Localized = Record<Locale, string>;

export const SKIN_TYPES = ["dry", "oily", "combination", "sensitive", "normal", "all"] as const;
export type SkinType = (typeof SKIN_TYPES)[number];

export const SKIN_CONCERNS = [
  "hydration",
  "radiance",
  "cleansing",
  "exfoliation",
  "nourishment",
  "comfort",
  "eye_area",
  "body_care",
] as const;
export type SkinConcern = (typeof SKIN_CONCERNS)[number];

export type ComplianceStatus = "not_verified" | "documents_requested" | "in_review" | "approved" | "blocked";
export type BrandAuthorization = "private_label" | "unverified" | "pending" | "authorized" | "refused";
export type Availability = "available" | "preorder" | "out_of_stock" | "discontinued";
export type PublicationStatus = "draft" | "published" | "archived";
export type SizeUnit = "ml" | "g" | "fl_oz" | "oz" | "unit";
export type RegulatoryClass = "cosmetic" | "requires_special_review";

export interface DayRange {
  min: number;
  max: number;
}

export interface Brand {
  id: string;
  slug: string;
  name: string;
  description: Localized;
  authorization: BrandAuthorization;
}

export interface Category {
  id: string;
  slug: string;
  parentId: string | null;
  name: Localized;
  description: Localized;
  position: number;
  requiresSpecialReview: boolean;
  /** Product type given to new products of this category (null = skincare). */
  defaultTypeId: string | null;
}

export interface ProductImage {
  /** `https://…` for real images, `demo:<shape>:<tint>` for clearly-labelled demo illustrations. */
  url: string;
  alt: Localized;
  isDemo: boolean;
}

export interface VariantSourcing {
  /** An active supplier can ship this variant to the market. */
  shipsTo: Record<Market, boolean>;
  /** Supplier preparation time, when the supplier has provided reliable data. */
  processingDays: DayRange | null;
}

export interface ProductVariant {
  id: string;
  sku: string;
  barcode: string | null;
  name: Localized;
  size: { value: number; unit: SizeUnit } | null;
  weightGrams: number;
  availability: Availability;
  /** Price in cents per market; the currency is the market's currency. */
  prices: Partial<Record<Market, number>>;
  sourcing: VariantSourcing;
}

export interface Product {
  id: string;
  slug: string;
  kind: "single" | "bundle";
  /** Product type (skincare, makeup, haircare, accessories…): sections, attributes and return rules. */
  typeId: string;
  brandId: string;
  categoryIds: string[];
  primaryCategoryId: string | null;
  name: Localized;
  shortDescription: Localized;
  description: Localized;
  howToUse: Localized;
  warnings: Localized;
  regulatoryInfo: Localized;
  returnPolicyNote: Localized | null;
  countryOfOrigin: string | null;
  skinTypes: SkinType[];
  concerns: SkinConcern[];
  /** INCI names, in label order. */
  ingredients: string[];
  regulatoryClass: RegulatoryClass;
  /** Internal commercial authorization per market — never an official certification. */
  approvals: Partial<Record<Market, ComplianceStatus>>;
  status: PublicationStatus;
  isDemo: boolean;
  publishedAt: string;
  images: ProductImage[];
  variants: ProductVariant[];
  relatedProductIds: string[];
  bundleItems: { variantId: string; quantity: number }[];
  /** Values of the attributes defined by the product type (shade, hair type, material…). */
  attributes: ProductAttributeValue[];
  seo: { title: Localized | null; description: Localized | null };
}

export const ATTRIBUTE_KINDS = ["text", "number", "boolean", "select", "multiselect"] as const;
export type AttributeKind = (typeof ATTRIBUTE_KINDS)[number];

export interface AttributeOption {
  value: string;
  label: Localized;
}

/** One characteristic of a product type, e.g. "Shade" for makeup or "Material" for accessories. */
export interface AttributeDefinition {
  id: string;
  key: string;
  label: Localized;
  kind: AttributeKind;
  /** Choices for select and multiselect attributes. */
  options: AttributeOption[];
  unit: string | null;
  /** Shown as a shop filter when the listing contains products of this type. */
  filterable: boolean;
  required: boolean;
  position: number;
}

export const REGULATORY_PROFILES = ["cosmetic", "general", "electrical", "textile", "food", "other"] as const;
export type RegulatoryProfile = (typeof REGULATORY_PROFILES)[number];

/** Which sections of the product sheet a kind of product uses. */
export interface ProductSections {
  skinProfile: boolean;
  ingredients: boolean;
  usage: boolean;
  warnings: boolean;
  size: boolean;
}

/**
 * A kind of product (skincare, makeup, men's care, haircare, fragrance,
 * accessories…). New kinds of products are added as data, from the admin.
 */
export interface ProductType {
  id: string;
  key: string;
  name: Localized;
  description: Localized;
  sections: ProductSections;
  regulatoryProfile: RegulatoryProfile;
  /** null = the store's default return window. */
  returnWindowDays: number | null;
  /** Hygiene rule: false = an opened item is only taken back if defective or after a reaction. */
  returnsOpenedAllowed: boolean;
  position: number;
  isActive: boolean;
  attributes: AttributeDefinition[];
}

/** A product's value for one attribute of its type. */
export interface ProductAttributeValue {
  attributeId: string;
  text: Localized | null;
  number: number | null;
  boolean: boolean | null;
  options: string[];
}

export interface CatalogData {
  brands: Brand[];
  categories: Category[];
  products: Product[];
  productTypes: ProductType[];
}
