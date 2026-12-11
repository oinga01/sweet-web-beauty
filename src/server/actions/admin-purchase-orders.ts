"use server";

import { z } from "zod";
import { getEnv } from "@/lib/env";
import { adminContext, DENIED, friendly, KO, OK, type AdminActionResult } from "@/server/admin/action-helpers";
import { EmailSendError, sendViaResend } from "@/server/email/provider";
import { loadStoreIdentity } from "@/server/email/queue";
import { processEmailQueue } from "@/server/email/queue";
import { renderEmail } from "@/server/email/render";
import { purchaseOrderPdf } from "@/server/suppliers/purchase-order-pdf";
import { loadPurchaseOrder } from "@/server/suppliers/purchase-orders";

const uuid = (value: FormDataEntryValue | null) => z.uuid().safeParse(value);

export async function generatePurchaseOrders(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = uuid(formData.get("orderId"));
  if (!id.success) return KO("Commande introuvable.");
  const { data, error } = await ctx.supabase.rpc("generate_purchase_orders", { p_order_id: id.data });
  if (error) {
    if (/paid, active order/.test(error.message)) return KO("La commande doit être payée et non annulée.");
    return KO(friendly(error));
  }
  const result = data as { created: number; missing: string[] };
  const missing = result.missing.length ? ` Sans fournisseur actif : ${result.missing.join(", ")} (associez un fournisseur sur la fiche produit).` : "";
  if (!result.created) return result.missing.length ? KO(`Aucun bon créé.${missing}`) : OK("Tous les articles ont déjà un bon de commande.");
  return OK(`${result.created} bon(s) de commande créé(s) en brouillon : vérifiez-les avant envoi.${missing}`);
}

/** Delivery mode and note, while the purchase order is still a draft. */
export async function updatePurchaseOrderDraft(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ poId: z.uuid(), deliveryMode: z.enum(["direct_to_customer", "via_merchant"]), notes: z.string().trim().max(1000) })
    .safeParse({ poId: formData.get("poId"), deliveryMode: formData.get("deliveryMode"), notes: formData.get("notes") ?? "" });
  if (!parsed.success) return KO("Vérifiez le mode de livraison et la note (1 000 caractères maximum).");
  const { data, error } = await ctx.supabase
    .from("supplier_purchase_orders")
    .update({ delivery_mode: parsed.data.deliveryMode, notes: parsed.data.notes || null })
    .eq("id", parsed.data.poId)
    .eq("status", "draft")
    .select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return KO("Seul un bon de commande en brouillon peut être modifié.");
  return OK("Bon de commande mis à jour.");
}

/**
 * Emails the purchase order (PDF attached) to the supplier. Three locks:
 * SUPPLIER_EMAILS=on, an explicit authorisation ticked for this order, and —
 * outside production — the supplier address must be an authorised test recipient.
 */
