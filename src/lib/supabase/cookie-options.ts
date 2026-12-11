/**
 * Options of the Supabase session cookies. On an HTTPS site (Render), they carry the
 * Secure flag: a browser never sends them over plain HTTP, even on a first "http://"
 * visit before the redirect and HSTS. SameSite=Lax is kept from the library defaults.
 * They stay readable by the page because the admin MFA screen and image uploads use
 * the browser client.
 */
export function sessionCookieOptions(siteUrl: string | undefined): { secure: boolean } {
  return { secure: (siteUrl ?? "").startsWith("https://") };
}
