import { describe, expect, it } from "vitest";
import { clientIpFrom } from "@/lib/client-ip";

const headers = (values: Record<string, string>) => new Headers(values);

describe("visitor address for rate limiting", () => {
  it("trusts the address written by Cloudflare in front of Render, never a forged X-Forwarded-For", () => {
    expect(clientIpFrom(headers({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    // A caller changing X-Forwarded-For on every request keeps the same key.
    const a = clientIpFrom(headers({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "9.9.9.9" }));
    const b = clientIpFrom(headers({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "8.8.8.8" }));
    expect(a).toBe(b);
  });

  it("without the edge header, uses the hop added by the nearest proxy, not the caller's first value", () => {
    expect(clientIpFrom(headers({ "x-forwarded-for": "6.6.6.6, 198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIpFrom(headers({}))).toBe("unknown");
  });

  it("ignores a malformed edge header", () => {
    expect(clientIpFrom(headers({ "cf-connecting-ip": "<script>", "x-forwarded-for": "198.51.100.4" }))).toBe("198.51.100.4");
  });
});
