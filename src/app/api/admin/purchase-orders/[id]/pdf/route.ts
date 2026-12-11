import { NextResponse } from "next/server";
import { AdminAccessError, requireAdmin } from "@/server/auth";
import { purchaseOrderPdf } from "@/server/suppliers/purchase-order-pdf";
import { loadPurchaseOrder } from "@/server/suppliers/purchase-orders";

// Purchase order as PDF, for the admin only (role + MFA, RLS on every read).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let supabase;
  try {
    ({ supabase } = await requireAdmin());
  } catch (error) {
    if (error instanceof AdminAccessError) return new NextResponse("Accès refusé", { status: 403, headers: { "Cache-Control": "no-store" } });
    throw error;
  }
  const loaded = await loadPurchaseOrder(supabase, id);
  if (!loaded) return new NextResponse("Bon de commande introuvable", { status: 404 });
  const bytes = await purchaseOrderPdf(loaded.doc);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${loaded.doc.poNumber}.pdf"`,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
