import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

/**
 * Landing point of Supabase email links (address confirmation, password reset).
 * Exchanges the one-time code for a session, then sends the visitor on.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  // Same-site relative paths only (no open redirect, including "/\t/…" and "/\…" tricks).
  const next = safeRedirectPath(searchParams.get("next"), "/fr/compte");
  const locale = next.startsWith("/en") ? "en" : "fr";

  const code = searchParams.get("code");
  if (code && isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  const loginPath = locale === "fr" ? "/fr/connexion" : "/en/login";
  return NextResponse.redirect(new URL(`${loginPath}?erreur=lien`, origin));
}
