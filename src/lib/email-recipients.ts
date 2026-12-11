import type { EmailMode } from "./env-schema";

/**
 * True when an email to this address would really leave the site. Outside production
 * ("restricted"), only the addresses in EMAIL_ALLOWED_RECIPIENTS ever receive one.
 */
export function canEmailRecipient(
  email: { mode: EmailMode; configured: boolean; allowedRecipients: string[] },
  address: string,
): boolean {
  if (!email.configured || email.mode === "off") return false;
  return email.mode === "live" || email.allowedRecipients.includes(address.trim().toLowerCase());
}
