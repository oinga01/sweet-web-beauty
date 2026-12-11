import { describe, expect, it, vi } from "vitest";
import { ADMIN_TEMPLATES, COPY, CUSTOMER_TEMPLATES, LABELS } from "@/server/email/copy";
import { signLink, verifyLink } from "@/server/email/links";
import { EmailSendError, sendViaResend } from "@/server/email/provider";
import { escapeHtml, renderEmail, safeUrl, SAMPLE_ORDER, sampleData, type StoreIdentity } from "@/server/email/render";

const store: StoreIdentity = {
  name: "Sweet Web Beauty",
  legalName: "Sweet Web Beauty inc.",
  address: "123, rue Exemple, Ottawa (Ontario) K1A 0B1",
  supportEmail: "aide@example.com",
  logoUrl: null,
  siteUrl: "http://localhost:3000",
};

describe("email rendering", () => {
  it("renders every template in both languages with subject, HTML and text", () => {
    for (const template of [...CUSTOMER_TEMPLATES, ...ADMIN_TEMPLATES, "supplier_purchase_order"] as const) {
      for (const locale of ["fr", "en"] as const) {
        const email = renderEmail(sampleData(template, store.siteUrl), { locale, store });
        expect(email.subject.length, `${template} ${locale}`).toBeGreaterThan(5);
        expect(email.subject).not.toMatch(/\{\w+\}/);
        expect(email.html).toContain("<!doctype html>");
        expect(email.text.length).toBeGreaterThan(20);
      }
    }
  });

  it("puts the order details, the legal identity and the reason for the email", () => {
    const email = renderEmail({ template: "order_confirmation", order: SAMPLE_ORDER }, { locale: "fr", store });
    expect(email.subject).toBe("Votre commande SWB-0001234 est confirmée");
    expect(email.html).toContain("Sérum éclat (exemple)");
    expect(email.text).toContain("Total payé : 102,77");
    expect(email.html).toContain("123, rue Exemple");
    expect(email.text).toContain(LABELS.fr.whyTransactional!);
    expect(email.text).toContain(LABELS.fr.testNotice!);
  });

  it("escapes customer text and refuses unsafe links", () => {
    const email = renderEmail(
      { template: "support_reply", reference: "SUP-1", reply: '<script>alert("x")</script>' },
      { locale: "fr", store },
    );
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("http://evil.example/x")).toBeNull();
    expect(safeUrl("https://ok.example/x")).toBe("https://ok.example/x");
    const shipped = renderEmail(
      { template: "order_shipped", order: SAMPLE_ORDER, carrier: "X", trackingNumber: "1", trackingUrl: "javascript:alert(1)" },
      { locale: "en", store },
    );
    expect(shipped.html).not.toContain("javascript:");
  });

  it("applies the texts edited in the admin, with placeholders", () => {
    const email = renderEmail(
      { template: "order_confirmation", order: SAMPLE_ORDER },
      { locale: "en", store, overrides: { "order_confirmation:en": { subject: "Thanks! Order {orderNumber} ({amount})" } } },
    );
    expect(email.subject).toBe("Thanks! Order SWB-0001234 ($102.77)");
    expect(email.html).toContain(COPY.en.order_confirmation.heading);
  });

  it("gives newsletter emails an unsubscribe link and one-click headers", () => {
    const email = renderEmail(
      { template: "newsletter_confirmation", confirmUrl: "https://shop.example/c?id=1", unsubscribeUrl: "https://shop.example/u?id=1" },
      { locale: "fr", store },
    );
    expect(email.html).toContain("https://shop.example/u?id=1");
    expect(email.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(email.text).toContain(LABELS.fr.whyNewsletter!);
  });

  it("writes admin alerts in French whatever the customer's language", () => {
    const email = renderEmail(sampleData("admin_new_order", store.siteUrl), { locale: "en", store });
    expect(email.subject).toMatch(/^Nouvelle commande payée/);
  });
});

describe("signed links", () => {
  const secret = "x".repeat(40);
  const id = "11111111-2222-4333-8444-555555555555";

  it("verifies a genuine link and rejects tampering, other purposes and expiry", () => {
    const now = Date.UTC(2026, 10, 19) ;
    const link = signLink(secret, "newsletter_confirm", id, Math.floor(now / 1000) + 3600);
    expect(verifyLink(secret, "newsletter_confirm", link, now)).toBe(true);
    expect(verifyLink(secret, "newsletter_unsubscribe", link, now)).toBe(false);
    expect(verifyLink(secret, "newsletter_confirm", { ...link, id: "11111111-2222-4333-8444-555555555556" }, now)).toBe(false);
    expect(verifyLink("y".repeat(40), "newsletter_confirm", link, now)).toBe(false);
    expect(verifyLink(secret, "newsletter_confirm", link, now + 2 * 3600_000)).toBe(false);
    const unsubscribe = signLink(secret, "newsletter_unsubscribe", id);
    expect(verifyLink(secret, "newsletter_unsubscribe", unsubscribe, now + 365 * 24 * 3600_000)).toBe(true);
  });
});

describe("Resend sender", () => {
  const email = { from: "a@b.co", to: "c@d.co", subject: "s", html: "<p>h</p>", text: "h" };

  it("sends with an idempotency key and returns the message id", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    expect(await sendViaResend("re_key", email, "outbox:1", fetchMock as unknown as typeof fetch)).toBe("msg_1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("outbox:1");
    expect(JSON.parse(String(init.body)).to).toEqual(["c@d.co"]);
  });

  it("retries on rate limits and outages, not on rejected messages", async () => {
    const reply = (status: number) => vi.fn(async () => new Response(JSON.stringify({ message: "x" }), { status })) as unknown as typeof fetch;
    await expect(sendViaResend("k", email, "1", reply(429))).rejects.toMatchObject({ retryable: true });
    await expect(sendViaResend("k", email, "1", reply(503))).rejects.toMatchObject({ retryable: true });
    await expect(sendViaResend("k", email, "1", reply(422))).rejects.toMatchObject({ retryable: false });
    const offline = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(sendViaResend("k", email, "1", offline)).rejects.toBeInstanceOf(EmailSendError);
  });
});
