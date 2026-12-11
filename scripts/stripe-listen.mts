// Relays Stripe TEST notifications (webhooks) to the local site WITHOUT ever printing a key.
// Usage: npm run stripe:listen                  (reads .env.local, forwards to NEXT_PUBLIC_SITE_URL)
//        npm run stripe:listen -- --port 3100   (another local port)
//        npm run stripe:listen -- --secret-only (only records the webhook secret, then exits)
//
// 1. Refuses anything but a test key (sk_test_ / rk_test_) and any production configuration.
// 2. Asks the Stripe CLI for this computer's webhook signing secret and writes it to
//    STRIPE_WEBHOOK_SECRET in .env.local (never shown; `next dev` reloads .env.local by itself).
// 3. Forwards only the events the site handles. Keys and secrets are masked in the output.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { completeWebhookSecrets, redactStripeSecrets as redact, STRIPE_WEBHOOK_EVENTS } from "../src/lib/payments/stripe-events.ts";

const envFile = fileURLToPath(new URL("../.env.local", import.meta.url));
const args = process.argv.slice(2);
const portArg = args.indexOf("--port");
const secretOnly = args.includes("--secret-only");

function stop(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function findStripeCli(): string | null {
  const candidates: string[] = [];
  if (process.env.STRIPE_CLI_PATH) candidates.push(process.env.STRIPE_CLI_PATH);
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    candidates.push(join(localAppData, "Microsoft", "WinGet", "Links", "stripe.exe"));
    const packages = join(localAppData, "Microsoft", "WinGet", "Packages");
    if (existsSync(packages)) {
      for (const dir of readdirSync(packages)) {
        if (dir.startsWith("Stripe.StripeCli_")) candidates.push(join(packages, dir, "stripe.exe"));
      }
    }
  }
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found) return found;
  const probe = spawnSync(process.platform === "win32" ? "where" : "which", ["stripe"], { encoding: "utf8" });
  return probe.status === 0 ? probe.stdout.split(/\r?\n/)[0]?.trim() || null : null;
}

if (!existsSync(envFile)) stop("Fichier .env.local introuvable.");
const content = readFileSync(envFile, "utf8");
const fileEnv = parseEnv(content);
const key = fileEnv.STRIPE_SECRET_KEY?.trim() ?? "";
if (!key) stop("STRIPE_SECRET_KEY est vide dans .env.local (voir README.md, « Environment Variables »).");
if (!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key)) {
  stop("STRIPE_SECRET_KEY n'est pas une clé de TEST (sk_test_…) : rien n'est lancé. Les clés réelles sont interdites ici.");
}
const appEnv = fileEnv.APP_ENV?.trim() || "development";
if (appEnv === "production" || fileEnv.PAYMENTS_MODE?.trim() === "live") {
  stop("Configuration de production détectée : ce relais est réservé au développement.");
}

const stripe = findStripeCli();
if (!stripe) stop("Stripe CLI introuvable. Installe-la (winget install Stripe.StripeCli) ou indique STRIPE_CLI_PATH.");

// Only what the CLI needs: the test key, no telemetry, and a neutral device name
// (instead of this computer's name) in the Stripe dashboard.
const childEnv: NodeJS.ProcessEnv = {
  ...process.env,
  STRIPE_API_KEY: key,
  STRIPE_CLI_TELEMETRY_OPTOUT: "1",
  STRIPE_DEVICE_NAME: "sweet-web-beauty-dev",
};

// 1. Webhook signing secret for this computer (stable between runs).
const printed = spawnSync(stripe, ["listen", "--print-secret", "--skip-update"], { env: childEnv, encoding: "utf8" });
const secret = /whsec_[A-Za-z0-9]+/.exec(printed.stdout ?? "")?.[0];
if (printed.status !== 0 || !secret) {
  stop(`La Stripe CLI n'a pas fourni de secret de webhook. ${redact(`${printed.stderr ?? ""}`).trim().slice(0, 300)}`);
}
/** Writes the secret to STRIPE_WEBHOOK_SECRET in .env.local (re-read each time; value never shown). */
function recordSecret(value: string): boolean {
  const current = readFileSync(envFile, "utf8");
  if (/^STRIPE_WEBHOOK_SECRET=(.*)$/m.exec(current)?.[1]?.trim() === value) return false;
  const eol = current.includes("\r\n") ? "\r\n" : "\n";
  const line = `STRIPE_WEBHOOK_SECRET=${value}`;
  const updated = /^STRIPE_WEBHOOK_SECRET=.*$/m.test(current)
    ? current.replace(/^STRIPE_WEBHOOK_SECRET=.*$/m, line)
    : `${current.replace(/(\r?\n)?$/, eol)}${line}${eol}`;
  writeFileSync(envFile, updated);
  return true;
}

console.log(
  recordSecret(secret)
    ? "✓ Secret de webhook enregistré dans .env.local (valeur masquée)"
    : "✓ Secret de webhook déjà à jour dans .env.local (valeur masquée)",
);
if (secretOnly) process.exit(0);

// 2. Relay.
const siteUrl = (fileEnv.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
const base = portArg >= 0 ? `http://localhost:${Number(args[portArg + 1]) || 3000}` : siteUrl;
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) stop(`Le relais ne vise que le site local (reçu : ${base}).`);
const target = `${base}/api/webhooks/stripe`;
console.log(`→ Relais des évènements de test Stripe vers ${target}`);
console.log(`  Évènements : ${STRIPE_WEBHOOK_EVENTS.join(", ")}`);

const child = spawn(
  stripe,
  ["listen", "--skip-update", "--events", STRIPE_WEBHOOK_EVENTS.join(","), "--forward-to", target],
  { env: childEnv, stdio: ["ignore", "pipe", "pipe"] },
);
// After a long session the CLI reconnects ("Session expired, reconnecting...") and may sign
// with a NEW secret: the site would then refuse every notification (400). Record it at once.
let knownSecret = secret;
function relayOutput(stream: NodeJS.ReadableStream, out: NodeJS.WriteStream) {
  let tail = "";
  stream.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    out.write(redact(text));
    const window = tail + text;
    tail = window.slice(-200);
    for (const found of completeWebhookSecrets(window)) {
      if (found === knownSecret) continue;
      knownSecret = found;
      recordSecret(found);
      console.warn(
        "\n⚠ Stripe utilise un nouveau secret de webhook (reconnexion du relais) : enregistré dans .env.local (valeur masquée).\n" +
          "  Redémarre le site pour qu'il le prenne en compte. D'ici là, les notifications sont refusées (400) ;\n" +
          "  la page de confirmation et « Vérifier le paiement auprès de Stripe » règlent quand même les commandes.\n",
      );
    }
  });
}
relayOutput(child.stdout, process.stdout);
relayOutput(child.stderr, process.stderr);
const stopChild = () => child.kill();
process.on("SIGINT", stopChild);
process.on("SIGTERM", stopChild);
child.on("exit", (code) => process.exit(code ?? 0));
