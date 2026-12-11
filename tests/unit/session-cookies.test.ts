import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "@/lib/supabase/cookie-options";

const read = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");

describe("Supabase session cookies", () => {
  it("are Secure on an HTTPS site, and still usable on http://localhost for development", () => {
    expect(sessionCookieOptions("https://sweet-web-beauty-preview.onrender.com")).toEqual({ secure: true });
    expect(sessionCookieOptions("http://localhost:3000")).toEqual({ secure: false });
    expect(sessionCookieOptions(undefined)).toEqual({ secure: false });
  });

  it("are configured the same way by the three Supabase clients (server, proxy, browser)", () => {
    for (const file of ["src/lib/supabase/server.ts", "src/proxy.ts", "src/lib/supabase/browser.ts"]) {
      expect(read(file), file).toMatch(/cookieOptions: sessionCookieOptions\(/);
    }
  });
});