export async function sendPurchaseOrder(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const id = uuid(formData.get("poId"));
  if (!id.success) return KO("Bon de commande introuvable.");
  if (formData.get("authorize") !== "on") return KO("Cochez l'autorisation d'envoi : ce bon de commande partira réellement au fournisseur.");
  const env = getEnv();
  if (!env.email.supplierEmails) {
    return KO("L'envoi aux fournisseurs est désactivé (SUPPLIER_EMAILS=off). Téléchargez le PDF, envoyez-le vous-même, puis cliquez « Marquer comme envoyé ».");
  }
  if (!env.email.configured || !env.email.apiKey || !env.email.from) return KO("Courriels non configurés (Resend).");

  const loaded = await loadPurchaseOrder(ctx.supabase, id.data);
  if (!loaded) return DENIED;
  if (!["draft", "problem"].includes(loaded.status)) return KO("Ce bon de commande a déjà été envoyé.");
  const to = loaded.supplierEmail?.toLowerCase();
  if (!to) return KO("Ce fournisseur n'a pas d'adresse courriel : ajoutez-la dans Fournisseurs.");
  if (env.email.mode !== "live" && !env.email.allowedRecipients.includes(to)) {
    return KO("Hors production, seuls les destinataires autorisés (EMAIL_ALLOWED_RECIPIENTS) reçoivent des courriels : aucun envoi réel à un fournisseur.");
  }

  const store = await loadStoreIdentity(ctx.supabase, env.siteUrl);
  const email = renderEmail(
    { template: "supplier_purchase_order", poNumber: loaded.doc.poNumber, reference: loaded.doc.orderReference, note: loaded.doc.notes },
    { locale: "fr", store },
  );
  const pdf = await purchaseOrderPdf(loaded.doc);
  try {
    await sendViaResend(
      env.email.apiKey,
      {
        from: env.email.from,
        to,
        subject: email.subject.replace(loaded.doc.orderReference, loaded.doc.poNumber),
        html: email.html,
        text: email.text,
        replyTo: env.email.replyTo ?? store.supportEmail ?? undefined,
        attachments: [{ filename: `${loaded.doc.poNumber}.pdf`, content: Buffer.from(pdf).toString("base64") }],
      },
      `purchase-order:${loaded.id}:${loaded.status}`,
    );
  } catch (error) {
    return KO(`L'envoi a échoué${error instanceof EmailSendError ? ` (${error.message})` : ""}. Rien n'a été marqué comme envoyé.`);
  }
  const { error } = await ctx.supabase.from("supplier_purchase_orders").update({ status: "sent" }).eq("id", loaded.id);
  if (error) return KO(friendly(error));
  await ctx.supabase.from("order_status_history").insert({
    order_id: loaded.orderId,
    kind: "note",
    note: `Bon de commande ${loaded.doc.poNumber} envoyé par courriel au fournisseur.`,
    visible_to_customer: false,
    actor_user_id: ctx.userId,
    actor_kind: "admin",
  });
  return OK(`Bon de commande ${loaded.doc.poNumber} envoyé au fournisseur.`);
}

const STATUS_MESSAGES: Record<string, string> = {
  sent: "Bon de commande marqué comme envoyé.",
  confirmed: "Commande confirmée par le fournisseur.",
  problem: "Problème enregistré : la commande passe en « Problème fournisseur ».",
  cancelled: "Bon de commande annulé.",
};

export async function setPurchaseOrderStatus(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({
      poId: z.uuid(),
      status: z.enum(["sent", "confirmed", "problem", "cancelled"]),
      supplierReference: z.string().trim().max(120),
      note: z.string().trim().max(2000),
    })
    .safeParse({
      poId: formData.get("poId"),
      status: formData.get("status"),
      supplierReference: formData.get("supplierReference") ?? "",
      note: formData.get("note") ?? "",
    });
  if (!parsed.success) return KO("Statut ou référence invalide.");
  const { poId, status, supplierReference, note } = parsed.data;
  if (status === "problem" && note.length < 3) return KO("Décrivez le problème (ex. rupture de stock, adresse refusée).");
  const changes: Record<string, unknown> = { status };
  if (supplierReference) changes.supplier_reference = supplierReference;
  const { data, error } = await ctx.supabase.from("supplier_purchase_orders").update(changes).eq("id", poId).select("order_id, po_number");
  if (error) return KO(/invalid purchase order status transition/.test(error.message) ? "Ce changement de statut n'est pas possible depuis le statut actuel." : friendly(error));
  if (!data?.length) return DENIED;
  if (note) {
    await ctx.supabase.from("order_status_history").insert({
      order_id: data[0]!.order_id,
      kind: "note",
      note: `Bon de commande ${data[0]!.po_number} : ${note}`,
      visible_to_customer: false,
      actor_user_id: ctx.userId,
      actor_kind: "admin",
    });
  }
  return OK(STATUS_MESSAGES[status]!);
}

