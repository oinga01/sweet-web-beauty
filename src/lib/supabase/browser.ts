"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sessionCookieOptions } from "./cookie-options";

let client: SupabaseClient | null = null;

/** Browser client (publishable key only). Used for MFA enrollment/verification and image uploads. */
export function getSupabaseBrowserClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured");
  client ??= createBrowserClient(url, key, { cookieOptions: sessionCookieOptions(window.location.origin) });
  return client;
}
