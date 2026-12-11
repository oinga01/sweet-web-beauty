import { createServerClient } from "@supabase/ssr";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { sessionCookieOptions } from "./lib/supabase/cookie-options";

const intl = createMiddleware(routing);

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse["cookies"]["set"]>[2] };

/**
 * Refreshes the Supabase session of signed-in visitors before rendering, so
 * pages and server actions always see a valid access token. Anonymous visitors
 * (no Supabase cookie) skip this entirely.
 */
async function refreshSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const pending: { cookies: CookieToSet[]; headers: Record<string, string> } = { cookies: [], headers: {} };
  if (!url || !key || !request.cookies.getAll().some((cookie) => cookie.name.startsWith("sb-"))) return pending;

  const supabase = createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(process.env.NEXT_PUBLIC_SITE_URL),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        // Forward refreshed tokens to this render, and to the browser via the response.
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        pending.cookies.push(...cookiesToSet);
        pending.headers = headers;
      },
    },
  });
  await supabase.auth.getClaims();
  return pending;
}

export default async function proxy(request: NextRequest) {
  // Maintenance mode: every page shows the maintenance screen (APIs are excluded by the matcher).
  if (process.env.MAINTENANCE_MODE === "on" && !request.nextUrl.pathname.endsWith("/maintenance")) {
    const locale = request.nextUrl.pathname.split("/")[1] === "en" ? "en" : "fr";
    const response = NextResponse.rewrite(new URL(`/${locale}/maintenance`, request.url), { status: 503 });
    response.headers.set("Retry-After", "3600");
    return response;
  }

  const session = await refreshSession(request);
  const response = intl(request);
  for (const { name, value, options } of session.cookies) response.cookies.set(name, value, options);
  for (const [header, value] of Object.entries(session.headers)) response.headers.set(header, value);
  return response;
}

export const config = {
  // Everything except API routes, Next.js internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
