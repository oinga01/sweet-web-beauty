import { describe, expect, it } from "vitest";
import { canEmailRecipient } from "@/lib/email-recipients";

const restricted = { mode: "restricted" as const, configured: true, allowedRecipients: ["delivered@resend.dev"] };

describe("who really receives an email", () => {
  it("outside production, only the allowed test addresses", () => {
    expect(canEmailRecipient(restricted, "delivered@resend.dev")).toBe(true);
    expect(canEmailRecipient(restricted, "  Delivered@Resend.dev ")).toBe(true);
    expect(canEmailRecipient(restricted, "visiteuse@exemple.ca")).toBe(false);
  });

  it("everyone in live mode, nobody when emails are off or not configured", () => {
    expect(canEmailRecipient({ ...restricted, mode: "live" }, "visiteuse@exemple.ca")).toBe(true);
    expect(canEmailRecipient({ ...restricted, mode: "off" }, "delivered@resend.dev")).toBe(false);
    expect(canEmailRecipient({ ...restricted, configured: false }, "delivered@resend.dev")).toBe(false);
  });
});
