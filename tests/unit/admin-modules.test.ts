import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/admin/csv";
import { aggregateCustomers, customerKey } from "@/lib/admin/customers";
import { planProductImport, PRODUCT_CSV_COLUMNS } from "@/lib/admin/product-import";

describe("CSV", () => {
  it("reads quoted cells, escaped quotes, line breaks and semicolons (Excel FR)", () => {
    const csv = '﻿nom;description\r\n"Sérum";"Texture ""fraîche"";\nlégère"\r\n';
    expect(parseCsv(csv)).toEqual([
      ["nom", "description"],
      ["Sérum", 'Texture "fraîche";\nlégère'],
    ]);
  });

  it("writes CSV that round-trips and neutralizes formulas", () => {
    const text = toCsv([
      ["a", "b"],
      ["x,y", "=HYPERLINK(1)"],
    ]);
    expect(text.startsWith("﻿")).toBe(true);
    expect(parseCsv(text)).toEqual([
      ["a", "b"],
      ["x,y", "'=HYPERLINK(1)"],
    ]);
  });
});

describe("product import plan", () => {
  // French Excel exports use ";" (so "24,00" stays one cell).
  const header = PRODUCT_CSV_COLUMNS.join(";");
  const line = (values: Partial<Record<(typeof PRODUCT_CSV_COLUMNS)[number], string>>) =>
    PRODUCT_CSV_COLUMNS.map((column) => values[column] ?? "").join(";");

  it("groups formats by product and parses prices, sizes and INCI", () => {
    const csv = [
      header,
      line({ nom_fr: "Sérum éclat", nom_en: "Glow serum", marque: "maison", sku: "ser-15", format_fr: "15 ml", format_en: "15 ml", contenance: "15", unite: "ml", poids_g: "60", prix_cad: "24,00", prix_usd: "19.00", ingredients_inci: "Aqua|Glycerin" }),
      line({ nom_fr: "Sérum éclat", nom_en: "Glow serum", marque: "maison", sku: "SER-30", format_fr: "30 ml", format_en: "30 ml", disponibilite: "rupture", prix_cad: "38" }),
    ].join("\n");
    const plan = planProductImport(csv);
    expect(plan.errors).toEqual([]);
    expect(plan.products).toHaveLength(1);
    const product = plan.products[0]!;
    expect(product).toMatchObject({ slug: "serum-eclat", brandKey: "maison", ingredients: ["Aqua", "Glycerin"] });
    expect(product.variants.map((v) => [v.sku, v.priceCa, v.priceUs, v.availability, v.sizeValue])).toEqual([
      ["SER-15", 2400, 1900, "available", 15],
      ["SER-30", 3800, null, "out_of_stock", null],
    ]);
  });

  it("reports precise line numbers and never imports a bad line", () => {
    const csv = [
      header,
      line({ nom_fr: "A", nom_en: "A", marque: "m", sku: "A-1", format_fr: "x", format_en: "x", prix_cad: "abc" }),
      line({ nom_fr: "B", nom_en: "B", marque: "m", sku: "A-1", format_fr: "x", format_en: "x" }),
      line({ nom_fr: "C", nom_en: "C", marque: "m", sku: "C-1", format_fr: "x", format_en: "x" }),
      line({ nom_fr: "C", nom_en: "C", marque: "m", sku: "C-1", format_fr: "y", format_en: "y" }),
    ].join("\n");
    const plan = planProductImport(csv);
    expect(plan.errors.map((e) => e.line)).toEqual([2, 5]);
    expect(plan.errors[0]!.message).toMatch(/prix CAD invalide/);
    expect(plan.errors[1]!.message).toMatch(/en double/);
    expect(plan.products.map((p) => p.slug)).toEqual(["b", "c"]);
  });

  it("refuses a zero price (leave the cell empty when not sold in that country)", () => {
    const csv = [header, line({ nom_fr: "Z", nom_en: "Z", marque: "m", sku: "Z-1", format_fr: "x", format_en: "x", prix_cad: "0" })].join("\n");
    expect(planProductImport(csv).errors[0]!.message).toMatch(/prix CAD invalide/);
  });

  it("re-imports its own export unchanged (comma separator, formula guard, French values)", () => {
    const values: Record<(typeof PRODUCT_CSV_COLUMNS)[number], string> = {
      slug: "baume-levres",
      nom_fr: "Baume à lèvres",
      nom_en: "Lip balm",
      marque: "maison",
      categorie: "levres",
      description_courte_fr: "-Nourrit, protège",
      description_courte_en: "=Nourishes",
      description_fr: 'Texture "fondante";\nsur deux lignes',
      description_en: "",
      utilisation_fr: "",
      utilisation_en: "",
      precautions_fr: "",
      precautions_en: "",
      pays_origine: "CA",
      ingredients_inci: "Cera Alba|Shea Butter",
      sku: "BL-10",
      format_fr: "10 g",
      format_en: "10 g",
      contenance: "10,5",
      unite: "unité",
      poids_g: "30",
      disponibilite: "précommande",
      prix_cad: "12,00",
      prix_usd: "9,50",
      type_produit: "accessories",
    };
    const csv = toCsv([[...PRODUCT_CSV_COLUMNS], PRODUCT_CSV_COLUMNS.map((c) => values[c])]);
    const plan = planProductImport(csv);
    expect(plan.errors).toEqual([]);
    const product = plan.products[0]!;
    expect(product.fields.shortFr).toBe("-Nourrit, protège");
    expect(product.fields.shortEn).toBe("=Nourishes");
    expect(product.fields.descriptionFr).toBe('Texture "fondante";\nsur deux lignes');
    expect(product.ingredients).toEqual(["Cera Alba", "Shea Butter"]);
    expect(product.typeKey).toBe("accessories");
    expect(product.variants[0]).toMatchObject({ sku: "BL-10", sizeValue: 10.5, sizeUnit: "unit", availability: "preorder", priceCa: 1200, priceUs: 950 });
  });

  it("refuses a file without the required columns", () => {
    expect(planProductImport("nom,prix\nx,1").errors[0]!.message).toMatch(/Colonnes obligatoires manquantes/);
  });
});

