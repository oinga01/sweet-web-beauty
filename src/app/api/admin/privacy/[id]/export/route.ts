import { NextResponse } from "next/server";
import { AdminAccessError, requireAdmin } from "@/server/auth";

// Copy of a person's data (access / portability request), as JSON. The
// database checks privacy.manage + MFA and a verified identity, and audits it.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Demande introuvable", { status: 404 });
  let supabase;
  try {
    ({ supabase } = await requireAdmin());
  } catch (error) {
    if (error instanceof AdminAccessError) return new NextResponse("Accès refusé", { status: 403, headers: { "Cache-Control": "no-store" } });
    throw error;
  }
  const { data, error } = await supabase.rpc("export_customer_data", { p_request_id: id });
  if (error) {
    const status = /not allowed/.test(error.message) ? 403 : /not verified/.test(error.message) ? 409 : 400;
    return new NextResponse(status === 409 ? "Identité pas encore vérifiée" : "Export impossible", { status, headers: { "Cache-Control": "no-store" } });
  }
  const reference = (data as { request?: { reference?: string } })?.request?.reference ?? "donnees";
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="donnees-personnelles-${reference}.json"`,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
