import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizePostalCode, postalCodeMatchesRegion, shippingAddressSchema } from "@/lib/domain/address";
import { assertStatusChange, canTransition, InvalidTransitionError, listTransitions } from "@/lib/domain/order-status";

describe("addresses", () => {
  it("normalizes valid Canadian postal codes", () => {
    expect(normalizePostalCode("CA", "k1a0b1")).toBe("K1A 0B1");
    expect(normalizePostalCode("CA", " H2X-1Y4 ")).toBe("H2X 1Y4");
  });

  it("rejects impossible Canadian postal codes", () => {
    expect(normalizePostalCode("CA", "D1A 1A1")).toBeNull(); // D is never used
    expect(normalizePostalCode("CA", "K1A 0O1")).toBeNull(); // O is never used
    expect(normalizePostalCode("CA", "12345")).toBeNull();
  });

  it("validates US ZIP and ZIP+4 codes", () => {
    expect(normalizePostalCode("US", "10001")).toBe("10001");
    expect(normalizePostalCode("US", "10001-1234")).toBe("10001-1234");
    expect(normalizePostalCode("US", "1000")).toBeNull();
  });

  it("checks that the postal code matches the province", () => {
    expect(postalCodeMatchesRegion("CA", "K1A 0B1", "ON")).toBe(true);
    expect(postalCodeMatchesRegion("CA", "K1A 0B1", "QC")).toBe(false);
    expect(postalCodeMatchesRegion("CA", "X0A 0H0", "NU")).toBe(true);
  });

  it("validates a full address with Zod", () => {
    const ok = shippingAddressSchema.safeParse({
      fullName: "Marie Tremblay",
      line1: "123 rue Principale",
      city: "Montréal",
      country: "CA",
      region: "qc",
      postalCode: "h2x1y4",
    });
    expect(ok.success && ok.data.postalCode).toBe("H2X 1Y4");

    const mismatch = shippingAddressSchema.safeParse({
      fullName: "Marie",
      line1: "1",
      city: "Ottawa",
      country: "CA",
      region: "QC",
      postalCode: "K1A 0B1",
    });
    expect(mismatch.success).toBe(false);

    const badState = shippingAddressSchema.safeParse({
      fullName: "Jane",
      line1: "1 Main St",
      city: "San Juan",
      country: "US",
      region: "PR",
      postalCode: "00901",
    });
    expect(badState.success).toBe(false);
  });
});

describe("order status machines", () => {
  it("allows the normal happy path", () => {
    expect(canTransition("payment", "pending", "paid")).toBe(true);
    expect(canTransition("procurement", "not_started", "ordered")).toBe(true);
    expect(canTransition("fulfillment", "shipped", "delivered")).toBe(true);
  });

  it("rejects going backwards or skipping steps", () => {
    expect(canTransition("payment", "paid", "pending")).toBe(false);
    expect(canTransition("payment", "refunded", "paid")).toBe(false);
    expect(canTransition("fulfillment", "not_shipped", "delivered")).toBe(false);
  });

  it("refuses procurement and shipping on unpaid orders", () => {
    const unpaid = { payment: "pending", procurement: "not_started", fulfillment: "not_shipped" } as const;
    expect(() => assertStatusChange(unpaid, "procurement", "ordered")).toThrow(InvalidTransitionError);
    expect(() => assertStatusChange(unpaid, "fulfillment", "preparing")).toThrow(InvalidTransitionError);
    expect(() => assertStatusChange({ ...unpaid, payment: "paid" }, "procurement", "ordered")).not.toThrow();
  });

  it("matches the transitions enforced by the database trigger exactly", () => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../supabase/migrations/20261118000200_functions_triggers.sql"),
      "utf8",
    );
    const fromSql = [...sql.matchAll(/\('(payment|procurement|fulfillment)', '(\w+)', '(\w+)'\)/g)]
      .map((m) => `${m[1]}:${m[2]}->${m[3]}`)
      .sort();
    const fromTs = listTransitions()
      .map(([kind, from, to]) => `${kind}:${from}->${to}`)
      .sort();
    expect(fromSql.length).toBeGreaterThan(20);
    expect(fromTs).toEqual(fromSql);
  });
});