describe("customers", () => {
  const order = (overrides: Partial<Parameters<typeof aggregateCustomers>[0][number]>) => ({
    id: "o",
    orderNumber: "SWB-1",
    email: "guest@example.com",
    userId: null,
    currency: "CAD" as const,
    totalCents: 5000,
    refundedCents: 0,
    paymentStatus: "paid",
    placedAt: "2026-11-10T10:00:00Z",
    shippingName: "Invitée",
    ...overrides,
  });

  it("uses opaque keys, never the email, in URLs", () => {
    expect(customerKey("Guest@Example.com", null)).toMatch(/^g-[0-9a-f]{32}$/);
    expect(customerKey("guest@example.com", null)).toBe(customerKey("GUEST@example.com ", null));
    expect(customerKey("x@example.com", "abc")).toBe("u-abc");
  });

  it("merges guest orders into the matching account and totals per currency", () => {
    const customers = aggregateCustomers(
      [
        order({ id: "1", email: "Alice@example.com", totalCents: 4000 }),
        order({ id: "2", email: "alice@example.com", currency: "USD", totalCents: 3000, refundedCents: 500 }),
        order({ id: "3", email: "alice@example.com", paymentStatus: "pending" }),
        order({ id: "4", email: "guest@example.com", placedAt: "2026-11-12T10:00:00Z" }),
      ],
      [{ id: "acc-1", email: "alice@example.com", fullName: "Alice", createdAt: "2026-11-01T00:00:00Z" }],
    );
    const alice = customers.find((c) => c.registered)!;
    expect(alice).toMatchObject({ key: "u-acc-1", orders: 3, paidOrders: 2, spentByCurrency: { CAD: 4000, USD: 2500 } });
    expect(customers.find((c) => !c.registered)).toMatchObject({ email: "guest@example.com", orders: 1 });
  });
});
