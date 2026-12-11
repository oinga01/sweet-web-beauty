import { z } from "zod";
import { isValidRegion } from "./regions";
import type { Market } from "./types";

// First letter of a Canadian postal code → province/territory (X is shared by NT and NU).
const POSTAL_PREFIX_REGIONS: Record<string, string[]> = {
  A: ["NL"],
  B: ["NS"],
  C: ["PE"],
  E: ["NB"],
  G: ["QC"],
  H: ["QC"],
  J: ["QC"],
  K: ["ON"],
  L: ["ON"],
  M: ["ON"],
  N: ["ON"],
  P: ["ON"],
  R: ["MB"],
  S: ["SK"],
  T: ["AB"],
  V: ["BC"],
  X: ["NT", "NU"],
  Y: ["YT"],
};

const CA_POSTAL = /^[ABCEGHJ-NPRSTVXY][0-9][ABCEGHJ-NPRSTV-Z] ?[0-9][ABCEGHJ-NPRSTV-Z][0-9]$/;
const US_ZIP = /^[0-9]{5}(?:-[0-9]{4})?$/;

/** Normalizes a postal/ZIP code to its canonical form, or returns null if it is invalid. */
export function normalizePostalCode(country: Market, raw: string): string | null {
  const value = raw.trim().toUpperCase().replace(/\s+/g, " ");
  if (country === "CA") {
    const compact = value.replace(/[\s-]/g, "");
    if (!CA_POSTAL.test(compact)) return null;
    return `${compact.slice(0, 3)} ${compact.slice(3)}`;
  }
  return US_ZIP.test(value) ? value : null;
}

/** Checks that a Canadian postal code is consistent with the selected province. */
export function postalCodeMatchesRegion(country: Market, postalCode: string, region: string): boolean {
  if (country !== "CA") return true;
  const allowed = POSTAL_PREFIX_REGIONS[postalCode.charAt(0)];
  return allowed?.includes(region) ?? false;
}

export const shippingAddressSchema = z
  .object({
    fullName: z.string().trim().min(1).max(200),
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).optional().default(""),
    city: z.string().trim().min(1).max(100),
    country: z.enum(["CA", "US"]),
    region: z.string().trim().toUpperCase().length(2),
    postalCode: z.string().trim().min(3).max(12),
    phone: z.string().trim().max(40).optional().default(""),
  })
  .transform((address, ctx) => {
    if (!isValidRegion(address.country, address.region)) {
      ctx.addIssue({ code: "custom", path: ["region"], message: "invalid_region" });
      return z.NEVER;
    }
    const postalCode = normalizePostalCode(address.country, address.postalCode);
    if (!postalCode) {
      ctx.addIssue({ code: "custom", path: ["postalCode"], message: "invalid_postal_code" });
      return z.NEVER;
    }
    if (!postalCodeMatchesRegion(address.country, postalCode, address.region)) {
      ctx.addIssue({ code: "custom", path: ["postalCode"], message: "postal_code_region_mismatch" });
      return z.NEVER;
    }
    return { ...address, postalCode };
  });

export type ShippingAddress = z.output<typeof shippingAddressSchema>;
