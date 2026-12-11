import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

// Purchase order PDF (A4/Letter-friendly). Data minimisation: the supplier only
// sees what it needs to ship — the recipient's name, address and phone when
// shipping directly to the customer; never the customer's email or what she paid.

export interface PurchaseOrderDocument {
  poNumber: string;
  createdAt: string;
  orderReference: string;
  store: { name: string; legalName: string | null; address: string | null; email: string | null };
  supplier: { name: string; email: string | null; address: string | null };
  deliveryMode: "direct_to_customer" | "via_merchant";
  shipTo: { name: string; lines: string[]; phone: string | null };
  items: { supplierSku: string | null; sku: string; name: string; variant: string; quantity: number; unitCostCents: number | null }[];
  currency: string | null;
  totalCostCents: number | null;
  notes: string | null;
}

const COCOA = rgb(0.204, 0.169, 0.169);
const MUTED = rgb(0.42, 0.37, 0.37);
const ROSE = rgb(0.62, 0.31, 0.39);
const LINE = rgb(0.92, 0.87, 0.84);

/** Standard PDF fonts only know Windows-1252: typographic characters are mapped, the rest replaced. */
export function pdfSafe(text: string): string {
  const map: Record<string, string> = { "→": "->", "≤": "<=", "≥": ">=", " ": " ", " ": " ", "−": "-" };
  const allowed = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
  return [...text.normalize("NFC")]
    .map((char) => {
      if (map[char]) return map[char];
      const code = char.codePointAt(0)!;
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || allowed.has(char)) return char;
      return "?";
    })
    .join("");
}

function money(cents: number | null, currency: string | null): string {
  if (cents === null) return "—";
  const value = (cents / 100).toFixed(2).replace(".", ",");
  return currency ? `${value} ${currency}` : value;
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = pdfSafe(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export async function purchaseOrderPdf(doc: PurchaseOrderDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Bon de commande ${doc.poNumber}`);
  pdf.setAuthor(doc.store.legalName ?? doc.store.name);
  pdf.setCreator("Sweet Web Beauty");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 595.28;
  const height = 841.89;
  const margin = 48;
  let page: PDFPage = pdf.addPage([width, height]);
  let y = height - margin;

  const text = (value: string, x: number, size = 10, font = regular, color = COCOA) => {
    page.drawText(pdfSafe(value), { x, y, size, font, color });
  };
  const ensure = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([width, height]);
      y = height - margin;
    }
  };

  // Header
  text(doc.store.name.toUpperCase(), margin, 16, bold);
  text("BON DE COMMANDE", width - margin - bold.widthOfTextAtSize("BON DE COMMANDE", 14), 14, bold, ROSE);
  y -= 18;
  text(doc.store.legalName ?? "", margin, 9, regular, MUTED);
  text(doc.poNumber, width - margin - bold.widthOfTextAtSize(doc.poNumber, 12), 12, bold);
  y -= 13;
  for (const line of wrap(doc.store.address ?? "", regular, 9, 260)) {
    text(line, margin, 9, regular, MUTED);
    y -= 12;
  }
  if (doc.store.email) {
    text(doc.store.email, margin, 9, regular, MUTED);
    y -= 12;
  }
  const dateLine = `Date : ${new Date(doc.createdAt).toLocaleDateString("fr-CA", { timeZone: "America/Toronto" })}  ·  Référence : ${doc.orderReference}`;
  text(dateLine, margin, 9, regular, MUTED);
  y -= 26;

  // Supplier and ship-to blocks
  const blockTop = y;
  text("FOURNISSEUR", margin, 8, bold, ROSE);
  y -= 14;
  text(doc.supplier.name, margin, 11, bold);
  y -= 13;
  for (const line of [...wrap(doc.supplier.address ?? "", regular, 9, 230), doc.supplier.email ?? ""].filter(Boolean)) {
    text(line, margin, 9, regular, MUTED);
    y -= 12;
  }
  const leftBottom = y;
  y = blockTop;
  const x2 = width / 2 + 10;
  text(doc.deliveryMode === "direct_to_customer" ? "EXPÉDIER DIRECTEMENT À LA CLIENTE" : "EXPÉDIER À SWEET WEB BEAUTY", x2, 8, bold, ROSE);
  y -= 14;
  text(doc.shipTo.name, x2, 11, bold);
  y -= 13;
  for (const line of [...doc.shipTo.lines, doc.shipTo.phone ? `Tél. : ${doc.shipTo.phone}` : ""].filter(Boolean)) {
    for (const part of wrap(line, regular, 9, 230)) {
      text(part, x2, 9, regular, MUTED);
      y -= 12;
    }
  }
  y = Math.min(y, leftBottom) - 18;

  // Items table
  const cols = [margin, margin + 80, margin + 165, margin + 380, margin + 420, margin + 480];
  page.drawRectangle({ x: margin, y: y - 6, width: width - 2 * margin, height: 20, color: rgb(1, 0.976, 0.961) });
  ["Réf. fourn.", "Notre SKU", "Article", "Qté", "Coût unit.", "Total"].forEach((label, i) => text(label, cols[i]! + 2, 8, bold, MUTED));
  y -= 22;
  for (const item of doc.items) {
    const nameLines = wrap(`${item.name} — ${item.variant}`, regular, 9, 205);
    ensure(14 * nameLines.length + 8);
    text(item.supplierSku ?? "—", cols[0]! + 2, 9);
    text(item.sku, cols[1]! + 2, 9);
    nameLines.forEach((line, i) => page.drawText(line, { x: cols[2]! + 2, y: y - i * 12, size: 9, font: regular, color: COCOA }));
    text(String(item.quantity), cols[3]! + 2, 9, bold);
    text(money(item.unitCostCents, null), cols[4]! + 2, 9);
    text(item.unitCostCents === null ? "—" : money(item.unitCostCents * item.quantity, null), cols[5]! + 2, 9);
    y -= 12 * nameLines.length + 6;
    page.drawLine({ start: { x: margin, y: y + 2 }, end: { x: width - margin, y: y + 2 }, thickness: 0.5, color: LINE });
    y -= 6;
  }
  ensure(60);
  y -= 6;
  const totalLabel = `Total : ${money(doc.totalCostCents, doc.currency)}`;
  text(totalLabel, width - margin - bold.widthOfTextAtSize(pdfSafe(totalLabel), 11), 11, bold);
  y -= 30;

  // Instructions
  const instructions = [
    "Merci de confirmer la prise en charge de cette commande et de nous transmettre le numéro de suivi dès l'expédition.",
    doc.deliveryMode === "direct_to_customer"
      ? "Expédition directe : n'incluez ni facture ni prix dans le colis, et aucun document promotionnel d'une autre boutique."
      : "Expédition vers Sweet Web Beauty : indiquez le numéro du bon de commande sur le colis.",
    ...(doc.notes ? [`Note : ${doc.notes}`] : []),
  ];
  for (const instruction of instructions) {
    for (const line of wrap(instruction, regular, 9, width - 2 * margin)) {
      ensure(14);
      text(line, margin, 9, regular, MUTED);
      y -= 12;
    }
    y -= 4;
  }

  return pdf.save();
}