/** Tracking number given by the supplier for its part of the order. */
export async function addPurchaseOrderShipment(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({
      poId: z.uuid(),
      carrier: z.string().trim().min(2).max(100),
      trackingNumber: z.string().trim().min(3).max(100),
      trackingUrl: z.string().trim().max(2048).refine((v) => v === "" || /^https:\/\/\S+$/.test(v)),
    })
    .safeParse({
      poId: formData.get("poId"),
      carrier: formData.get("carrier"),
      trackingNumber: formData.get("trackingNumber"),
      trackingUrl: formData.get("trackingUrl") ?? "",
    });
  if (!parsed.success) return KO("Indiquez le transporteur et le numéro de suivi (lien en https:// facultatif).");

  const { data: po } = await ctx.supabase
    .from("supplier_purchase_orders")
    .select("id, order_id, status, delivery_mode, supplier_purchase_order_items ( order_item_id, quantity )")
    .eq("id", parsed.data.poId)
    .maybeSingle();
  if (!po) return DENIED;
  if (!["sent", "confirmed", "problem"].includes(po.status)) return KO("Envoyez d'abord le bon de commande au fournisseur.");

  const lines = (po.supplier_purchase_order_items ?? []) as { order_item_id: string; quantity: number }[];
  const { data: shipped } = await ctx.supabase
    .from("shipment_items")
    .select("order_item_id, quantity, shipments!inner ( order_id, leg )")
    .in("order_item_id", lines.map((l) => l.order_item_id));
  const direct = po.delivery_mode === "direct_to_customer";
  const leg = direct ? "supplier_to_customer" : "supplier_to_merchant";
  const already = new Map<string, number>();
  for (const row of shipped ?? []) {
    if ((row.shipments as unknown as { leg: string }).leg !== leg) continue;
    already.set(row.order_item_id, (already.get(row.order_item_id) ?? 0) + Number(row.quantity));
  }
  const remaining = lines
    .map((l) => ({ order_item_id: l.order_item_id, quantity: l.quantity - (already.get(l.order_item_id) ?? 0) }))
    .filter((l) => l.quantity > 0);
  if (!remaining.length) return KO("Les articles de ce bon de commande ont déjà un envoi.");

  const { data: shipment, error } = await ctx.supabase
    .from("shipments")
    .insert({
      order_id: po.order_id,
      purchase_order_id: po.id,
      leg,
      carrier: parsed.data.carrier,
      tracking_number: parsed.data.trackingNumber,
      tracking_url: parsed.data.trackingUrl || null,
      status: "shipped",
      shipped_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !shipment) return KO(friendly(error));
  const { error: itemsError } = await ctx.supabase.from("shipment_items").insert(remaining.map((l) => ({ ...l, shipment_id: shipment.id })));
  if (itemsError) return KO(friendly(itemsError));

  await ctx.supabase.from("supplier_purchase_orders").update({ status: "shipped" }).eq("id", po.id);
  if (direct) {
    const { data: order } = await ctx.supabase.from("orders").select("fulfillment_status").eq("id", po.order_id).maybeSingle();
    if (order && ["not_shipped", "preparing"].includes(order.fulfillment_status)) {
      await ctx.supabase.from("orders").update({ fulfillment_status: "shipped" }).eq("id", po.order_id);
    }
    await processEmailQueue({ limit: 3 }).catch(() => undefined);
  }
  return OK(direct ? "Envoi enregistré ; la cliente reçoit son numéro de suivi par courriel." : "Envoi vers vous enregistré (la cliente n'est pas prévenue de cette étape).");
}

const ISSUE_KINDS = ["lost", "damaged", "delayed", "wrong_address", "wrong_item", "returned_to_sender", "customs", "other"] as const;

export async function reportDeliveryIssue(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ orderId: z.uuid(), kind: z.enum(ISSUE_KINDS), description: z.string().trim().min(3).max(2000) })
    .safeParse({ orderId: formData.get("orderId"), kind: formData.get("kind"), description: formData.get("description") });
  if (!parsed.success) return KO("Choisissez le type de problème et décrivez-le.");
  const { error } = await ctx.supabase.from("delivery_issues").insert({
    order_id: parsed.data.orderId,
    kind: parsed.data.kind,
    description: parsed.data.description,
    created_by: ctx.userId,
  });
  if (error) return KO(friendly(error));
  return OK("Problème de livraison enregistré.");
}

export async function resolveDeliveryIssue(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const ctx = await adminContext();
  if (!ctx) return DENIED;
  const parsed = z
    .object({ issueId: z.uuid(), resolution: z.string().trim().min(3).max(2000) })
    .safeParse({ issueId: formData.get("issueId"), resolution: formData.get("resolution") });
  if (!parsed.success) return KO("Décrivez la solution apportée (renvoi, remboursement…).");
  const { data, error } = await ctx.supabase
    .from("delivery_issues")
    .update({ status: "resolved", resolution: parsed.data.resolution })
    .eq("id", parsed.data.issueId)
    .eq("status", "open")
    .select("id");
  if (error) return KO(friendly(error));
  if (!data?.length) return KO("Ce problème est déjà résolu.");
  return OK("Problème marqué comme résolu.");
}
