import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { createSupabaseServerClient, isSupabaseConfigured } from "@/lib/supabase/server";

export type AdminAccess =
  | { status: "not_configured" }
  | { status: "anonymous" }
  | { status: "forbidden"; email: string }
  | { status: "mfa_enroll"; email: string }
  | { status: "mfa_verify"; email: string }
  | { status: "granted"; userId: string; email: string };

export interface CurrentUser {
  id: string;
  email: string;
  aal: string;
}

/** The signed-in user, verified from the access token (getClaims), or null. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "", aal: String(claims.aal ?? "aal1") };
});

async function hasAdminRole(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("user_roles").select("roles ( key )").eq("user_id", userId);
  if (error) return false;
  return (data ?? []).some((row) => {
    const role = (row as { roles: { key: string } | { key: string }[] | null }).roles;
    return Array.isArray(role) ? role.some((r) => r.key === "admin") : role?.key === "admin";
  });
}

/**
 * Who may enter the admin area. The database enforces the same rule on every
 * query (admin role + MFA session), this only decides where to send the visitor.
 */
export const getAdminAccess = cache(async (): Promise<AdminAccess> => {
  if (!isSupabaseConfigured()) return { status: "not_configured" };
  const user = await getCurrentUser();
  if (!user) return { status: "anonymous" };
  const supabase = await createSupabaseServerClient();
  if (!(await hasAdminRole(supabase, user.id))) return { status: "forbidden", email: user.email };
  if (user.aal !== "aal2") {
    const { data } = await supabase.auth.mfa.listFactors();
    const verified = (data?.totp ?? []).some((factor) => factor.status === "verified");
    return { status: verified ? "mfa_verify" : "mfa_enroll", email: user.email };
  }
  return { status: "granted", userId: user.id, email: user.email };
});

export class AdminAccessError extends Error {
  constructor() {
    super("Admin access required (admin role and MFA session)");
    this.name = "AdminAccessError";
  }
}

/** For server actions: returns a client acting as the verified admin, or throws. */
export async function requireAdmin(): Promise<{ supabase: SupabaseClient; userId: string }> {
  const access = await getAdminAccess();
  if (access.status !== "granted") throw new AdminAccessError();
  return { supabase: await createSupabaseServerClient(), userId: access.userId };
}

/** Whether the signed-in user holds the admin role (MFA not required): used to show the admin link. */
export async function isAdminUser(): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  return hasAdminRole(await createSupabaseServerClient(), user.id);
}
