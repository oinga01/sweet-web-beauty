import { describe, expect, it } from "vitest";
import { historyNote, historyStatusLabel } from "@/components/admin/labels";

describe("order history labels", () => {
  it("translates order statuses and purchase order statuses recorded under procurement", () => {
    expect(historyStatusLabel("payment", "partially_refunded")).toBe("Partiellement remboursé");
    expect(historyStatusLabel("procurement", "awaiting_supplier")).toBe("En attente fournisseur");
    // Purchase order statuses (written by the database under "procurement").
    expect(historyStatusLabel("procurement", "draft")).toBe("Brouillon (non envoyé)");
    expect(historyStatusLabel("procurement", "sent")).toBe("Envoyé au fournisseur");
    expect(historyStatusLabel("procurement", "shipped")).toBe("Expédié");
    // Unknown values stay readable instead of disappearing.
    expect(historyStatusLabel("note", "something_new")).toBe("something_new");
  });

  it("translates the purchase order note written by the database, and leaves other notes alone", () => {
    expect(historyNote("Bon de commande PO-0001001 : draft → sent")).toBe("Bon de commande PO-0001001 : Brouillon (non envoyé) → Envoyé au fournisseur");
    expect(historyNote("Bon de commande PO-0001001 : confirmed → shipped")).toBe("Bon de commande PO-0001001 : Confirmé par le fournisseur → Expédié");
    expect(historyNote("Colis remis : draft → sent")).toBe("Colis remis : draft → sent");
  });
});
