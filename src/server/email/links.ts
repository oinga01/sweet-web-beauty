import { createHmac, timingSafeEqual } from "node:crypto";

// Signed links for emails (newsletter confirmation and unsubscription). The
// link carries the subscriber id and an HMAC signature: nothing secret is stored
// in the database, and a link cannot be forged for someone else.

export type LinkPurpose = "newsletter_confirm" | "newsletter_unsubscribe" | "privacy_verify";

function signature(secret: string, purpose: LinkPurpose, id: string, expires: number | null): string {
  return createHmac("sha256", secret)
    .update(`${purpose}:${id}:${expires ?? "none"}`)
    .digest("base64url");
}

export function signLink(secret: string, purpose: LinkPurpose, id: string, expires: number | null = null): { id: string; exp?: string; sig: string } {
  return { id, ...(expires ? { exp: String(expires) } : {}), sig: signature(secret, purpose, id, expires) };
}

/** True when the signature matches and the link has not expired. */
export function verifyLink(
  secret: string,
  purpose: LinkPurpose,
  params: { id?: string | null; exp?: string | null; sig?: string | null },
  now = Date.now(),
): boolean {
  const { id, sig } = params;
  if (!id || !sig || !/^[0-9a-f-]{36}$/i.test(id) || sig.length > 100) return false;
  const expires = params.exp ? Number(params.exp) : null;
  if (params.exp && (!Number.isInteger(expires) || expires! < Math.floor(now / 1000))) return false;
  const expected = Buffer.from(signature(secret, purpose, id, expires));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Confirmation links are valid 7 days; unsubscribe links never expire (CASL: at least 60 days). */
export const CONFIRM_LINK_SECONDS = 7 * 24 * 3600;
