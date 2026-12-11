import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";

let client: SupabaseClient | null = null;

/**
 * Trusted server client (secret key): it bypasses Row Level Security, so it is
 * only used by server code that has already decided the action is legitimate —
 * checkout, signed payment notifications, the email queue. Never in a page that
 * displays data chosen by the visitor without an explicit check.
 */
export function getSupabaseServiceClient(): SupabaseClient | null {
  const { supabase } = getEnv();
  if (!supabase.url || !supabase.secretKey) return null;
  client ??= createClient(supabase.url, supabase.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
