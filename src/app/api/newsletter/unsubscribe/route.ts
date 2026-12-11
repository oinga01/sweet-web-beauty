import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { verifyLink } from "@/server/email/links";

// One-click unsubscribe (RFC 8058): mail apps POST to the List-Unsubscribe URL.
export async function POST(request: Request) {
  const url = new URL(request.url);
  const params = { id: url.searchParams.get("id"), sig: url.searchParams.get("sig") };
  const secret = getEnv().email.linkSecret;
  const client = getSupabaseServiceClient();
  if (!secret || !client) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (!verifyLink(secret, "newsletter_unsubscribe", params)) return NextResponse.json({ error: "invalid_link" }, { status: 400 });
  const { data, error } = await client.rpc("unsubscribe_newsletter", { p_subscriber_id: params.id });
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  return NextResponse.json({ result: data });
}

// A plain visit shows the confirmation page (a click is still required there).
export function GET(request: Request) {
  const url = new URL(request.url);
  const target = new URL(`/fr/infolettre/desinscription${url.search}`, getEnv().siteUrl);
  return NextResponse.redirect(target, 303);
}
