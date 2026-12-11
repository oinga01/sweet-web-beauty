import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/safe-redirect";

const FALLBACK = "/fr/compte";

describe("redirections after sign-in or an email link (no open redirect)", () => {
  it("keeps same-site paths, with their query and anchor", () => {
    expect(safeRedirectPath("/fr/admin", FALLBACK)).toBe("/fr/admin");
    expect(safeRedirectPath("/en/account?tab=orders#latest", FALLBACK)).toBe("/en/account?tab=orders#latest");
  });

  it("refuses every way of reaching another site", () => {
    const attacks = [
      "//evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "/\t/evil.example", // a tab is dropped by URL parsers: "//evil.example"
      "/\n/evil.example",
      "/\r/evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "evil.example",
      "",
      "/".repeat(2) + "evil.example/fr",
      `/${"a".repeat(400)}`,
    ];
    for (const attack of attacks) expect(safeRedirectPath(attack, FALLBACK), JSON.stringify(attack)).toBe(FALLBACK);
    expect(safeRedirectPath(undefined, FALLBACK)).toBe(FALLBACK);
    expect(safeRedirectPath(["/fr/admin"], FALLBACK)).toBe(FALLBACK);
  });

  it("never returns something a browser would send elsewhere", () => {
    for (const value of ["/fr/compte", "/ /evil.example", "/fr/%2F%2Fevil.example", "/fr/..//evil.example"]) {
      const target = new URL(safeRedirectPath(value, FALLBACK), "https://boutique.example");
      expect(target.origin, value).toBe("https://boutique.example");
    }
  });
});
