import "server-only";
import { adminPageClient } from "./guard";

function fail(what: string, error: { message: string }): never {
  throw new Error(`Admin: unable to load ${what} (${error.message})`);
}

export interface PrivacyRow {
  id: string;
  reference: string;
  email: string;
  kind: string;
  status: string;
  createdAt: string;
  dueAt: string;
  verifiedAt: string | null;
  completedAt: string | null;
  /** Past the legal 30-day deadline and still open. */
  late: boolean;
}

const toRow = (r: Record<string, unknown>): PrivacyRow => ({
  id: r.id as string,
  reference: r.reference as string,
  email: r.email as string,
  kind: r.kind as string,
  status: r.status as string,
  createdAt: r.created_at as string,
  dueAt: r.due_at as string,
  verifiedAt: (r.verified_at as string | null) ?? null,
  completedAt: (r.completed_at as string | null) ?? null,
  late: !["completed", "rejected"].includes(r.status as string) && new Date(r.due_at as string).getTime() < Date.now(),
});

export async function listPrivacyRequests(view: "open" | "all"): Promise<PrivacyRow[]> {
  const { supabase } = await adminPageClient();
  let query = supabase
    .from("privacy_requests")
    .select("id, reference, email, kind, status, created_at, due_at, verified_at, completed_at")
    .order("due_at")
    .limit(500);
  if (view === "open") query = query.in("status", ["received", "verifying", "in_progress"]);
  const { data, error } = await query;
  if (error) fail("privacy requests", error);
  return (data ?? []).map(toRow);
}

export interface PrivacyDetail extends PrivacyRow {
  details: string | null;
  notes: string | null;
  locale: string;
  userId: string | null;
  verification: string | null;
  profile: { fullName: string | null; phone: string | null } | null;
  log: { id: number; action: string; note: string | null; createdAt: string }[];
}

export async function getPrivacyRequest(id: string): Promise<PrivacyDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await adminPageClient();
  const { data, error } = await supabase.from("privacy_requests").select("*").eq("id", id).maybeSingle();
  if (error) fail("privacy request", error);
  if (!data) return null;
  const [{ data: log }, { data: profile }] = await Promise.all([
    supabase.from("privacy_request_log").select("id, action, note, created_at").eq("request_id", id).order("created_at"),
    data.user_id ? supabase.from("profiles").select("full_name, phone").eq("id", data.user_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    ...toRow(data),
    details: data.details,
    notes: data.notes,
    locale: data.locale,
    userId: data.user_id,
    verification: data.verification,
    profile: profile ? { fullName: profile.full_name, phone: profile.phone } : null,
    log: (log ?? []).map((l) => ({ id: Number(l.id), action: l.action, note: l.note, createdAt: l.created_at })),
  };
}
