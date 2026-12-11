"use server";

import { z } from "zod";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";
import { processEmailQueue } from "@/server/email/queue";

/** Staff answer (emailed to the customer) or internal note; status and priority. */
export async function replySupport(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({
      requestId: z.uuid(),
      body: z.string().trim().max(5000),
      internal: z.boolean(),
      status: z.enum(["open", "pending", "resolved", "closed"]),
      priority: z.enum(["normal", "urgent"]),
    })
    .safeParse({
      requestId: formData.get("requestId"),
      body: formData.get("body") ?? "",
      internal: formData.get("internal") === "on",
      status: formData.get("status"),
      priority: formData.get("priority"),
    });
  if (!parsed.success) return KO("Vérifiez la réponse (5 000 caractères maximum) et le statut.");
  const { requestId, body, internal, status, priority } = parsed.data;
  const { data, error } = await ctx.supabase.rpc("reply_support_request", {
    p_request_id: requestId,
    p_body: body || null,
    p_internal: internal,
    p_status: status,
    p_priority: priority,
  });
  if (error) return KO(friendly(error));
  if (data !== "ok") return KO("Demande introuvable.");
  if (body && !internal) await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return OK(body ? (internal ? "Note interne enregistrée." : "Réponse envoyée à la cliente par courriel.") : "Demande mise à jour.");
}

const RETURN_MESSAGES: Record<string, string> = {
  under_review: "Retour passé en examen.",
  approved: "Retour accepté : la cliente reçoit vos instructions par courriel.",
  rejected: "Retour refusé : la cliente est prévenue par courriel.",
  received: "Colis retourné reçu. Remboursez-le depuis cette page.",
  closed: "Retour clos.",
};

export async function decideReturn(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({
      returnId: z.uuid(),
      status: z.enum(["under_review", "approved", "rejected", "received", "closed"]),
      note: z.string().trim().max(2000),
    })
    .safeParse({ returnId: formData.get("returnId"), status: formData.get("status"), note: formData.get("note") ?? "" });
  if (!parsed.success) return KO("Choisissez la décision (note : 2 000 caractères maximum).");
  const { returnId, status, note } = parsed.data;
  if ((status === "approved" || status === "rejected") && note.length < 3) {
    return KO(status === "approved" ? "Indiquez les instructions de retour (adresse, délai)." : "Expliquez le motif du refus à la cliente.");
  }
  const changes: Record<string, unknown> = { status };
  if (note) changes.decision_note = note;
  if (status === "approved" || status === "rejected") changes.decided_by = ctx.userId;
  const { data, error } = await ctx.supabase.from("return_requests").update(changes).eq("id", returnId).select("id");
  if (error) {
    return KO(/invalid return status transition/.test(error.message) ? "Ce changement n'est pas possible depuis le statut actuel." : friendly(error));
  }
  if (!data?.length) return DENIED;
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return OK(RETURN_MESSAGES[status]!);
}

const REASONS = ["damaged", "wrong_item", "not_as_described", "skin_reaction", "changed_mind", "other"] as const;

/** Return asked by phone or email, recorded by the staff on the order. */
export async function recordReturn(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const orderId = z.uuid().safeParse(formData.get("orderId"));
  const reason = z.enum(REASONS).safeParse(formData.get("reason"));
  const items = formData
    .getAll("itemId")
    .map((id) => ({ order_item_id: String(id), quantity: Number.parseInt(String(formData.get(`quantity:${id}`) ?? "0"), 10) }))
    .filter((item) => /^[0-9a-f-]{36}$/i.test(item.order_item_id) && item.quantity > 0);
  if (!orderId.success || !reason.success || !items.length) return KO("Choisissez au moins un article, sa quantité et le motif.");
  const { error } = await ctx.supabase.rpc("record_return", {
    p_order_id: orderId.data,
    p_items: items,
    p_reason: reason.data,
    p_details: String(formData.get("details") ?? "").trim().slice(0, 2000) || null,
  });
  if (error) return KO(/exceeds/.test(error.message) ? "Quantité supérieure à ce qui peut encore être retourné." : friendly(error));
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return OK("Retour enregistré ; la cliente reçoit un accusé de réception.");
}
