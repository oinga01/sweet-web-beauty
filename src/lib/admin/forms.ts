import { z } from "zod";
import { SKIN_CONCERNS, SKIN_TYPES } from "@/lib/domain/types";

// Validation of every admin form. Shared by the server actions and the tests.

/** "34,00 $", "34.5", "1 234,50" → cents. Empty → null. Invalid → NaN. */
export function parsePriceToCents(raw: unknown): number | null {
  const text = String(raw ?? "")
    .replace(/[\s$ ]|CAD|USD/gi, "")
    .replace(",", ".");
  if (text === "") return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return Number.NaN;
  return Math.round(Number(text) * 100);
}

/** Readable URL fragment from a product or brand name. */
export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160)
    .replace(/-+$/g, "");
}

/** One INCI name per line (or comma-separated), trimmed, without blanks. */
export function splitIngredients(raw: unknown): string[] {
  return String(raw ?? "")
    .split(/\r?\n|,(?![^(]*\))/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const uuid = z.uuid();
const slug = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug")
  .max(160);

export const productCreateSchema = z.object({
  nameFr: text(200).min(1),
  nameEn: text(200).min(1),
  brandId: uuid,
  primaryCategoryId: uuid.or(z.literal("").transform(() => null)),
  /** Empty = the category's type, else skincare (database default). */
  productTypeId: uuid.or(z.literal("").transform(() => null)).optional(),
});

export const productDetailsSchema = z.object({
  productId: uuid,
  nameFr: text(200).min(1),
  nameEn: text(200).min(1),
  slug,
  brandId: uuid,
  primaryCategoryId: uuid.or(z.literal("").transform(() => null)),
  categoryIds: z.array(uuid).max(50),
  shortFr: optionalText(400),
  shortEn: optionalText(400),
  descriptionFr: optionalText(5000),
  descriptionEn: optionalText(5000),
  howToUseFr: optionalText(2000),
  howToUseEn: optionalText(2000),
  warningsFr: optionalText(2000),
  warningsEn: optionalText(2000),
  regulatoryFr: optionalText(2000),
  regulatoryEn: optionalText(2000),
  returnNoteFr: optionalText(1000),
  returnNoteEn: optionalText(1000),
  countryOfOrigin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z]{2})?$/)
    .transform((v) => (v === "" ? null : v)),
  skinTypes: z.array(z.enum(SKIN_TYPES)).max(SKIN_TYPES.length),
  concerns: z.array(z.enum(SKIN_CONCERNS)).max(SKIN_CONCERNS.length),
  regulatoryClass: z.enum(["cosmetic", "requires_special_review"]),
  ingredients: z.array(text(200).min(1)).max(120),
});

const price = z.custom<number | null>((v) => v === null || (Number.isInteger(v) && (v as number) > 0 && (v as number) <= 10_000_000), {
  message: "price",
});

export const variantSchema = z.object({
  productId: uuid,
  variantId: uuid.optional(),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{1,63}$/, "sku"),
  barcode: z
    .string()
    .trim()
    .regex(/^([0-9]{8,14})?$/, "barcode")
    .transform((v) => (v === "" ? null : v)),
  nameFr: text(120).min(1),
  nameEn: text(120).min(1),
  sizeValue: z
    .string()
    .trim()
    .transform((v) => v.replace(",", "."))
    .pipe(z.string().regex(/^(\d{1,7}(\.\d{1,2})?)?$/, "size"))
    .transform((v) => (v === "" ? null : Number(v))),
  sizeUnit: z.enum(["ml", "g", "fl_oz", "oz", "unit"]).or(z.literal("").transform(() => null)),
  weightGrams: z.coerce.number().int().min(0).max(30000),
  availability: z.enum(["available", "preorder", "out_of_stock", "discontinued"]),
  priceCa: price,
  priceUs: price,
});

export const pricesSchema = z.object({ variantId: uuid, priceCa: price, priceUs: price });

export const brandSchema = z.object({
  brandId: uuid.optional(),
  name: text(120).min(1),
  slug,
  descriptionFr: optionalText(2000),
  descriptionEn: optionalText(2000),
  authorization: z.enum(["private_label", "unverified", "pending", "authorized", "refused"]),
  isActive: z.boolean(),
});

export const approvalSchema = z.object({
  productId: uuid,
  market: z.enum(["CA", "US"]),
  status: z.enum(["not_verified", "documents_requested", "in_review", "approved", "blocked"]),
});

export const imageSchema = z.object({
  productId: uuid,
  url: z.url({ protocol: /^https$/ }).max(2048),
  altFr: text(200),
  altEn: text(200),
});

export const shipmentSchema = z.object({
  orderId: uuid,
  carrier: text(100).min(1),
  trackingNumber: text(100).min(1),
  trackingUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => v === "" || v.startsWith("https://"), "tracking_url")
    .transform((v) => (v === "" ? null : v)),
});

/** Turns FormData into a plain object, keeping repeated keys (checkbox groups) as arrays. */
export function formToObject(formData: FormData, arrayKeys: string[] = []): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    const values = formData.getAll(key).map((v) => (typeof v === "string" ? v : ""));
    result[key] = arrayKeys.includes(key) ? values : values[0];
  }
  for (const key of arrayKeys) result[key] ??= [];
  return result;
}
