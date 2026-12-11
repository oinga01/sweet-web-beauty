import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { sessionCookieOptions } from "./cookie-options";

function credentials(): { url: string; key: string } {
  const { supabase } = getEnv();
  if (!supabase.url || !supabase.publishableKey) throw new Error("Supabase is not configured");
  return { url: supabase.url, key: supabase.publishableKey };
}

export function isSupabaseConfigured(): boolean {
  return getEnv().supabase.configured;
}

/**
 * Client acting as the signed-in visitor (cookies). Row Level Security applies
 * to that user: this is what the admin area uses, so the database itself checks
 * the admin role and the MFA session on every query.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const { url, key } = credentials();
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookieOptions: sessionCookieOptions(getEnv().siteUrl),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there; the proxy refreshes sessions.
        }
      },
    },
  });
}

let publicClient: SupabaseClient | null = null;

/** Anonymous client for public data (catalog, shipping, tax rates). Never carries a session. */
export function getSupabasePublicClient(): SupabaseClient {
  const { url, key } = credentials();
  publicClient ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return publicClient;
}
