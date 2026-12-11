import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { completeWebhookSecrets, redactStripeSecrets, STRIPE_WEBHOOK_EVENTS } from "@/lib/payments/stripe-events";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("Stripe webhook events", () => {
  it("the relay, the handler and the Render guide list exactly the same events", () => {
    const handlerSource = read("src/server/payments/flows.ts");
    const handled = [...handlerSource.matchAll(/case "([a-z_.]+)":/g)].map((match) => match[1]).sort();
    expect(handled).toEqual([...STRIPE_WEBHOOK_EVENTS].sort());

    const guide = read("docs/DEPLOYMENT.md");
    for (const event of STRIPE_WEBHOOK_EVENTS) expect(guide).toContain(`\`${event}\``);
  });

  it("masks keys and webhook secrets in CLI output", () => {
    // Fake values, assembled so that secret scanners do not mistake them for real keys.
    const fake = (prefix: string, rest: string) => `${prefix}_${rest}`;
    const line = `Ready! Your webhook signing secret is ${fake("whsec", "abcDEF123")} (key ${fake("sk_test", "51Abc")}, ${fake("rk_live", "9Z")}, ${fake("pk_test", "X1")}) evt_1Q2w3E`;
    const masked = redactStripeSecrets(line);
    expect(masked).toBe(
      "Ready! Your webhook signing secret is whsec_••• (key sk_test_•••, rk_live_•••, pk_test_•••) evt_1Q2w3E",
    );
    expect(masked).not.toMatch(/whsec_[A-Za-z0-9]|(sk|rk|pk)_(test|live)_[A-Za-z0-9]/);
  });

  it("finds the webhook secret printed again on reconnection, never a piece cut between two chunks", () => {
    const fake = (rest: string) => `${"whsec"}_${rest}`;
    const ready = `Session expired, reconnecting...\nReady! Your webhook signing secret is ${fake("NewSecret42")} (^C to quit)\n`;
    expect(completeWebhookSecrets(ready)).toEqual([fake("NewSecret42")]);
    // Output split in the middle of the secret: the first piece is not taken for a new secret.
    const cut = ready.indexOf("Secret42");
    expect(completeWebhookSecrets(ready.slice(0, cut))).toEqual([]);
    expect(completeWebhookSecrets(ready.slice(0, cut) + ready.slice(cut))).toEqual([fake("NewSecret42")]);
    expect(completeWebhookSecrets("2026-11-21 14:37:55 <-- [400] POST http://localhost:3000/api/webhooks/stripe")).toEqual([]);
  });
});
