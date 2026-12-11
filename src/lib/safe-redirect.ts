/**
 * Same-site path to send a visitor to (after signing in, after an email link), or the
 * fallback. Anything a browser could turn into ANOTHER site is refused:
 * - protocol-relative paths ("//evil.example") and absolute URLs;
 * - backslashes: browsers read "/\evil.example" as "//evil.example";
 * - control characters: URL parsers drop tabs and new lines, so "/\t/evil.example"
 *   would also become "//evil.example".
 */
export function safeRedirectPath(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 300) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  // Control characters (tab, new line…) and backslashes: refused.
  if (/[\\\u0000-\u001F\u007F]/.test(value)) return fallback;
  const base = "https://boutique.invalid";
  try {
    const url = new URL(value, base);
    if (url.origin !== base) return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    // "/fr/..//evil.example" normalizes to "//evil.example": still another site.
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}
