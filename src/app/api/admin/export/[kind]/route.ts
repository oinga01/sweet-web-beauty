import { NextResponse } from "next/server";
import { AdminAccessError } from "@/server/auth";
import { exportCustomersCsv, exportNewsletterCsv, exportProductsCsv } from "@/server/admin/exports";

// Admin CSV downloads. Every export runs as the signed-in admin (role + MFA,
// enforced again by RLS); anyone else gets a 403 without any data.
const EXPORTS: Record<string, () => Promise<string>> = {
  produits: exportProductsCsv,
  newsletter: exportNewsletterCsv,
  clientes: exportCustomersCsv,
};

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const build = EXPORTS[kind];
  if (!build) return new NextResponse("Export inconnu", { status: 404 });
  try {
    const csv = await build();
    const day = new Date().toISOString().slice(0, 10);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sweet-web-beauty-${kind}-${day}.csv"`,
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof AdminAccessError) return new NextResponse("Accès refusé", { status: 403, headers: { "Cache-Control": "no-store" } });
    throw error;
  }
}
