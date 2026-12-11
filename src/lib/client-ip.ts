/**
 * Visitor address used to rate-limit forms (sign-in, contact, newsletter, data requests,
 * checkout). On Render, Cloudflare overwrites CF-Connecting-IP on every request; the
 * LEFTMOST X-Forwarded-For entry is whatever the caller sent (proxies only append), so
 * trusting it would let anyone reset their limit with a fake header on each request.
 */
export function clientIpFrom(headers: { get(name: string): string | null }): string {
  const edge = headers.get("cf-connecting-ip")?.trim();
  if (edge && /^[0-9a-f:.]{2,45}$/i.test(edge)) return edge.toLowerCase();
  // Without the edge header, the last hop was written by the nearest proxy, never by the caller.
  const hops = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((hop) => hop.trim())
    .filter(Boolean);
  return hops.at(-1) ?? "unknown";
}
