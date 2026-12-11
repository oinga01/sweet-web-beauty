"use server";

import { headers } from "next/headers";
import { clientIpFrom } from "@/lib/client-ip";
import { refresh } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { getCurrentUser } from "@/server/auth";
import { processEmailQueue } from "@/server/email/queue";
import { createRateLimiter } from "@/server/rate-limit";

const contactLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
const accountLimiter = createRateLimiter({ limit: 20, windowMs: 15 * 60 * 1000 });

async function clientIp(): Promise<string> {
  return clientIpFrom(await headers());
}

export type ContactState =
  | { status: "idle" }
  | { status: "sent"; reference: string }
  | { status: "invalid"; fields: string[] }
  | { status: "rate_limited" | "unavailable" };

const CATEGORIES = ["order", "delivery", "product", "return", "payment", "account", "complaint", "privacy", "other"] as const;

const contactSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(320),
  category: z.enum(CATEGORIES),
  orderNumber: z.string().trim().max(20).regex(/^(SWB-\d{7})?$/i),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(5000),
  locale: z.enum(["fr", "en"]),
  website: z.string().max(0),
});

/** Public contact form → support request with a reference, acknowledged by email. */
export async function submitSupportRequest(_prev: ContactState, formData: FormData): Promise<ContactState> {
  if (!contactLimiter.check(`contact:${await clientIp()}`).allowed) return { status: "rate_limited" };
  const parsed = contactSchema.safeParse({
    name: formData.get("name") ?? "",
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    category: formData.get("category") ?? "other",
    orderNumber: formData.get("orderNumber") ?? "",
    subject: formData.get("subject") ?? "",
    message: formData.get("message") ?? "",
    locale: formData.get("locale") ?? "fr",
    website: formData.get("website") ?? "",
  });
  if (!parsed.success) return { status: "invalid", fields: [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))] };
  const client = getSupabaseServiceClient();
  if (!client) return { status: "unavailable" };
  const user = await getCurrentUser();
  const { data, error } = await client.rpc("create_support_request", {
    p_user_id: user?.id ?? null,
    p_name: parsed.data.name,
    p_email: parsed.data.email,
    p_subject: parsed.data.subject,
    p_message: parsed.data.message,
    p_category: parsed.data.category,
    p_order_number: parsed.data.orderNumber || null,
    p_locale: parsed.data.locale,
  });
  const row = (data as { reference: string }[] | null)?.[0];
  if (error || !row) return { status: "unavailable" };
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  return { status: "sent", reference: row.reference };
}

export type AccountActionState = { status: "idle" | "ok" | "error"; message?: string };

/** Customer answers in her own support thread (checked by the database). */
export async function replyToSupportRequest(_prev: AccountActionState, formData: FormData): Promise<AccountActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "signed_out" };
  if (!accountLimiter.check(`account:${user.id}`).allowed) return { status: "error", message: "rate_limited" };
  const parsed = z
    .object({ requestId: z.uuid(), body: z.string().trim().min(1).max(5000) })
    .safeParse({ requestId: formData.get("requestId"), body: formData.get("body") });
  if (!parsed.success) return { status: "error", message: "invalid" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("add_support_message", { p_request_id: parsed.data.requestId, p_body: parsed.data.body });
  if (error) return { status: "error", message: "unavailable" };
  if (data === "closed") return { status: "error", message: "closed" };
  refresh();
  return { status: "ok" };
}

const REASONS = ["damaged", "wrong_item", "not_as_described", "skin_reaction", "changed_mind", "other"] as const;

/** Return request from the account: ownership, window and quantities are checked by the database. */
export async function requestReturn(_prev: AccountActionState, formData: FormData): Promise<AccountActionState> {
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: "signed_out" };
  if (!accountLimiter.check(`account:${user.id}`).allowed) return { status: "error", message: "rate_limited" };
  const orderId = z.uuid().safeParse(formData.get("orderId"));
  const reason = z.enum(REASONS).safeParse(formData.get("reason"));
  const details = String(formData.get("details") ?? "").trim().slice(0, 2000);
  const items = formData
    .getAll("itemId")
    .map((id) => ({
      order_item_id: String(id),
      quantity: Number.parseInt(String(formData.get(`quantity:${id}`) ?? "0"), 10),
      is_opened: formData.get(`opened:${id}`) === "on",
    }))
    .filter((item) => /^[0-9a-f-]{36}$/i.test(item.order_item_id) && item.quantity > 0);
  if (!orderId.success || !reason.success || !items.length) return { status: "error", message: "invalid" };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("request_return", {
    p_order_id: orderId.data,
    p_items: items,
    p_reason: reason.data,
    p_details: details || null,
  });
  if (error) {
    if (/window is closed/.test(error.message)) return { status: "error", message: "window_closed" };
    if (/not shipped/.test(error.message)) return { status: "error", message: "not_shipped" };
    if (/exceeds/.test(error.message)) return { status: "error", message: "quantity" };
    if (/opened hygiene/.test(error.message)) return { status: "error", message: "opened_hygiene" };
    return { status: "error", message: "unavailable" };
  }
  await processEmailQueue({ limit: 3 }).catch(() => undefined);
  refresh();
  return { status: "ok" };
}
